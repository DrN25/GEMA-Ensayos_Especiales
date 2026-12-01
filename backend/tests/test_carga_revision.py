from collections import Counter
from contextlib import closing
from io import BytesIO
from math import atan, degrees
import re
from types import SimpleNamespace

import pytest
from fastapi import FastAPI, Header
from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook

from app.carga_revision.catalog import SOURCE, lithology_status
from app.carga_revision.export import CATALOG, DASHBOARD, DETAIL
from app.carga_revision.guidance import EXPLANATIONS
from app.carga_revision.rules import CONTROLS
from app.carga_revision.router import Jobs, carga_revision_router
from app.carga_revision.service import review_workbook
from app.carga_revision.workbook import InputError
from app.config.columns_config import COLUMNS_CONFIG


def row(**values):
    return {
        "proyecto": "ferro", "sondaje": "DH-01", "codigo_muestra": "DH-01-UCS-M01", "tipo_ensayo": "UCS",
        "anio": 2025, "laboratorio": "GeoBlast", "desde": 4, "hasta": 4.5, "longitud_muestra": 0.5,
        "lito1": "MZB", "lito2": "MZB", "lito3": "MZB_EQ",
        "ucs_diametro": 5, "ucs_carga_rotura": 200, "ucs_resistencia": 101.86, **values,
    }


def create_source(path, records):
    aliases = {
        "idd": "id", "ucs_rotura": "Rotura_UX", "triaxial_rotura": "Rotura_TX",
        "corte_cohesion_mpa": "CD_Cohesion (Mpa)", "triaxial_cohesion_mpa": "TX_Cohesion (Mpa)",
        "corte_angulo_friccion": "CD_Ang. Friccion (°)", "triaxial_angulo_friccion": "TX_Ang. Friccion (°)",
    }
    excluded = {"ucs_resistencia_calculada", "traccion_vacia_28"}
    cols = [col for col in COLUMNS_CONFIG if col["db_name"] not in excluded]
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = "Datos base"
    sheet.append(["Datos del laboratorio"])
    sheet.append([aliases.get(col["db_name"], col["excel_name"]) for col in cols])
    for index, values in enumerate(records, 10):
        sheet.append([index if col["db_name"] == "idd" else values.get(col["db_name"]) for col in cols])
        for cell in sheet[sheet.max_row]:
            if cell.data_type == "f":
                cell.data_type = "s"
    workbook.save(path)


def execute(tmp_path, records, project="ferrobamba"):
    source = tmp_path / "entrada.xlsx"
    output = tmp_path / "resultado.xlsx"
    create_source(source, records)
    summary = review_workbook(source, output, project, source.name, lambda *_: None)
    return summary, load_workbook(output)


def test_catalogs_use_the_supplied_alternatives_and_keep_ambiguity():
    assert tuple(len(rows.split()) for rows in SOURCE.values()) == (31, 45)
    assert lithology_status("chalcobamba", " lmt ", "GSK", "LMT_M")[0] == "ok"
    assert lithology_status("chalcobamba", "LMT", "GSK", "LMT_Mg")[0] == "alert"
    assert lithology_status("chalcobamba", "LMT", "PSK", "LMT_Mg")[0] == "ok"
    assert lithology_status("ferrobamba", "LMT", "GSK", "LMT_Mg")[0] == "warning"
    assert lithology_status("chalcobamba", "HBX / LMT", "HBX", "HBX_CM")[0] == "ok"
    assert lithology_status("chalcobamba", "HBX", "HBX", "HBX_CM")[0] == "warning"
    assert lithology_status("ferrobamba", "INTRUSIVO", "EPG", "-")[0] == "ok"
    assert lithology_status("ferrobamba", "INTRUSIVO", "EPG", None)[0] == "pending"
    assert lithology_status("ferrobamba", "INTRUSIVO", "EPG", "NR")[0] == "alert"
    assert lithology_status("chalcobamba", "SHL", "HFL", "SHL_MA")[0] == "ok"
    assert lithology_status("ferrobamba", "DI", "DI", "DIO_2")[0] == "alert"


def test_clean_workbook_has_three_sheets_with_source_order_and_no_extra_tabs(tmp_path):
    summary, result = execute(tmp_path, [row(proyecto="FRBB")])
    with closing(result):
        assert result.sheetnames == [DASHBOARD, CATALOG, DETAIL]
        assert summary["rows"] == summary["assays"] == 1 and summary["findings"] == 0
        assert result[DETAIL].max_row == 5
        catalogue = result[CATALOG]
        assert set(EXPLANATIONS) == set(CONTROLS)
        assert catalogue["D4"].value == "Método, fórmula y datos requeridos"
        by_code = {row[0].value: row[3] for row in catalogue.iter_rows(min_row=5)}
        assert "0,025 × UCS calculada" in by_code["UCS-03"].value
        assert "R² ≥ 0,95" in by_code["CD-08"].value
        assert "\nDatos faltantes" in by_code["CD-08"].value
        assert by_code["CD-08"].data_type == "s" and by_code["CD-08"].alignment.wrap_text
        assert result[DASHBOARD]["A10"].hyperlink.location == "'Catálogo de errores'!A1"
        assert result[DASHBOARD]["F8"].value == 0


