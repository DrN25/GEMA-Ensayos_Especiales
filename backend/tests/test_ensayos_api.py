# -*- coding: utf-8 -*-
"""
tests/test_ensayos_api.py — Pruebas de endpoints API y validaciones generales.
Utiliza el fixture `client` con base de datos en memoria para aislamiento 100% seguro.
"""
import pytest
from app.core.rules import validate_record_qaqc, calculate_derived_fields, clamp_value
from app.models import RegistroMaestro

def test_root_and_health(client):
    res = client.get("/")
    assert res.status_code == 200
    assert res.json()["status"] == "online"

    res_h = client.get("/api/health")
    assert res_h.status_code == 200
    assert res_h.json()["bd"] == "ok"

def test_config_columnas_ssot(client):
    res = client.get("/api/config/columnas")
    assert res.status_code == 200
    data = res.json()
    assert "columns" in data
    assert len(data["columns"]) == 48
    assert "modules" in data

def test_rules_validation():
    # 1. Error de orden en profundidades
    bad_depth_record = {"idd": 999, "sondaje": "DH-01", "desde": 15.0, "hasta": 10.0}
    alerts = validate_record_qaqc(bad_depth_record)
    assert any(a["code"] == "ERR_PROF_ORDEN" for a in alerts)

    # 2. Error en relación de Poisson
    bad_poisson = {"idd": 999, "sondaje": "DH-01", "elasticas_poisson": 0.85}
    alerts = validate_record_qaqc(bad_poisson)
    assert any(a["code"] == "ERR_POISSON_BOUNDS" for a in alerts)

    # 3. Cálculo de longitud de muestra
    derived = calculate_derived_fields({"desde": 10.0, "hasta": 12.35})
    assert derived["longitud_muestra"] == 2.35

def test_ensayos_paginated_api(client):
    res = client.get("/api/ensayos?page=1&page_size=20")
    assert res.status_code == 200
    data = res.json()
    assert "items" in data
    assert "total_filtered" in data
    assert "total_pages" in data
    assert data["page"] == 1

def test_batch_upsert_non_destructive(client):
    test_rows = [
        {
            "idd": 999901,
            "sondaje": "TEST-PONITAIL-01",
            "codigo_muestra": "TEST-01",
            "desde": 5.0,
            "hasta": 6.5,
            "campana": "2026",
            "tipo_ensayo": "UCS"
        }
    ]
    res = client.post("/api/ensayos/batch-upsert", json=test_rows)
    assert res.status_code == 200
    assert res.json()["upserted_count"] == 1

    # Verificar que existe
    res_get = client.get("/api/ensayos/999901")
    assert res_get.status_code == 200
    assert res_get.json()["sondaje"] == "TEST-PONITAIL-01"

    # Eliminar
    res_del = client.delete("/api/ensayos/999901")
    assert res_del.status_code == 200

def test_legacy_aliases(client):
    res_db = client.get("/api/db-status")
    assert res_db.status_code == 200
    assert "db_type" in res_db.json()

    test_row = [{
        "idd": 999902,
        "sondaje": "TEST-ALIAS",
        "codigo_muestra": "TEST-AL-01"
    }]
    res_bulk = client.post("/api/records/bulk", json=test_row)
    assert res_bulk.status_code == 200
    assert res_bulk.json()["upserted_count"] == 1

    client.delete("/api/ensayos/999902")

def test_legacy_audit_routes_are_retired(client):
    assert client.get("/api/auditoria/history").status_code == 404
    assert client.post("/api/auditoria/importar-excel-bulk").status_code == 404

def test_proposal_boreholes_use_only_recognized_master_projects(client, db_session):
    records = [
        ("DRILL-01", "Proyecto Geotecnico"),
        (" drill-01 ", " FERRO "),
        ("DRILL-01", "FRBB"),
        ("DRILL-02", "Proyecto Geotecnico"),
        ("DRILL-03", "CHALCO"),
        ("DRILL-03", "CHARCAS"),
        ("DRILL-04", "CHABB"),
        ("DRILL-05", " Charcas "),
        ("  ", "FERRO"),
    ]
    db_session.add_all([
        RegistroMaestro(idd=index, sondaje=code, proyecto=project)
        for index, (code, project) in enumerate(records, 1)
    ])
    db_session.flush()

    response = client.get("/api/ensayos/sondajes-propuesta")
    assert response.status_code == 200
    assert response.json() == [
        {"code": "DRILL-01", "project": "ferro"},
        {"code": "DRILL-02", "project": None},
        {"code": "DRILL-03", "project": None},
        {"code": "DRILL-04", "project": "chalco"},
        {"code": "DRILL-05", "project": "charcas"},
    ]


