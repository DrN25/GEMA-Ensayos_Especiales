# -*- coding: utf-8 -*-
"""
app/main.py — Servidor FastAPI modular para Ensayos Especiales (GEMA / SIGEG).
Alineado a la arquitectura y directrices de GEMA-Mapeo.
"""
import os
import sys
from fastapi import FastAPI, HTTPException, Depends, Body, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.database import engine, Base, auto_heal_schema, get_db
from app.auth.router import admin, auth, current_user, work_user
from app.routers.ensayos import router as ensayos_router
from app.routers.proyectos import router as proyectos_router
from app.routers.config import router as config_router
from app.reportes.router import router as reportes_router
from app.revision_excel.router import router as revision_excel_router
from app.assay_audit.router import router as assay_audit_router
from app.carga_revision.router import carga_revision_router

sys.path.append(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

app = FastAPI(
    title="Ensayos Especiales Geotécnicos API",
    description="Backend modular de alta velocidad alineado al estándar GEMA-Mapeo con persistencia en SQL Server y SQLite.",
    version="3.0"
)

# Acceso autenticado a archivos históricos
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
uploads_dir = os.path.join(BASE_DIR, "uploads")
os.makedirs(uploads_dir, exist_ok=True)

uploads = StaticFiles(directory=uploads_dir)

# CORS Middleware universal
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Resumen-Revision"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024)

# Inicialización de Tablas y Esquema
@app.on_event("startup")
def startup_db():
    try:
        Base.metadata.create_all(bind=engine)
        auto_heal_schema(engine)
        print("Tablas de base de datos creadas y verificadas con éxito.")
    except Exception as e:
        print(f"Error al inicializar la base de datos: {e}")

# Registro de Routers Modulares
app.include_router(auth)
app.include_router(admin)

require_session = [Depends(current_user)]
work_access = [Depends(work_user)]
app.include_router(ensayos_router, dependencies=work_access)
app.include_router(proyectos_router, dependencies=work_access)
app.include_router(config_router, dependencies=work_access)
app.include_router(reportes_router, dependencies=work_access)
app.include_router(revision_excel_router, dependencies=work_access)
app.include_router(assay_audit_router, dependencies=work_access)
app.include_router(carga_revision_router(work_user))

@app.get("/api/uploads/{file_path:path}", dependencies=require_session)
@app.head("/api/uploads/{file_path:path}", dependencies=require_session, include_in_schema=False)
async def get_uploaded_file(file_path: str, request: Request):
    return await uploads.get_response(file_path, request.scope)


# Alias de compatibilidad hacia atrás
@app.get("/api/db-status", dependencies=work_access)
def db_status_alias(db: Session = Depends(get_db)):
    from app.routers.config import get_db_status
    return get_db_status(db)

@app.post("/api/records/bulk", dependencies=work_access)
def records_bulk_alias(payload: list = Body(...), db: Session = Depends(get_db)):
    from app.routers.ensayos import batch_upsert_ensayos
    return batch_upsert_ensayos(payload, db)



@app.get("/")
def read_root():
    return {
        "status": "online",
        "service": "GEMA Ensayos Especiales Engine API",
        "version": "3.0"
    }

@app.get("/api/health")
def health_check():
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {"status": "online", "bd": "ok"}
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Base de datos no disponible: {e}")
