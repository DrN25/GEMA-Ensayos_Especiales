"""Own transient workbook jobs for the single-process application."""

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Lock, Timer
from uuid import UUID, uuid4

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import FileResponse

from .catalog import PROJECT_NAMES
from .service import review_workbook
from .workbook import InputError, MAX_FILE_BYTES

log = logging.getLogger(__name__)
TTL_SECONDS = 20 * 60
PERU_TIME = timezone(timedelta(hours=-5), "PET")
MAX_RETAINED = 8
ACTIVE = {"recibiendo", "validando", "agrupando", "generando"}
MEDIA_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@dataclass(slots=True)
class Job:
    id: UUID
    owner: int
    project: str
    filename: str
    folder: TemporaryDirectory
    phase: str = "recibiendo"
    processed: int = 0
    summary: dict | None = None
    error: str | None = None
    expires_at: datetime | None = None
    download_filename: str | None = None
    timer: Timer | None = None
    readers: int = 0

    @property
    def directory(self):
        return Path(self.folder.name)

    @property
    def output(self):
        return self.directory / "reporte.xlsx"

    def payload(self):
        return {
            "id": str(self.id), "project": self.project, "filename": self.filename, "phase": self.phase,
            "processed": self.processed, "summary": self.summary, "error": self.error,
            "expires_at": self.expires_at, "download_filename": self.download_filename,
        }


class Jobs:
    def __init__(self):
        self.lock = Lock()
        self.items = {}

    def reserve(self, owner, project, filename):
        with self.lock:
            if any(job.phase in ACTIVE for job in self.items.values()):
                raise HTTPException(429, "Ya hay una carga para revisión en curso. Intenta cuando termine.")
            if len(self.items) >= MAX_RETAINED:
                raise HTTPException(429, "Hay demasiados resultados temporales disponibles. Intenta en unos minutos.")
            job = Job(uuid4(), owner, project, filename, TemporaryDirectory(prefix="gema-carga-"))
            self.items[job.id] = job
            return job

    def require(self, job_id, owner):
        job = self.items.get(job_id)
        if job is None or job.owner != owner or (job.expires_at and job.expires_at <= datetime.now(timezone.utc)):
            raise HTTPException(404, "Esta revisión temporal ya no está disponible.")
        return job

    def update(self, job, phase, processed):
        with self.lock:
            job.phase, job.processed = phase, processed

    def complete(self, job, summary, error):
        with self.lock:
            job.summary, job.error = summary, error
            job.phase = "error" if error else "listo"
            completed_at = datetime.now(timezone.utc)
            job.expires_at = completed_at + timedelta(seconds=TTL_SECONDS)
            if not error:
                stamp = completed_at.astimezone(PERU_TIME).strftime("%Y-%m-%d_%H-%M-%S")
                job.download_filename = f"Revision_Ensayos_{job.project}_{stamp}_{job.id.hex[:8]}.xlsx"
            job.timer = Timer(TTL_SECONDS, self.discard, (job,))
            job.timer.daemon = True
            job.timer.start()

    def discard(self, job):
        with self.lock:
            self.remove(job)

    def remove(self, job):
        self.items.pop(job.id, None)
        if job.timer is not None:
            job.timer.cancel()
        if job.readers == 0:
            job.folder.cleanup()

    def release(self, job):
        with self.lock:
            job.readers -= 1
            if job.readers == 0 and job.id not in self.items:
                job.folder.cleanup()

    def run(self, job):
        summary, error = None, None
        try:
            summary = review_workbook(job.directory / "entrada.xlsx", job.output, job.project, job.filename,
                                      lambda phase, processed: self.update(job, phase, processed))
        except InputError as failure:
            error = str(failure)
        except Exception:
            log.exception("Falló la carga para revisión %s", job.id)
            error = "No se pudo generar el reporte. Intenta nuevamente."
        finally:
            try:
                for path in job.directory.iterdir():
                    if summary is None or path != job.output:
                        path.unlink(missing_ok=True)
            except OSError:
                log.warning("No se pudieron limpiar todos los temporales de la revisión %s.", job.id)
            self.complete(job, summary, error)


class ReviewDownload(FileResponse):
    def __init__(self, job, jobs):
        super().__init__(job.output, media_type=MEDIA_TYPE,
                         filename=job.download_filename, headers={"Cache-Control": "no-store"})
        self.job, self.jobs = job, jobs

    async def __call__(self, scope, receive, send):
        try:
            await super().__call__(scope, receive, send)
        finally:
            self.jobs.release(self.job)


def save_upload(file, target):
    size = 0
    with target.open("wb") as stream:
        while block := file.read(64 * 1024):
            size += len(block)
            if size > MAX_FILE_BYTES:
                raise HTTPException(413, "El archivo supera el límite de 25 MiB.")
            stream.write(block)
    if not size:
        raise HTTPException(422, "El archivo está vacío.")


def carga_revision_router(work_user):
    router = APIRouter(prefix="/api/carga-revision", tags=["Carga para Revisión"])
    jobs = Jobs()

    @router.post("", status_code=202)
    def start(response: Response, tasks: BackgroundTasks, proyecto: str = Form(...),
              file: UploadFile = File(...), user=Depends(work_user)):
        if proyecto not in PROJECT_NAMES:
            raise HTTPException(422, "Selecciona Ferrobamba o Chalcobamba.")
        if not (file.filename or "").lower().endswith(".xlsx"):
            raise HTTPException(422, "Selecciona un archivo Excel en formato .xlsx.")
        if file.size is not None and file.size > MAX_FILE_BYTES:
            raise HTTPException(413, "El archivo supera el límite de 25 MiB.")
        filename = file.filename.replace("\\", "/").rsplit("/", 1)[-1][:255]
        job = jobs.reserve(user.id, proyecto, filename)
        try:
            save_upload(file.file, job.directory / "entrada.xlsx")
        except BaseException:
            jobs.discard(job)
            raise
        tasks.add_task(jobs.run, job)
        response.headers["Cache-Control"] = "no-store"
        return job.payload()

    @router.get("/{job_id}")
    def status(job_id: UUID, response: Response, user=Depends(work_user)):
        response.headers["Cache-Control"] = "no-store"
        with jobs.lock:
            return jobs.require(job_id, user.id).payload()

    @router.get("/{job_id}/excel")
    def download(job_id: UUID, user=Depends(work_user)):
        with jobs.lock:
            job = jobs.require(job_id, user.id)
            if job.phase != "listo":
                raise HTTPException(409, "El Excel todavía no está listo.")
            job.readers += 1
        return ReviewDownload(job, jobs)

    @router.delete("/{job_id}", status_code=204)
    def forget(job_id: UUID, user=Depends(work_user)):
        with jobs.lock:
            job = jobs.require(job_id, user.id)
            if job.phase in ACTIVE:
                raise HTTPException(409, "La revisión sigue en proceso.")
            jobs.remove(job)

    return router