def test_ensayos_stats(client):
    res = client.get("/api/ensayos/stats")
    assert res.status_code == 200
    data = res.json()
    assert "total" in data
    assert "counts" in data
    assert "recent" in data
    assert isinstance(data["counts"], dict)
    assert "ucs" in data["counts"]
    assert "elasticas" in data["counts"]

def test_batch_delete_api(client):
    rows = [
        {"idd": 88801, "sondaje": "DH-DEL-01", "codigo_muestra": "S-01"},
        {"idd": 88802, "sondaje": "DH-DEL-02", "codigo_muestra": "S-02"},
        {"idd": 88803, "sondaje": "DH-DEL-03", "codigo_muestra": "S-03"},
    ]
    upsert_res = client.post("/api/ensayos/batch-upsert", json=rows)
    assert upsert_res.status_code == 200
    assert upsert_res.json()["upserted_count"] == 3

    # Delete 88801 and 88803 in batch
    del_res = client.post("/api/ensayos/batch-delete", json=[88801, 88803])
    assert del_res.status_code == 200
    assert del_res.json()["deleted_count"] == 2

    # Verify 88801 and 88803 are gone, 88802 remains
    assert client.get("/api/ensayos/88801").status_code == 404
    assert client.get("/api/ensayos/88803").status_code == 404
    assert client.get("/api/ensayos/88802").status_code == 200

    # Cleanup remaining row
    client.delete("/api/ensayos/88802")

def test_clear_all_api(client):
    rows = [
        {"idd": 77701, "sondaje": "DH-CLR-01"},
        {"idd": 77702, "sondaje": "DH-CLR-02"}
    ]
    client.post("/api/ensayos/batch-upsert", json=rows)
    
    # Vaciar todos los registros
    clear_res = client.post("/api/ensayos/clear-all")
    assert clear_res.status_code == 200
    assert clear_res.json()["status"] == "success"
    assert clear_res.json()["deleted_count"] >= 2

    # Verificar que el total de registros es 0
    res = client.get("/api/ensayos?page=1&page_size=10")
    assert res.status_code == 200
    assert res.json()["total_filtered"] == 0
def test_grid_filters_use_the_full_module_before_pagination(client, db_session):
    db_session.add_all([
        RegistroMaestro(idd=4501, sondaje="BH-01", codigo_muestra="BH-01-UCS-M01",
                        laboratorio="Geomec", campana="2025", proyecto="FERRO", sectores="N", tipo_ensayo="UCS",
                        ucs_resistencia=35),
        RegistroMaestro(idd=4502, sondaje="BH-02", codigo_muestra="BH-02-TX-M02A",
                        laboratorio=" UNI ", campana=" 2026 ", proyecto=" CHALCO ", sectores="S",
                        tipo_ensayo="Compresión triaxial", triaxial_resistencia_mpa=50),
        RegistroMaestro(idd=4503, sondaje="BH-02", codigo_muestra="BH-02-TX-M03A",
                        laboratorio="uni", campana="2026", proyecto="chalco", sectores="s",
                        tipo_ensayo="TX", triaxial_resistencia_mpa=51),
        RegistroMaestro(idd=4504, sondaje="BH-03", codigo_muestra="BH-03-TX-M01",
                        laboratorio="Sin medición", campana="2026", proyecto="chalco", sectores="s",
                        tipo_ensayo="Compresión triaxial"),
    ])
    db_session.flush()

    catalogs = client.get("/api/ensayos/filtros").json()
    assert {name.lower() for name in catalogs["laboratorio"]} == {"geomec", "uni", "sin medición"}
    assert set(catalogs["campana"]) == {"2025", "2026"}
    assert set(catalogs["clave_tipo"]) == {"UCS", "TX"}
    scoped = client.get("/api/ensayos/filtros", params={"modulo": "triaxial"}).json()
    assert [name.lower() for name in scoped["laboratorio"]] == ["uni"]
    assert "clave_tipo" not in scoped

    filters = {"modulo": "registro_maestro", "sondaje": "bh-02", "muestra": "tx-m0",
               "laboratorio": "UNI", "campana": "2026", "proyecto": "CHALCO", "sector": "S",
               "clave_tipo": "TX", "page_size": 1}
    for page, expected in ((1, 4502), (2, 4503)):
        response = client.get("/api/ensayos", params={**filters, "page": page})
        assert response.status_code == 200
        data = response.json()
        assert data["total_filtered"] == data["total_pages"] == 2
        assert data["kpis"]["total_sondajes"] == 1
        assert [row["idd"] for row in data["items"]] == [expected]
    response = client.get("/api/ensayos", params={"modulo": "triaxial", "campana": "2026", "page_size": 1})
    assert response.json()["total_filtered"] == 2
