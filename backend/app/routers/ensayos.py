# -*- coding: utf-8 -*-
"""
app/routers/ensayos.py — Endpoints paginados de alta velocidad para Registro y Consulta de Ensayos Especiales.
Soporta filtros multidimensionales en servidor, batch upsert seguro (cero borrado destructivo) y exportación.
"""
from decimal import Decimal
from math import isfinite
from typing import Optional, List, Dict, Any, Literal
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import case, func, literal_column, or_, text

from app.database import get_db
from app.auth.router import current_user
from app import models, schemas
from app.config.columns_config import COLUMNS_CONFIG
from app.core.rules import calculate_derived_fields, clamp_value, validate_record_qaqc
from app.services.excel_exporter import export_ensayos_to_excel
from app.services.sample_validation import validate_sample_interval
from app.services.assay_registration import AssayRegistration, register_assay
from app.services.assay_excel_import import imported_measurements, same_import_identity
from app.services.profile_lithology import lithology_color
from app.services.assay_identity import (
    ASSAY_SERIES as _ASSAY_SERIES,
    assay_sample_key as _summary_sample_key,
    classified_assay_type as _classified_assay_type,
    nonblank_text as _nonblank_text,
)

router = APIRouter(prefix="/api/ensayos", tags=["Ensayos Especiales"])
GridModule = Literal["registro_maestro", "ucs", "elasticas", "traccion", "corte", "triaxial", "propiedades"]


def _family_predicate(module):
    maestro = models.RegistroMaestro
    type_patterns = {
        "ucs": ("%ucs%", "%uniaxial%", maestro.ucs_resistencia),
        "elasticas": ("%elastic%", "%constantes%", maestro.elasticas_modulo_young),
        "traccion": ("%tracci%", "%brasile%", maestro.traccion_resistencia_mpa),
        "corte": ("%corte%", None, maestro.corte_cohesion_mpa),
        "triaxial": ("%triaxial%", None, maestro.triaxial_resistencia_mpa),
        "propiedades": (None, None, maestro.prop_peso_unitario_geometrico),
    }
    if module not in type_patterns:
        return maestro.tipo_ensayo.ilike(f"%{module}%")
    *patterns, measurement = type_patterns[module]
    return or_(measurement.isnot(None), *(maestro.tipo_ensayo.ilike(pattern) for pattern in patterns if pattern))


def _grid_scope(query, module: GridModule):
    if module == "registro_maestro":
        return query
    # Keep the grid's existing requirement of at least one value from its own columns.
    maestro = models.RegistroMaestro
    columns = [
        (getattr(maestro, col["db_name"]), col["type"]) for col in COLUMNS_CONFIG if col["module"] == module
    ]
    if module == "traccion":
        columns.append((maestro.traccion_observaciones, "str"))
    has_values = or_(*(column != "" if kind == "str" else column.isnot(None) for column, kind in columns))
    return query.filter(_family_predicate(module), has_values)


def _filter_choices(query, column):
    label = _nonblank_text(column)
    return [
        value for value, in query.with_entities(func.min(label)).filter(label.isnot(None))
        .group_by(func.lower(label)).all()
    ]


def _matches_choice(column, value):
    return func.lower(_nonblank_text(column)) == value.strip().lower()


@router.get("/filtros")
def get_grid_filter_options(
    modulo: GridModule = "registro_maestro", db: Session = Depends(get_db),
):
    maestro = models.RegistroMaestro
    rows = _grid_scope(db.query(maestro), modulo)
    columns = {"laboratorio": maestro.laboratorio, "campana": maestro.campana,
               "proyecto": maestro.proyecto, "sector": maestro.sectores}
    if modulo == "registro_maestro":
        columns["clave_tipo"] = _classified_assay_type(_nonblank_text(maestro.tipo_ensayo))
    return {name: _filter_choices(rows, column) for name, column in columns.items()}

