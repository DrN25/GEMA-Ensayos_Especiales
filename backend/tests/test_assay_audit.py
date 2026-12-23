import math
from uuid import UUID

import pytest
from fastapi import HTTPException, Response
from sqlalchemy import create_engine, event, func, select
from sqlalchemy.orm import sessionmaker

from app.assay_audit import engine, router, store
from app.models import RegistroMaestro
from app.routers.ensayos import get_ensayos_summary


def row(idd=1, tipo_ensayo="UCS", codigo_muestra="DH-01-UCS-M01", **values):
    return {**dict.fromkeys(engine.ROW_FIELDS), "idd": idd, "tipo_ensayo": tipo_ensayo,
            "codigo_muestra": codigo_muestra, "sondaje": "DH-01", "anio": 2025,
            "laboratorio": "Geomec", "desde": 1.0, "hasta": 2.0,
            "longitud_muestra": 1.0, **values}


def evaluate(rows):
    audit = engine.Audit()
    findings = [item for source in rows for item in audit.observe(source)]
    findings.extend(audit.finish_groups())
    summary = audit.summary(total_assays=0)
    return summary, {item["id"]: item for item in summary["controles"]}, findings


def test_rows_with_missing_codes_and_measurements_are_evaluated():
    summary, controls, _ = evaluate([
        row(codigo_muestra="DH—01-UCS-M01(A)", ucs_diametro=5),
        row(2, codigo_muestra="DH-01-UCS-M01A", ucs_diametro=9),
        row(3, codigo_muestra=None),
        row(4, tipo_ensayo="Tracción indirecta", codigo_muestra="DH-01-TR-M01"),
    ])
    assert summary["corridas_evaluadas"] == 4
    assert controls["ID-01"]["estado"] == "Pendiente"
    assert controls["ID-01"]["hallazgos"] == 0
    assert controls["UCS-01"]["hallazgos"] == 1
    assert controls["UCS-01"]["pendientes"] == 1
    assert controls["CD-01"]["estado"] == "No aplica"


def test_elastic_essays_use_the_same_ucs_formula_and_an_inclusive_tolerance():
    value = 100 * 10 / (math.pi * (5 / 2) ** 2)
    _, controls, findings = evaluate([
        row(1, "Determinación de constantes elásticas", ucs_diametro=5, ucs_carga_rotura=100,
            ucs_resistencia=value * 1.025, elasticas_modulo_young=30, elasticas_poisson=0.20),
        row(2, "Determinación de constantes elásticas", ucs_diametro=5, ucs_carga_rotura=100,
            ucs_resistencia=value * 1.026, elasticas_modulo_young=30, elasticas_poisson=0.51),
        row(3, ucs_diametro=5, ucs_carga_rotura=100, ucs_resistencia=value,
            elasticas_modulo_young=30, elasticas_poisson=0.20),
    ])
    assert controls["UCS-03"]["evaluados"] == 3
    assert controls["UCS-03"]["hallazgos"] == 1
    assert controls["CE-04"]["hallazgos"] == 1
    assert controls["CE-02"]["hallazgos"] == 1
    failing = next(item for item in findings if item["control"] == "UCS-03")
    assert failing["evidencia"]["corridas"][0]["idd"] == 2
    assert failing["evidencia"]["valores"]["UCS calculada (MPa)"] == pytest.approx(value)


def cd(idd, x, y, **values):
    return row(idd, "Corte directo", "DH-01-CD-M01", corte_esf_normal_mpa=x, corte_esf_corte_mpa=y,
               corte_esf_normal_kpa=x * 1000, corte_esf_corte_kpa=y * 1000,
               corte_cohesion_mpa=0.1, corte_area=30, corte_angulo_friccion=45, **values)


def test_direct_shear_groups_by_context_and_checks_sequence_in_idd_order():
    _, controls, findings = evaluate([cd(8, 0.4, 0.5), cd(4, 0.1, 0.2), cd(6, 0.2, 0.3),
                                      cd(9, 0.6, 0.7, anio=2024)])
    assert controls["CD-06"]["hallazgos"] == 0
    assert controls["CD-06"]["pendientes"] == 1
    fit = next(f for f in findings if f["control"] == "CD-08" and f["estado"] == "Referencia")
    assert [item["idd"] for item in fit["evidencia"]["corridas"]] == [4, 6, 8]
    assert fit["evidencia"]["valores"]["φ (°) calculado"] == pytest.approx(45)
    _, controls, _ = evaluate([cd(4, 0.4, 0.5), cd(6, 0.2, 0.3)])
    assert controls["CD-06"]["hallazgos"] == 1