def test_group_findings_have_multiple_source_rows_but_count_once(tmp_path):
    def tx(sigil, suffix, x, y, lab="Geomec"):
        return row(codigo_muestra=f"DH-01-{sigil}-M01{suffix}", tipo_ensayo="Compresión triaxial", laboratorio=lab,
                   triaxial_carga_confinamiento=x, triaxial_esfuerzo_maximo=y, triaxial_resistencia_mpa=70,
                   triaxial_mi=10, triaxial_cohesion_mpa=6, triaxial_angulo_friccion=35, triaxial_rotura="II")

    def cd(x):
        return row(codigo_muestra="DH-01-CD-M02", tipo_ensayo="Corte directo", corte_area=20,
                   corte_esf_normal_mpa=x, corte_esf_corte_mpa=0.2 + x * 0.5,
                   corte_cohesion_mpa=0.2, corte_angulo_friccion=degrees(atan(0.5)))

    summary, book = execute(tmp_path, [tx("TX", "A", 2, 50), tx("TRX", "(B)", 4, 45), cd(1), cd(2)])
    with closing(book):
        controls = {rule["id"]: rule for rule in summary["controls"]}
        assert controls["ID-01"]["findings"] == 0
        assert controls["TX-03"]["evaluated"] == 1 and controls["TX-03"]["findings"] == 0
        assert controls["TX-04"]["findings"] == 1
        assert controls["CD-08"]["findings"] == 0 and controls["CD-09"]["warnings"] == 1
        assert summary["assays"] == 2 and summary["findings"] == 2 and summary["affected_rows"] == 4
        evidence = list(book[DETAIL].values)[5:]
        assert Counter(entry[0] for entry in evidence) == {1: 2, 2: 2}
        assert {entry[4] for entry in evidence} == {3, 4, 5, 6}
        assert {entry[7] for entry in evidence if entry[1] == "TX-04"} == {"DH-01-TX-M01A", "DH-01-TRX-M01(B)"}
        targets = [c.hyperlink.location for c in book[CATALOG]["L"] if c.hyperlink]
        assert len(targets) == 2
        assert set(targets) == {f"'{title}'!A1" for title in book.sheetnames[3:]}
        assert len(book[DASHBOARD]._charts) == 1
        assert all(len(name) <= 31 for name in book.sheetnames)


def test_project_validation_and_missing_cells(tmp_path):
    with pytest.raises(InputError, match=r"Filas: 4 \(chalco\)"):
        execute(tmp_path, [row(), row(proyecto="chalco")])
    with pytest.raises(InputError, match="Proyecto.*vacía"):
        execute(tmp_path, [row(proyecto=None)])
    summary, book = execute(tmp_path, [row(proyecto="Chalco", lito1="DI", lito2="DI", lito3="DIO_2"),
                                       row(proyecto=None, lito1="DI", lito2="DI", lito3=None)], "chalcobamba")
    book.close()
    controls = {rule["id"]: rule for rule in summary["controls"]}
    assert controls["ID-03"]["warnings"] == 1
    assert controls["LIT-01"]["pending"] == 1
    assert controls["LIT-01"]["status"] == "Evaluación parcial"


def test_workbook_input_cannot_be_reexported_as_formulas(tmp_path):
    summary, book = execute(tmp_path, [row(codigo_muestra="=1+1")])
    with closing(book):
        assert summary["findings"] == 1
        assert book[DETAIL]["H6"].value == "=1+1" and book[DETAIL]["H6"].data_type == "s"


def test_job_api_download_is_scoped_and_disposable(tmp_path):
    source = tmp_path / "source.xlsx"
    create_source(source, [row()])
    app = FastAPI()

    def user(x_user: int = Header(1)):
        return SimpleNamespace(id=x_user)

    app.include_router(carga_revision_router(user))
    with TestClient(app) as client:
        prefix = "/api/carga-revision"
        response = client.post(prefix, data={"proyecto": "ferrobamba"}, files={"file": (source.name, source.read_bytes())})
        assert response.status_code == 202
        location = prefix + "/" + response.json()["id"]
        status = client.get(location).json()
        assert status["phase"] == "listo"
        filename = status["download_filename"]
        assert re.fullmatch(r"Revision_Ensayos_ferrobamba_\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}_[0-9a-f]{8}\.xlsx", filename)
        assert filename.endswith(status["id"][:8] + ".xlsx")
        assert client.get(location, headers={"X-User": "2"}).status_code == 404
        assert client.get(location + "/excel", headers={"X-User": "2"}).status_code == 404
        download = client.get(location + "/excel")
        assert download.status_code == 200 and download.headers["cache-control"] == "no-store"
        assert download.headers["content-disposition"] == f'attachment; filename="{filename}"'
        with closing(load_workbook(BytesIO(download.content))) as book:
            assert book.sheetnames == [DASHBOARD, CATALOG, DETAIL]
        assert client.delete(location).status_code == 204
        assert client.get(location).status_code == 404


def test_job_slot_limit_releases_after_discard():
    from fastapi import HTTPException

    jobs = Jobs()
    first = jobs.reserve(1, "ferrobamba", "a.xlsx")
    try:
        with pytest.raises(HTTPException) as blocked:
            jobs.reserve(2, "chalcobamba", "b.xlsx")
        assert blocked.value.status_code == 429
    finally:
        jobs.discard(first)
    second = jobs.reserve(2, "chalcobamba", "b.xlsx")
    jobs.discard(second)
    assert not first.directory.exists() and not second.directory.exists()