@router.get("", response_model=schemas.EnsayosPaginatedResponse)
def get_ensayos_paginated(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=500),
    q: Optional[str] = Query(None, description="Búsqueda por sondaje o código de muestra"),
    tipo_ensayo: Optional[str] = Query(None, description="Módulo o tipo de ensayo"),
    proyecto: Optional[str] = Query(None),
    campana: Optional[str] = Query(None),
    modulo: GridModule | None = None,
    sondaje: str | None = None,
    muestra: str | None = None,
    laboratorio: str | None = None,
    sector: str | None = None,
    clave_tipo: str | None = None,
    sort_by: str = Query("idd"),
    sort_dir: str = Query("asc", pattern="^(asc|desc)$"),
    db: Session = Depends(get_db)
):
    query = db.query(models.RegistroMaestro)

    # 1. Búsqueda textual
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                models.RegistroMaestro.sondaje.ilike(term),
                models.RegistroMaestro.codigo_muestra.ilike(term)
            )
        )

    maestro = models.RegistroMaestro
    if modulo is not None:
        query = _grid_scope(query, modulo)
        for column, term in ((maestro.sondaje, sondaje), (maestro.codigo_muestra, muestra)):
            if term and term.strip():
                query = query.filter(func.lower(column).contains(term.strip().lower(), autoescape=True))
        for column, value in ((maestro.laboratorio, laboratorio), (maestro.sectores, sector),
                              (maestro.proyecto, proyecto), (maestro.campana, campana)):
            if value and value.strip():
                query = query.filter(_matches_choice(column, value))
        if modulo == "registro_maestro" and clave_tipo and clave_tipo.strip():
            query = query.filter(_matches_choice(_classified_assay_type(_nonblank_text(maestro.tipo_ensayo)), clave_tipo))
    else:
        family = (tipo_ensayo or "").strip().lower()
        if family and family != "registro_maestro":
            query = query.filter(_family_predicate(family))
        for column, term in ((maestro.proyecto, proyecto), (maestro.campana, campana)):
            if term and term.strip():
                query = query.filter(column.ilike(f"%{term.strip()}%"))

    # 4. Total antes de paginar
    total_filtered = query.count()
    total_boreholes = query.with_entities(
        func.count(func.lower(_nonblank_text(maestro.sondaje)).distinct())
    ).scalar() if modulo is not None else None

    # 5. Ordenamiento seguro
    order_col = getattr(models.RegistroMaestro, sort_by, models.RegistroMaestro.idd)
    order_fn = getattr(order_col, sort_dir, order_col.asc)
    query = query.order_by(order_fn())

    # 6. Paginación
    total_pages = max(1, (total_filtered + page_size - 1) // page_size)
    items = query.offset((page - 1) * page_size).limit(page_size).all()

    # 7. Serializar y validar anomalías en caliente sobre el subconjunto devuelto
    serialized_items = []
    total_anomalies_page = 0
    for item in items:
        d = {col.name: getattr(item, col.name) for col in item.__table__.columns}
        row_alerts = validate_record_qaqc(d)
        d["_alerts"] = row_alerts
        d["_has_errors"] = any(a["severity"] == "CRÍTICO" for a in row_alerts)
        if row_alerts:
            total_anomalies_page += len(row_alerts)
        serialized_items.append(d)

    total_global = db.query(func.count(models.RegistroMaestro.idd)).scalar() or 0

    return {
        "items": serialized_items,
        "page": page,
        "page_size": page_size,
        "total_filtered": total_filtered,
        "total_pages": total_pages,
        "total_global": total_global,
        "kpis": {
            "total_page_records": len(serialized_items),
            "total_anomalies_page": total_anomalies_page,
            "total_sondajes": total_boreholes,
        }
    }

def _count_rows_by(db: Session, column):
    label = func.ltrim(func.rtrim(column))
    counts = {}
    for name, count in db.query(label, func.count(models.RegistroMaestro.idd)).group_by(label):
        key = (name.strip() or None) if name else None
        counts[key] = counts.get(key, 0) + count

    return [
        {"etiqueta": name, "filas": counts[name]}
        for name in sorted(counts, key=lambda name: (name is None, name or ""))
    ]


def _recent_ensayos(db: Session):
    rows = db.query(models.RegistroMaestro).order_by(models.RegistroMaestro.idd.desc()).limit(5).all()
    return [{column.name: getattr(row, column.name) for column in row.__table__.columns} for row in rows]


def _count_assays_by_type(db: Session, identified_assays):
    label = _classified_assay_type(identified_assays.c.tipo)
    # Group the classified column so SQL Server sees one CASE with one set of bound parameters.
    classified = db.query(identified_assays.c.codigo, label.label("tipo")).subquery()
    rows = db.query(
        classified.c.tipo, func.count(classified.c.codigo.distinct())
    ).group_by(classified.c.tipo).all()
    return [
        {"etiqueta": name, "ensayos": count}
        for name, count in sorted(rows, key=lambda row: (row[0] is None, row[0] or ""))
    ]


def _stacked_assay_distribution(db: Session, identified_assays, dimension):
    group = func.nullif(func.ltrim(func.rtrim(dimension)), literal_column("''"))
    assay_type = identified_assays.c.tipo
    # Each stack partitions its total. If types conflict, prefer the latest typed row.
    ranked = db.query(
        group.label("grupo"),
        assay_type,
        func.row_number().over(
            partition_by=(group, identified_assays.c.codigo),
            order_by=(case((assay_type.is_(None), 1), else_=0), identified_assays.c.idd.desc()),
        ).label("prioridad"),
    ).subquery()

    counts = db.query(ranked.c.grupo, ranked.c.tipo, func.count()).filter(
        ranked.c.prioridad == 1
    ).group_by(ranked.c.grupo, ranked.c.tipo).all()

    groups = {}
    for group_label, kind, count in counts:
        label = _ASSAY_SERIES.get(kind.casefold(), kind) if kind else "Sin tipo"
        series = groups.setdefault(group_label, {})
        key = label.casefold()
        if key not in series:
            series[key] = {"etiqueta": label, "ensayos": 0}
        series[key]["ensayos"] += count

    return [
        {
            "etiqueta": group_label,
            "ensayos": sum(segment["ensayos"] for segment in series.values()),
            "series": list(series.values()),
        }
        for group_label, series in sorted(groups.items(), key=lambda item: (item[0] is None, item[0] or ""))
    ]


_SUMMARY_PROJECT_ALIASES = {
    "ferro": ("ferro", "ferrobamba", "frbb"),
    "chalco": ("chalco", "chalcobamba", "chabb"),
    "charcas": ("charcas",),
}


@router.get("/resumen")
def get_ensayos_summary(
    db: Session = Depends(get_db),
    proyecto: Literal["ferro", "chalco", "charcas"] | None = None,
    campana: str | None = None,
):
    maestro = models.RegistroMaestro
    code = maestro.codigo_muestra
    kind = _nonblank_text(maestro.tipo_ensayo)
    identified = db.query(
        _summary_sample_key(db, code, kind).label("codigo"), kind.label("tipo"),
        maestro.idd, maestro.campana, maestro.laboratorio,
    ).filter(_nonblank_text(code).is_not(None))
    if proyecto is not None:
        project_name = func.lower(func.ltrim(func.rtrim(maestro.proyecto)))
        identified = identified.filter(project_name.in_(_SUMMARY_PROJECT_ALIASES[proyecto]))
    if campana and campana.strip():
        identified = identified.filter(_matches_choice(maestro.campana, campana))

    identified = identified.subquery()
    return {
        "total_ensayos": db.query(func.count(identified.c.codigo.distinct())).scalar() or 0,
        "por_campana": _stacked_assay_distribution(db, identified, identified.c.campana),
        "por_laboratorio": _stacked_assay_distribution(db, identified, identified.c.laboratorio),
        "por_tipo": _count_assays_by_type(db, identified),
        "campanas": _filter_choices(db.query(maestro).filter(_nonblank_text(code).is_not(None)), maestro.campana),
        "recent": _recent_ensayos(db),
    }


@router.get("/verificar/sondajes", response_model=list[str])
def search_verification_boreholes(
    q: str = Query("", max_length=100),
    db: Session = Depends(get_db),
):
    code = _nonblank_text(models.RegistroMaestro.sondaje)
    code_key = func.lower(code)
    suggestions = db.query(func.min(code).label("sondaje")).filter(code.isnot(None))
    if q.strip():
        suggestions = suggestions.filter(code_key.contains(q.strip().lower(), autoescape=True))
    results = suggestions.group_by(code_key).order_by("sondaje").all()
    return [row.sondaje for row in results]


def _matches_verification_borehole(sondaje: str):
    return func.lower(_nonblank_text(models.RegistroMaestro.sondaje)) == sondaje.strip().lower()


def _verification_project(db: Session, matching_hole):
    maestro = models.RegistroMaestro
    project = _nonblank_text(maestro.proyecto)
    return db.query(project).filter(matching_hole, project.isnot(None)).order_by(
        maestro.idd.desc()
    ).limit(1).scalar()


def _verification_sample_key(db: Session, kind):
    code = models.RegistroMaestro.codigo_muestra
    return case((_nonblank_text(code).isnot(None), _summary_sample_key(db, code, kind)))


@router.get("/verificar/perfil", response_model=schemas.AssayProfileResponse)
def get_verification_profile(
    sondaje: str = Query(min_length=1, max_length=100),
    db: Session = Depends(get_db),
):
    maestro = models.RegistroMaestro
    kind = _nonblank_text(maestro.tipo_ensayo)
    matching_hole = _matches_verification_borehole(sondaje)
    project = _verification_project(db, matching_hole)
    rows = db.query(
        _verification_sample_key(db, kind).label("codigo"),
        _classified_assay_type(kind).label("tipo_clave"),
        maestro.desde, maestro.hasta,
        _nonblank_text(maestro.lito1).label("lito1"),
        _nonblank_text(maestro.lito2).label("lito2"),
        _nonblank_text(maestro.lito3).label("lito3"),
    ).filter(
        matching_hole,
        maestro.desde >= 0,
        maestro.hasta > maestro.desde,
    ).distinct().order_by("codigo", "tipo_clave", maestro.desde, maestro.hasta).yield_per(500)

    deepest = None
    by_assay: dict[tuple[str, str | None], list[schemas.AssayProfileInterval]] = {}
    for row in rows:
        if not (isfinite(row.desde) and isfinite(row.hasta)):
            continue

        deepest = max(deepest or 0.0, row.hasta)
        if row.codigo is None:
            continue

        intervals = by_assay.setdefault((row.codigo, row.tipo_clave), [])
        if intervals and row.desde <= intervals[-1].hasta:
            interval = intervals[-1]
            interval.hasta = max(interval.hasta, row.hasta)
        else:
            interval = schemas.AssayProfileInterval(
                codigo=row.codigo, tipo_clave=row.tipo_clave, desde=row.desde, hasta=row.hasta, litologias=[],
            )
            intervals.append(interval)

        levels = (row.lito1, row.lito2, row.lito3)
        lithology = " / ".join(part for part in levels if part)
        if lithology and lithology not in interval.litologias:
            interval.litologias.append(lithology)
            color = lithology_color(project, *levels)
            if color:
                interval.colores_litologias[lithology] = color

    return schemas.AssayProfileResponse(
        profundidad_total=deepest,
        intervalos=sorted(
            (interval for intervals in by_assay.values() for interval in intervals),
            key=lambda interval: (interval.desde, interval.hasta, interval.codigo, interval.tipo_clave or ""),
        ),
    )


@router.get("/verificar", response_model=schemas.AssayVerificationResponse)
def get_assay_verification(
    sondaje: str = Query(min_length=1, max_length=100),
    tipo: str | None = Query(None, max_length=100),
    codigo_ensayo: str | None = Query(None, min_length=1, max_length=150),
    tipo_seleccion: str | None = Query(None, max_length=100),
    pagina: int = Query(1, ge=1),
    db: Session = Depends(get_db),
):
    maestro = models.RegistroMaestro
    kind = _nonblank_text(maestro.tipo_ensayo)
    classified = _classified_assay_type(kind).label("tipo_clave")
    matching_hole = _matches_verification_borehole(sondaje)

    types = db.query(classified).filter(matching_hole).distinct().order_by("tipo_clave").all()
    recorded_project = _verification_project(db, matching_hole)

    rows = db.query(maestro, classified).filter(matching_hole)
    if tipo is not None:
        rows = rows.filter(classified == tipo if tipo else classified.is_(None))

    count_key = _verification_sample_key(db, kind)
    total_rows, total_assays = rows.with_entities(func.count(maestro.idd), func.count(count_key.distinct())).one()
    table_rows = total_rows
    if codigo_ensayo is not None:
        rows = rows.filter(count_key == codigo_ensayo)
        if tipo_seleccion is not None:
            rows = rows.filter(classified == tipo_seleccion if tipo_seleccion else classified.is_(None))
        table_rows = rows.with_entities(func.count(maestro.idd)).scalar()

    page_size = 25
    pages = max(1, (table_rows + page_size - 1) // page_size)
    pagina = min(pagina, pages)

    records = rows.order_by(
        case((maestro.desde.is_(None), 1), else_=0), maestro.desde,
        case((maestro.hasta.is_(None), 1), else_=0), maestro.hasta, maestro.idd,
    ).offset((pagina - 1) * page_size).limit(page_size).all()

    return {
        "proyecto": recorded_project,
        "tipos": [row.tipo_clave for row in types],
        "total_ensayos": total_assays,
        "total_filas": total_rows,
        "pagina": pagina,
        "paginas": pages,
        "filas": [
            {**schemas.RegistroMaestroResponse.model_validate(record).model_dump(), "tipo_clave": assay_type}
            for record, assay_type in records
        ],
    }


@router.get("/stats")
def get_ensayos_stats(db: Session = Depends(get_db)):
    tot = db.query(func.count(models.RegistroMaestro.idd)).scalar() or 0
    ucs = db.query(func.count(models.RegistroMaestro.idd)).filter(
        or_(models.RegistroMaestro.tipo_ensayo.ilike("%ucs%"), models.RegistroMaestro.ucs_resistencia.isnot(None), models.RegistroMaestro.ucs_diametro.isnot(None))
    ).scalar() or 0
    elas = db.query(func.count(models.RegistroMaestro.idd)).filter(
        or_(models.RegistroMaestro.tipo_ensayo.ilike("%elastic%"), models.RegistroMaestro.elasticas_modulo_young.isnot(None))
    ).scalar() or 0
    trac = db.query(func.count(models.RegistroMaestro.idd)).filter(
        or_(models.RegistroMaestro.tipo_ensayo.ilike("%traccion%"), models.RegistroMaestro.tipo_ensayo.ilike("%brasil%"), models.RegistroMaestro.traccion_resistencia_mpa.isnot(None))
    ).scalar() or 0
    corte = db.query(func.count(models.RegistroMaestro.idd)).filter(
        or_(models.RegistroMaestro.tipo_ensayo.ilike("%corte%"), models.RegistroMaestro.corte_cohesion_mpa.isnot(None), models.RegistroMaestro.corte_area.isnot(None))
    ).scalar() or 0
    triax = db.query(func.count(models.RegistroMaestro.idd)).filter(
        or_(models.RegistroMaestro.tipo_ensayo.ilike("%triaxial%"), models.RegistroMaestro.triaxial_esfuerzo_maximo.isnot(None))
    ).scalar() or 0
    prop = db.query(func.count(models.RegistroMaestro.idd)).filter(
        models.RegistroMaestro.prop_peso_unitario_geometrico.isnot(None)
    ).scalar() or 0

    return {
        "total": tot,
        "counts": {
            "ucs": ucs,
            "elasticas": elas,
            "traccion": trac,
            "corte": corte,
            "triaxial": triax,
            "propiedades": prop
        },
        "recent": _recent_ensayos(db),
        "por_campana": _count_rows_by(db, models.RegistroMaestro.campana),
        "por_laboratorio": _count_rows_by(db, models.RegistroMaestro.laboratorio)
    }

@router.get("/sondajes-registro")
def get_registration_boreholes(db: Session = Depends(get_db)):
    """Lista los sondajes fuente del formulario de alta."""
    if db.get_bind().dialect.name != "mssql":
        raise HTTPException(status_code=503, detail="La consulta de sondajes requiere SQL Server.")

    rows = db.execute(text("""
        SELECT SondajeID AS id, CodigoSondaje AS code, Proyecto AS project
        FROM dbo.Sondajes
        ORDER BY CodigoSondaje
    """)).mappings()
    return [dict(row) for row in rows]


@router.get("/sondajes-propuesta", response_model=list[schemas.ProposalBoreholeResponse])
def get_proposal_boreholes(db: Session = Depends(get_db)):
    """Lista los sondajes y proyectos reconocidos del Registro Maestro."""
    maestro = models.RegistroMaestro
    code = _nonblank_text(maestro.sondaje)
    aliases = {
        alias: project
        for project, names in _SUMMARY_PROJECT_ALIASES.items()
        for alias in names
    }
    project = case(aliases, value=func.lower(_nonblank_text(maestro.proyecto)))
    source = db.query(
        code.label("code"), func.lower(code).label("code_key"), project.label("project"),
    ).filter(code.isnot(None)).subquery()
    rows = db.query(
        func.min(source.c.code).label("code"),
        func.min(source.c.project).label("project"),
        func.count(source.c.project.distinct()).label("project_count"),
    ).group_by(source.c.code_key).order_by("code").all()

    return [
        {"code": row.code, "project": row.project if row.project_count == 1 else None}
        for row in rows
    ]


@router.get("/validar-muestra")
def validate_registration_sample(
    desde: Decimal = Query(ge=0, le=99999999.99),
    hasta: Decimal = Query(ge=0, le=99999999.99),
    ensayo: Literal["TX", "UCS", "CD", "TI", "CE", "PF"] | None = Query(default=None),
    sondaje_id: int | None = Query(default=None, gt=0),
    sondaje_codigo: str | None = Query(default=None, min_length=1, max_length=100),
    db: Session = Depends(get_db),
):
    if desde >= hasta:
        raise HTTPException(status_code=422, detail="Desde debe ser menor que Hasta.")
    if db.get_bind().dialect.name != "mssql":
        raise HTTPException(status_code=503, detail="La validación requiere SQL Server.")

    from app.services.sample_validation import resolve_borehole
    resolved_id, _ = resolve_borehole(db, sondaje_id, sondaje_codigo)
    return validate_sample_interval(db, resolved_id, desde, hasta, ensayo)


@router.get("/sondajes", response_model=List[str])
def get_sondajes_list(db: Session = Depends(get_db)):
    results = db.query(models.RegistroMaestro.sondaje).distinct().all()
    return sorted([r[0] for r in results if r[0]])

@router.get("/campanias", response_model=List[str])
def get_campanias_list(db: Session = Depends(get_db)):
    results = db.query(models.RegistroMaestro.campana).distinct().all()
    return sorted([str(r[0]).strip() for r in results if r[0]])

@router.get("/export-excel")
def export_excel_filtered(
    q: Optional[str] = None,
    tipo_ensayo: Optional[str] = None,
    proyecto: Optional[str] = None,
    campana: Optional[str] = None,
    db: Session = Depends(get_db)
):
    query = db.query(models.RegistroMaestro)
    if q and q.strip():
        term = f"%{q.strip()}%"
        query = query.filter(or_(models.RegistroMaestro.sondaje.ilike(term), models.RegistroMaestro.codigo_muestra.ilike(term)))
    if proyecto and proyecto.strip():
        query = query.filter(models.RegistroMaestro.proyecto.ilike(f"%{proyecto.strip()}%"))
    if campana and campana.strip():
        query = query.filter(models.RegistroMaestro.campana.ilike(f"%{campana.strip()}%"))

    items = query.order_by(models.RegistroMaestro.idd.asc()).all()
    records_list = [{col.name: getattr(it, col.name) for col in it.__table__.columns} for it in items]
    
    excel_stream = export_ensayos_to_excel(records_list, title_desc="Exportación Filtrada")
    return StreamingResponse(
        excel_stream,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": "attachment; filename=Ensayos_Especiales_Exportacion.xlsx"}
    )

@router.get("/{idd}", response_model=schemas.RegistroMaestroResponse)
def get_ensayo_by_idd(idd: int, db: Session = Depends(get_db)):
    item = db.query(models.RegistroMaestro).filter_by(idd=idd).first()
    if not item:
        raise HTTPException(status_code=404, detail=f"Ensayo con IDD {idd} no encontrado.")
    return item

@router.post("/registro", status_code=201)
def create_assay_registration(payload: AssayRegistration, db: Session = Depends(get_db)):
    return register_assay(payload, db)


@router.post("/batch-upsert")
def batch_upsert_ensayos(
    payload: List[Dict[str, Any]],
    db: Session = Depends(get_db)
):
    """
    UPSERT Transaccional Seguro:
    Inserta o actualiza únicamente los registros enviados en la carga sin tocar ni borrar
    el resto de filas de la base de datos (eliminación total de DELETE FROM registro_maestro).
    """
    if not payload:
        return {"status": "success", "upserted_count": 0}

    valid_cols = {col.name for col in models.RegistroMaestro.__table__.columns}
    upserted_count = 0

    try:
        # Procesar en lotes de 500 para respetar el límite de 2100 parámetros de SQL Server
        chunk_size = 500
        for i in range(0, len(payload), chunk_size):
            prepared = []
            for row_dict in payload[i:i + chunk_size]:
                from_excel = row_dict.get("_source") == "excel"
                if from_excel:
                    cleaned = imported_measurements(row_dict)
                else:
                    try:
                        idd = int(row_dict.get("idd"))
                    except (ValueError, TypeError):
                        continue
                    cleaned = {col: clamp_value(col, row_dict[col]) for col in valid_cols if col in row_dict}
                    cleaned["idd"] = idd
                    cleaned = calculate_derived_fields(cleaned)
                prepared.append((cleaned, from_excel))
            if not prepared:
                continue

            chunk_idds = [values["idd"] for values, _ in prepared]
            existing_rows = db.query(models.RegistroMaestro).filter(models.RegistroMaestro.idd.in_(chunk_idds)).all()
            existing_map = {row.idd: row for row in existing_rows}
            for cleaned, from_excel in prepared:
                idd = cleaned["idd"]
                if idd in existing_map:
                    existing_item = existing_map[idd]
                    if from_excel and not same_import_identity(existing_item, cleaned):
                        raise HTTPException(409, f"El IDD {idd} ya pertenece a otra muestra. Corrige el IDD en el Excel antes de volver a importar.")
                    for k, v in cleaned.items():
                        setattr(existing_item, k, v)
                else:
                    new_item = models.RegistroMaestro(**cleaned)
                    db.add(new_item)
                    existing_map[idd] = new_item

                upserted_count += 1

            db.flush()

        db.commit()
        return {"status": "success", "upserted_count": upserted_count}
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Fallo en batch upsert de ensayos: {e}")

@router.post("/batch-delete")
def batch_delete_ensayos(
    idds: List[int],
    db: Session = Depends(get_db)
):
    """
    Eliminación masiva por lote de registros específicos por su IDD.
    Maneja partición en lotes de 500 para SQL Server.
    """
    if not idds:
        return {"status": "success", "deleted_count": 0}

    try:
        deleted_count = 0
        chunk_size = 500
        for i in range(0, len(idds), chunk_size):
            chunk = idds[i:i + chunk_size]
            count = db.query(models.RegistroMaestro).filter(
                models.RegistroMaestro.idd.in_(chunk)
            ).delete(synchronize_session=False)
            deleted_count += count
        db.commit()
        return {"status": "success", "deleted_count": deleted_count}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Fallo al eliminar registros por lote: {e}")

@router.post("/clear-all", dependencies=[Depends(current_user)])
def clear_all_ensayos(
    db: Session = Depends(get_db)
):
    """
    Eliminación total de todos los registros de Ensayos Especiales (registro_maestro).
    Diseñado para pruebas y restablecimiento limpio de importaciones.
    """
    try:
        deleted_count = db.query(models.RegistroMaestro).delete(synchronize_session=False)
        db.commit()
        return {"status": "success", "deleted_count": deleted_count, "message": f"Se eliminaron {deleted_count} registros."}
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=f"Fallo al vaciar la tabla de ensayos: {e}")

@router.put("/{idd}", response_model=schemas.RegistroMaestroResponse)
def update_single_ensayo(idd: int, data: Dict[str, Any], db: Session = Depends(get_db)):
    item = db.query(models.RegistroMaestro).filter_by(idd=idd).first()
    if not item:
        raise HTTPException(status_code=404, detail=f"Ensayo con IDD {idd} no encontrado.")

    valid_cols = {col.name for col in models.RegistroMaestro.__table__.columns}

    # 1. Aplicar cambios a los campos enviados con clamping
    for k, v in data.items():
        if k in valid_cols and k != "idd":
            setattr(item, k, clamp_value(k, v))

    # 2. Recalcular campos derivados sobre el registro combinado (evita borrar campos no enviados)
    current_state = {col.name: getattr(item, col.name) for col in models.RegistroMaestro.__table__.columns}
    recalculated = calculate_derived_fields(current_state)
    for derived_col in ["longitud_muestra", "corte_esf_normal_mpa", "corte_esf_corte_mpa", "ucs_resistencia_calculada"]:
        if derived_col in recalculated:
            setattr(item, derived_col, recalculated[derived_col])

    db.commit()
    db.refresh(item)
    return item

@router.delete("/{idd}")
def delete_single_ensayo(idd: int, db: Session = Depends(get_db)):
    item = db.query(models.RegistroMaestro).filter_by(idd=idd).first()
    if not item:
        raise HTTPException(status_code=404, detail=f"Ensayo con IDD {idd} no encontrado.")
    db.delete(item)
    db.commit()
    return {"status": "success", "message": f"Ensayo {idd} eliminado correctamente."}
