"""Persists only the latest published audit and a single execution attempt."""
import json
import logging
from datetime import datetime, timedelta, timezone
from uuid import uuid4

from sqlalchemy import DateTime, ForeignKey, Integer, String, Unicode, UnicodeText, delete, func, insert, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.database import SessionLocal
from app.models import RegistroMaestro
from app.services.assay_identity import assay_sample_key, nonblank_text
from .engine import Audit, ROW_FIELDS, VERSION

logger = logging.getLogger(__name__)
BATCH_SIZE = 256
LEASE_DURATION = timedelta(minutes=5)


class AuditBase(DeclarativeBase):
    pass


class AuditRun(AuditBase):
    __tablename__ = "auditoria_ensayos_ejecucion"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    lugar: Mapped[str] = mapped_column(String(12), unique=True)
    estado: Mapped[str] = mapped_column(String(12))
    version: Mapped[str] = mapped_column(String(32))
    inicio: Mapped[datetime] = mapped_column(DateTime)
    fin: Mapped[datetime | None] = mapped_column(DateTime)
    vence: Mapped[datetime] = mapped_column(DateTime)
    resumen: Mapped[str | None] = mapped_column(UnicodeText)


class AuditDetail(AuditBase):
    __tablename__ = "auditoria_ensayos_detalle"
    __table_args__ = {"schema": "dbo"}

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    ejecucion_id: Mapped[str] = mapped_column(ForeignKey("dbo.auditoria_ensayos_ejecucion.id", ondelete="CASCADE"))
    control: Mapped[str] = mapped_column(String(12))
    estado: Mapped[str] = mapped_column(Unicode(16))
    codigo: Mapped[str] = mapped_column(Unicode(150))
    sondaje: Mapped[str] = mapped_column(Unicode(100))
    anio: Mapped[int | None] = mapped_column(Integer)
    laboratorio: Mapped[str] = mapped_column(Unicode(100))
    tipo: Mapped[str] = mapped_column(String(8))
    evidencia: Mapped[str] = mapped_column(UnicodeText)


class ExecutionLost(Exception):
    """This worker no longer owns the active run."""


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(value):
    return value.replace(tzinfo=timezone.utc).isoformat() if value else None


def start(db):
    timestamp = now()
    active = db.scalar(select(AuditRun.id).where(AuditRun.lugar == "proceso", AuditRun.estado == "ejecutando",
                                                AuditRun.vence > timestamp))
    if active:
        return None
    db.execute(delete(AuditRun).where(AuditRun.lugar == "proceso",
                                     (AuditRun.estado == "fallido") | (AuditRun.vence <= timestamp)))
    run_id = str(uuid4())
    db.add(AuditRun(id=run_id, lugar="proceso", estado="ejecutando", version=VERSION,
                    inicio=timestamp, vence=timestamp + LEASE_DURATION))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        active = db.scalar(select(AuditRun.id).where(AuditRun.lugar == "proceso"))
        if not active:
            raise
        return None
    return run_id


def status(db):
    current, attempt = None, None
    for run in db.scalars(select(AuditRun)):
        if run.lugar == "actual":
            current = {"id": run.id, "version": run.version, "inicio": iso(run.inicio), "fin": iso(run.fin),
                       **json.loads(run.resumen), "requiere_actualizacion": run.version != VERSION}
        else:
            state = "fallido" if run.estado == "fallido" or run.vence <= now() else "ejecutando"
            attempt = {"id": run.id, "estado": state, "inicio": iso(run.inicio)}
    return {"resultado": current, "ejecucion": attempt}


def touch(db, run_id):
    timestamp = now()
    changed = db.execute(update(AuditRun).where(AuditRun.id == run_id, AuditRun.lugar == "proceso",
                                                AuditRun.estado == "ejecutando", AuditRun.vence > timestamp)
                         .values(vence=timestamp + LEASE_DURATION)).rowcount
    if changed != 1:
        raise ExecutionLost


def flush(factory, run_id, items):
    with factory.begin() as db:
        touch(db, run_id)
        if items:
            db.execute(insert(AuditDetail), [
                {**item, "ejecucion_id": run_id, "evidencia": json.dumps(item["evidencia"], ensure_ascii=False, allow_nan=False)}
                for item in items
            ])
    items.clear()


def publish(factory, run_id, summary):
    with factory.begin() as db:
        touch(db, run_id)
        db.execute(delete(AuditRun).where(AuditRun.lugar == "actual"))
        db.execute(update(AuditRun).where(AuditRun.id == run_id).values(
            lugar="actual", estado="completo", fin=now(), resumen=json.dumps(summary, ensure_ascii=False),
        ))


def fail(factory, run_id):
    with factory.begin() as db:
        changed = db.execute(update(AuditRun).where(AuditRun.id == run_id, AuditRun.lugar == "proceso")
                             .values(estado="fallido", fin=now(), vence=now())).rowcount
        if changed:
            db.execute(delete(AuditDetail).where(AuditDetail.ejecucion_id == run_id))


def process(run_id, factory=SessionLocal):
    audit = Audit()
    pending = []
    total_assays = 0
    maestro = RegistroMaestro
    try:
        with factory() as source:
            code = maestro.codigo_muestra
            key = assay_sample_key(source, code, nonblank_text(maestro.tipo_ensayo))
            # Use the SQL identity and collation of Resumen within the audit read.
            count = (select(func.count(key.distinct())).select_from(maestro)
                     .where(nonblank_text(code).is_not(None)).correlate(None).scalar_subquery())
            query = select(*(getattr(maestro, name) for name in ROW_FIELDS), count.label("total_ensayos"))
            query = query.order_by(maestro.idd).execution_options(yield_per=BATCH_SIZE)
            with source.execute(query) as result:
                for rows in result.mappings().partitions(BATCH_SIZE):
                    total_assays = rows[0]["total_ensayos"]
                    for row in rows:
                        for item in audit.observe(row):
                            pending.append(item)
                            if len(pending) >= BATCH_SIZE:
                                flush(factory, run_id, pending)
                    flush(factory, run_id, pending)
        for item in audit.finish_groups():
            pending.append(item)
            if len(pending) >= BATCH_SIZE:
                flush(factory, run_id, pending)
        flush(factory, run_id, pending)
        publish(factory, run_id, audit.summary(total_assays))
    except ExecutionLost:
        logger.info("Una ejecución de auditoría dejó de estar vigente.")
    except Exception:
        logger.exception("La auditoría de ensayos no pudo completarse.")
        try:
            fail(factory, run_id)
        except Exception:
            logger.exception("No se pudo guardar el estado fallido de auditoría.")