def tx(idd, suffix, x, **values):
    return row(idd, "Compresión triaxial", "DH-01-TX-M01" + suffix,
               triaxial_carga_confinamiento=x, triaxial_esfuerzo_maximo=x + math.sqrt(10000 + 1000 * x),
               triaxial_resistencia_mpa=100, triaxial_mi=10, triaxial_cohesion_mpa=4,
               triaxial_angulo_friccion=25, triaxial_rotura="I", **values)


def test_triaxial_controls_keep_lettered_stages_and_original_codes():
    stages = [tx(1, "(A)", 0), tx(2, "B", 3), tx(3, "C", 6)]
    summary, controls, findings = evaluate(stages)
    assert summary["corridas_evaluadas"] == 3
    assert controls["TX-06"]["estado"] == "Conforme"
    assert controls["TX-03"]["estado"] == "Conforme"
    mc = next(f for f in findings if f["control"] == "TX-07")
    assert mc["estado"] == "Referencia"
    assert [item["codigo"] for item in mc["evidencia"]["corridas"]] == [s["codigo_muestra"] for s in stages]
    _, checks, _ = evaluate(stages + [tx(4, "", 0), tx(5, "A", 0, laboratorio="UNI")])
    assert checks["TX-08"]["hallazgos"] == 2


@pytest.fixture
def sessions():
    db = create_engine("sqlite://", execution_options={"schema_translate_map": {"dbo": None}})

    @event.listens_for(db, "connect")
    def foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys = ON")

    RegistroMaestro.__table__.create(db)
    store.AuditBase.metadata.create_all(db)
    try:
        yield sessionmaker(db)
    finally:
        db.dispose()


def test_published_total_matches_summary_with_triaxial_groups_and_blank_codes(sessions):
    entries = [
        tx(1, "", 0), tx(2, "A", 3), tx(3, "B", 6, laboratorio="UNI", anio=2024),
        row(4, "TX", "DH-01-TRX-M02A", laboratorio=None),
        row(5, "Compresión triaxial", "DH-01-TRX-M02B"),
        row(6, "UCS", "DH-01-TX-M03A"), row(7, "UCS", "DH-01-TX-M03B"),
        row(8, codigo_muestra="   "), row(9, codigo_muestra=None),
    ]
    with sessions.begin() as db:
        db.add_all(RegistroMaestro(**entry) for entry in entries)
    with sessions() as db:
        run_id = store.start(db)
    store.process(run_id, sessions)
    with sessions() as db:
        result = store.status(db)["resultado"]
        assert result["ensayos_totales"] == get_ensayos_summary(db)["total_ensayos"] == 4
        assert result["corridas_evaluadas"] == len(entries)
        assert not result["requiere_actualizacion"]
        db.get(store.AuditRun, run_id).version = "2026-11-v1"
        db.commit()
        assert store.status(db)["resultado"]["requiere_actualizacion"]


