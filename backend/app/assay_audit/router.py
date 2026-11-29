"""Manual audit execution and paginated access to the published result."""
import json
import logging
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response
from sqlalchemy import case, func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import get_db
from .engine import PENDING, REFERENCE, REVIEW
from .store import AuditDetail, AuditRun, process, start, status

router = APIRouter(prefix="/api/auditoria-ensayos", tags=["Revisión de Ensayos"])
logger = logging.getLogger(__name__)


def unavailable(error):
    logger.error("Almacenamiento de auditoría no disponible: %s", type(error).__name__)
    return HTTPException(503, "No se pudo consultar la revisión. Verifica que su migración esté aplicada y reintenta.")


@router.get("")
def get_latest(response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    try:
        return status(db)
    except SQLAlchemyError as error:
        raise unavailable(error) from error


@router.post("/ejecutar", status_code=202)
def run_audit(tasks: BackgroundTasks, db: Session = Depends(get_db)):
    try:
        run_id = start(db)
    except SQLAlchemyError as error:
        raise unavailable(error) from error
    if run_id is None:
        raise HTTPException(409, "Ya hay una revisión en ejecución.")
    tasks.add_task(process, run_id)
    return {"id": run_id, "estado": "ejecutando"}


@router.get("/ejecuciones/{run_id}/controles/{control}/detalle")
def list_detail(run_id: UUID, control: str, response: Response, page: int = Query(1, ge=1, le=1_000_000),
                limit: int = Query(25, ge=1, le=100), anio: int | None = None,
                laboratorio: str | None = Query(None, max_length=100),
                tipo: Literal["UCS", "CE", "TI", "CD", "TX", "PF", "Otro"] | None = None,
                estado: Literal["Revisar", "Pendiente", "Referencia"] | None = None,
                db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    detail = AuditDetail
    filters = [detail.ejecucion_id == str(run_id), detail.control == control]
    if anio is not None:
        filters.append(detail.anio == anio)
    if laboratorio and laboratorio.strip():
        filters.append(detail.laboratorio.icontains(laboratorio.strip(), autoescape=True))
    if tipo:
        filters.append(detail.tipo == tipo)
    if estado:
        filters.append(detail.estado == estado)
    try:
        summary = db.scalar(select(AuditRun.resumen).where(AuditRun.lugar == "actual", AuditRun.id == str(run_id)))
        if summary is None:
            raise HTTPException(404, "La revisión ya fue sustituida. Actualiza la vista para ver el resultado vigente.")
        if not any(entry["id"] == control for entry in json.loads(summary)["controles"]):
            raise HTTPException(404, "El control no está disponible en esta ejecución.")
        total = db.scalar(select(func.count()).select_from(detail).where(*filters))
        order = case({REVIEW: 0, PENDING: 1, REFERENCE: 2}, value=detail.estado, else_=3)
        items = db.scalars(select(detail).where(*filters).order_by(order, detail.id)
                           .offset((page - 1) * limit).limit(limit)).all()
        published = db.scalar(select(AuditRun.id).where(AuditRun.lugar == "actual"))
    except SQLAlchemyError as error:
        raise unavailable(error) from error
    if published != str(run_id):
        raise HTTPException(404, "La revisión ya fue sustituida. Actualiza la vista para ver el resultado vigente.")
    return {"total": total, "pagina": page, "limite": limit, "items": [
        {"id": item.id, "estado": item.estado, "codigo": item.codigo, "sondaje": item.sondaje,
         "anio": item.anio, "laboratorio": item.laboratorio, "tipo": item.tipo, **json.loads(item.evidencia)}
        for item in items
    ]}