def test_fegt21_006_triaxial_exception_keeps_two_assays_of_three_rows(sessions):
    hole = "FEGT21-006"
    suffixes = ("M3A", "M3A", "M3A1", "M3B", "M3B1", "M3B1")
    entries = [
        row(
            index, "Compresión triaxial", f"{hole}-TX-{suffix}",
            sondaje=hole, campana="2025", proyecto="ferro",
            triaxial_carga_confinamiento=index, triaxial_esfuerzo_maximo=50 + index * 5,
        )
        for index, suffix in enumerate(suffixes, 1)
    ]
    _, controls, findings = evaluate(entries)
    groups = {
        item["codigo"]: [ref["codigo"] for ref in item["evidencia"]["corridas"]]
        for item in findings if item["control"] == "TX-07"
    }
    assert groups == {
        f"{hole}-TX-M3A": [f"{hole}-TX-{suffix}" for suffix in suffixes[:3]],
        f"{hole}-TX-M3B": [f"{hole}-TX-{suffix}" for suffix in suffixes[3:]],
    }
    assert controls["TX-08"]["hallazgos"] == 0
    with sessions.begin() as db:
        db.add_all(RegistroMaestro(**entry) for entry in entries)
        run_id = store.start(db)
    store.process(run_id, sessions)
    with sessions() as db:
        result = store.status(db)["resultado"]
        summary = get_ensayos_summary(db)
        assert result["ensayos_totales"] == summary["total_ensayos"] == 2
        assert result["corridas_evaluadas"] == 6
        assert summary["por_tipo"] == [{"etiqueta": "TX", "ensayos": 2}]
        assert summary["por_campana"][0]["ensayos"] == summary["por_laboratorio"][0]["ensayos"] == 2
        assert get_ensayos_summary(db, proyecto="ferro")["total_ensayos"] == 2

        db.get(store.AuditRun, run_id).version = "2026-12-v2"
        db.commit()
        assert store.status(db)["resultado"]["requiere_actualizacion"]


def test_empty_register_publishes_zero_assays_and_rows(sessions):
    with sessions() as db:
        run_id = store.start(db)
    store.process(run_id, sessions)
    with sessions() as db:
        result = store.status(db)["resultado"]
        assert (result["ensayos_totales"], result["corridas_evaluadas"]) == (0, 0)


def test_snapshot_survives_failed_attempt_and_replaces_old_details(sessions):
    with sessions.begin() as db:
        db.add_all(RegistroMaestro(**row(idd, ucs_diametro=9)) for idd in range(1, 270))
    with sessions() as db:
        assert store.status(db) == {"resultado": None, "ejecucion": None}
        first = store.start(db)
        assert store.start(db) is None
        assert store.status(db)["ejecucion"]["estado"] == "ejecutando"
    store.process(first, sessions)
    with sessions() as db:
        result = store.status(db)["resultado"]
        assert result["id"] == first
        assert result["corridas_evaluadas"] == 269
        page = router.list_detail(UUID(first), "UCS-01", Response(), 2, 25, 2025, "Geomec", "UCS", "Revisar", db)
        assert page["total"] == 269 and len(page["items"]) == 25
        assert page["items"][0]["corridas"] == [{"idd": 26, "codigo": "DH-01-UCS-M01"}]
        second = store.start(db)
    partial = engine.Audit()
    store.flush(sessions, second, list(partial.observe(row(999, ucs_diametro=9))))
    with sessions() as db:
        with pytest.raises(HTTPException) as unpublished:
            router.list_detail(UUID(second), "UCS-01", Response(), 1, 25, None, None, None, None, db)
        assert unpublished.value.status_code == 404
    store.fail(sessions, second)
    with sessions() as db:
        assert store.status(db)["resultado"]["id"] == first
        assert store.status(db)["ejecucion"]["estado"] == "fallido"
        assert db.scalar(select(func.count()).select_from(store.AuditDetail).where(store.AuditDetail.ejecucion_id == second)) == 0
        third = store.start(db)
    store.process(third, sessions)
    with sessions() as db:
        assert store.status(db)["resultado"]["id"] == third
        assert db.scalar(select(func.count()).select_from(store.AuditRun)) == 1
        assert db.scalar(select(func.count()).select_from(RegistroMaestro)) == 269
        assert db.scalar(select(func.count()).select_from(store.AuditDetail).where(store.AuditDetail.ejecucion_id == first)) == 0
        with pytest.raises(HTTPException) as gone:
            router.list_detail(UUID(first), "UCS-01", Response(), 1, 25, None, None, None, None, db)
        assert gone.value.status_code == 404


def test_expired_worker_cannot_publish_or_modify_replacement(sessions, monkeypatch):
    instant = store.now()
    monkeypatch.setattr(store, "now", lambda: instant)
    with sessions() as db:
        old = store.start(db)
    instant += store.LEASE_DURATION
    with sessions() as db:
        assert store.status(db)["ejecucion"]["estado"] == "fallido"
        new = store.start(db)
    with pytest.raises(store.ExecutionLost):
        store.publish(sessions, old, {})
    with sessions() as db:
        assert store.status(db)["ejecucion"]["id"] == new
