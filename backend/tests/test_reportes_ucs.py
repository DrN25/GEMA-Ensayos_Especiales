import json
import re
from datetime import date, datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app.database import Base
from app.models import RegistroMaestro
from app.routers.ensayos import get_assay_verification, get_verification_profile
from app.reportes import router as report_routes
from app.reportes.router import (
    FORMATS, SOURCE_FIELDS, Emission, Report, ReportBase, SaveEmission, get_report, history, preview, sample, save,
    search, search_filters,
)


@pytest.fixture
def report_db():
    engine = create_engine("sqlite://")

    @event.listens_for(engine, "connect")
    def attach_schema(connection, _):
        connection.execute("ATTACH DATABASE ':memory:' AS dbo")

    Base.metadata.create_all(engine)
    ReportBase.metadata.create_all(engine)
    try:
        with Session(engine) as db:
            yield db
    finally:
        engine.dispose()


def test_ucs_report_retains_repetitions_and_issued_data(report_db):
    db = report_db
    code = "FEGT20-001-UCS-M01"
    for row_id, resistance in [(90801, 0.0), (90802, 29.5)]:
        db.add(RegistroMaestro(idd=row_id, codigo_muestra=code, tipo_ensayo="UCS", sondaje="FEGT20-001",
                               proyecto="FRBB", este=100.1249, norte=200.555, elevacion=300,
                               laboratorio="Lab de prueba", campana="2025", mes="08", anio=2025,
                               sectores="Banco 4", observacion="<ASTM>", desde=120.504, hasta=120.509,
                               longitud_muestra=0.27325,
                               lito1="TBX", lito2="TBX", lito3="MZH", ucs_resistencia=resistance))
    db.flush()
    data = {"codigo_muestra": code}
    assert search(q="FEGT20-001", db=db) == [{
        "codigo_muestra": code, "sondaje": "FEGT20-001",
        "tipos_ensayo": ["Compresión uniaxial (UCS)"], "estado_plantilla": "disponible",
    }]
    html = preview(Emission(**data), db)["html"]
    assert "TBX / TBX / MZH" in html and "&lt;ASTM&gt;" in html
    assert "data-report-charts" not in html
    assert "Este 100.12\nNorte 200.56\nElev. 300.00" in html
    assert "Desde 120.50 hasta 120.51 m" in html
    assert "<dt>Longitud de muestra</dt><dd>0.27 m</dd>" in html
    assert "Agosto 2025" in html and "Lab de prueba" in html and "Banco 4" in html
    assert "Se asigna al guardar" in html
    assert "<td>0.0</td>" in html and "<td>29.5</td>" in html
    assert "<td>None</td>" not in html

    payload = SaveEmission(**data, solicitud_id=uuid4())
    actor = SimpleNamespace(id=10, usuario="TEST_UCS")
    issued = save(payload, db, actor)
    assert save(payload, db, actor)["id_reporte"] == issued["id_reporte"]
    report_code = f'EE-{issued["id_reporte"]:06d}'
    assert issued["codigo_reporte"] == report_code
    assert f"<dt>Código de Reporte</dt><dd>{report_code}</dd>" in issued["html"]
    assert history(q=report_code, page=1, db=db)["items"][0]["usuario_emisor"] == "TEST_UCS"
    db.get(RegistroMaestro, 90802).ucs_resistencia = 50
    db.flush()
    assert get_report(issued["id_reporte"], db)["html"] == issued["html"]

    for idd in (90801, 90802):
        db.get(RegistroMaestro, idd).sondaje = "SONDAJE-EDITADO"
    db.flush()
    historical_item = history(q=code, page=1, db=db)["items"][0]
    assert historical_item["sondaje"] == "FEGT20-001"
    assert historical_item["tipo_ensayo"] == "Compresión uniaxial"
    assert historical_item["version_plantilla"] == "ucs-v4"
    assert get_report(issued["id_reporte"], db)["sigla_ensayo"] == "UCS"
    assert "datos_emitidos" not in historical_item

    db.add(RegistroMaestro(idd=90803, codigo_muestra=code, tipo_ensayo="Determinación de constantes elásticas"))
    db.flush()
    with pytest.raises(HTTPException, match="exclusivamente") as error:
        preview(Emission(**data), db)
    assert error.value.status_code == 422


def test_automatic_report_code_and_lima_date_are_stable_on_retry(report_db, monkeypatch):
    class ReportClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 7, 2, 30, tzinfo=timezone.utc).astimezone(tz)

    monkeypatch.setattr(report_routes, "datetime", ReportClock)
    code = "TEST-A4-M01"
    report_db.add(RegistroMaestro(idd=1, codigo_muestra=code, tipo_ensayo="UCS", mes="marzo", anio=2025))
    report_db.flush()
    actor = SimpleNamespace(id=1, usuario="TEST")
    payload = SaveEmission(codigo_muestra=code, solicitud_id=uuid4())
    first = save(payload, report_db, actor)
    assert first["fecha_reporte"] == date(2026, 12, 6)
    assert "<dt>Fecha de Reporte</dt><dd>06/12/2026</dd>" in first["html"]
    assert "marzo 2025" in first["html"]
    assert save(payload, report_db, actor) == first
    second = save(payload.model_copy(update={"solicitud_id": uuid4()}), report_db, actor)
    assert second["codigo_reporte"] != first["codigo_reporte"]
    assert get_report(first["id_reporte"], report_db) == first


def test_search_includes_other_types_and_checks_all_rows_per_code(report_db):
    db = report_db
    db.add_all(
        RegistroMaestro(idd=idd, codigo_muestra=code, tipo_ensayo=kind, sondaje=hole)
        for idd, code, kind, hole in [
            (1, "DH-UCS-M01", "UCS", "DH-01"),
            (2, "DH-TI-M01", "Propiedades físicas", "DH-01"),
            (3, "DH-UCS-M02", "UCS", "DH-01"),
            (4, "DH-UCS-M02", "Determinación de constantes elásticas", "DH-02"),
            (5, "DH-X-M01", None, "DH-01"),
            (6, "DH-UCS-M01", "Compresión uniaxial", "DH-01"),
        ]
    )
    db.flush()

    matches = {row["codigo_muestra"]: row for row in search(q="DH-01", db=db)}
    assert {code: row["estado_plantilla"] for code, row in matches.items()} == {
        "DH-UCS-M01": "disponible", "DH-TI-M01": "pendiente",
        "DH-UCS-M02": "revisar", "DH-X-M01": "revisar",
    }
    assert matches["DH-UCS-M01"]["tipos_ensayo"] == ["Compresión uniaxial (UCS)"]
    assert matches["DH-TI-M01"]["tipos_ensayo"] == ["Propiedades físicas"]
    assert len(matches["DH-UCS-M02"]["tipos_ensayo"]) == 2
    assert search(q="DH-TI", db=db)[0]["codigo_muestra"] == "DH-TI-M01"



def test_direct_shear_uses_its_own_version_and_eight_fields_per_run(report_db):
    db = report_db
    code = "DH-CD-M01"
    measurements = dict(
        corte_tipo_fractura="Natural", corte_area=12.0,
        corte_esf_normal_kpa=100.0, corte_esf_corte_kpa=40.0,
        corte_esf_normal_mpa=0.1, corte_esf_corte_mpa=0.04,
        corte_cohesion_mpa=0.0, corte_angulo_friccion=None,
    )
    db.add_all([
        RegistroMaestro(idd=22, codigo_muestra=code, tipo_ensayo="Corte directo", sondaje="DH-01",
                        **{**measurements, "corte_tipo_fractura": "Artificial", "corte_angulo_friccion": 32.5}),
        RegistroMaestro(idd=21, codigo_muestra=code, tipo_ensayo=" CORTE DIRECTO ", sondaje="DH-01",
                        **measurements),
    ])
    db.flush()

    assert search(q="DH-CD", db=db) == [{
        "codigo_muestra": code, "sondaje": "DH-01",
        "tipos_ensayo": ["Corte directo"], "estado_plantilla": "disponible",
    }]

    emission = SaveEmission(codigo_muestra=code, solicitud_id=uuid4())
    html = preview(Emission(**emission.model_dump(exclude={"solicitud_id"})), db)["html"]
    results = html.split("<tbody>", 1)[1].split("</tbody>", 1)[0]
    rows = re.findall(r"<tr>(.*?)</tr>", results, flags=re.S)
    assert [re.findall(r"<td>(.*?)</td>", row) for row in rows] == [
        ["Natural", "12.0", "100.0", "40.0", "0.1", "0.04", "0.0", ""],
        ["Artificial", "12.0", "100.0", "40.0", "0.1", "0.04", "0.0", "32.5"],
    ]
    issued = save(emission, db, SimpleNamespace(id=10, usuario="TEST_CD"))
    stored = db.get(Report, issued["id_reporte"])
    assert stored.version_plantilla == "corte-directo-v4"
    assert issued["sigla_ensayo"] == "CD"
    assert html.count("data-report-charts") == 1
    assert "Envolvente de Mohr-Coulomb" in html
    assert "DATOS SIMULADOS" not in html
    assert html.count("data-report-first-page") == 3
    assert html.index("</table>") < html.index("data-report-charts") < html.index('class="firmas firmas-comunes"')
    data = json.loads(stored.datos_emitidos)

    assert [row["idd"] for row in data["corridas"]] == [21, 22]
    assert set(data["corridas"][0]) == {"idd", *measurements.keys()}
    assert get_report(issued["id_reporte"], db) == issued



@pytest.mark.parametrize("kind,code,version,abbreviation,columns", [
    ("Compresión triaxial", "DH-TX-M01", "compresion-triaxial-v4", "TX", 7),
    ("Tracción indirecta", "DH-TI-M01", "traccion-indirecta-v3", "TI", 4),
    ("Determinación de constantes elásticas", "DH-UCS-M02", "constantes-elasticas-v3", "CE", 7),
])
def test_new_report_formats(report_db, kind, code, version, abbreviation, columns):
    db = report_db
    assert len(SOURCE_FIELDS) == len(set(SOURCE_FIELDS))
    fields = FORMATS[kind.casefold()].result_fields
    assert len(fields) == columns
    values = {name: str(i) if name in {"ucs_rotura", "triaxial_rotura", "traccion_vacia_28"} else float(i) for i, name in enumerate(fields, 1)}
    db.add_all([
        RegistroMaestro(idd=idd, codigo_muestra=code, tipo_ensayo=kind, sondaje="DH-01", **values)
        for idd in (12, 11)
    ])
    db.flush()
    assert search(q=code, db=db)[0]["estado_plantilla"] == "disponible"
    assert sample(codigo_muestra=code, db=db)["tipo_ensayo"] == kind
    emission = Emission(codigo_muestra=code)
    preview_html = preview(emission, db)["html"]
    if abbreviation == "TX":
        assert preview_html.count('class="triaxial-circulo"') == 2
        assert 'class="triaxial-ajuste"' not in preview_html
        assert "Sin envolvente ajustada" in preview_html
    body = preview_html.split("<tbody>", 1)[1].split("</tbody>", 1)[0]
    rows = re.findall(r"<tr>(.*?)</tr>", body, flags=re.S)
    assert [re.findall(r"<td>(.*?)</td>", row) for row in rows] == [[str(v) for v in values.values()]] * 2
    issued = save(SaveEmission(**emission.model_dump(), solicitud_id=uuid4()), db, SimpleNamespace(id=1, usuario="TEST"))
    assert issued["html"] == preview_html.replace("Se asigna al guardar", issued["codigo_reporte"])
    assert issued["sigla_ensayo"] == abbreviation
    stored = db.get(Report, issued["id_reporte"])
    assert stored.version_plantilla == version
    assert json.loads(stored.datos_emitidos)["corridas"] == [{"idd": idd, **values} for idd in (11, 12)]
    assert get_report(stored.id_reporte, db) == issued


def test_direct_shear_chart_uses_registered_mpa_or_converts_registered_kpa(report_db):
    code = "DH-CD-M04"
    measurements = [
        {"corte_esf_normal_kpa": 250, "corte_esf_corte_kpa": 300},
        {"corte_esf_normal_mpa": 0.5, "corte_esf_corte_mpa": 0.4,
         "corte_esf_normal_kpa": 2000, "corte_esf_corte_kpa": 600},
        {"corte_esf_normal_mpa": 1.5, "corte_esf_corte_mpa": 0.8},
        {"corte_esf_corte_mpa": 0.1},
    ]
    report_db.add_all(
        RegistroMaestro(idd=idd, codigo_muestra=code, tipo_ensayo="Corte directo", desde=2.1, hasta=2.4, **values)
        for idd, values in enumerate(measurements, 1)
    )
    report_db.flush()
    emission = SaveEmission(codigo_muestra=code, solicitud_id=uuid4())
    issued = save(emission, report_db, SimpleNamespace(id=1, usuario="TEST_CD"))
    html = issued["html"]
    assert html.count('class="corte-punto"') == 3
    assert html.count('class="corte-ajuste"') == 1
    assert "τ = 0.4 σₙ + 0.2" in html and "φ = 21.80°" in html
    assert "Filas sin par: 1" in html and "Residual" not in html
    assert "<dt>Longitud de muestra</dt><dd>—</dd>" in html
    data = json.loads(report_db.get(Report, issued["id_reporte"]).datos_emitidos)
    assert [row["idd"] for row in data["corridas"]] == [1, 2, 3, 4]
    assert get_report(issued["id_reporte"], report_db)["html"] == html


def test_triaxial_plots_use_only_valid_stresses_from_the_issued_rows(report_db):
    code = "DH-TX-M04"
    pairs = [(2, 68), (5, 80), (8, 92), (12, 108), (None, 77)]
    report_db.add_all(
        RegistroMaestro(idd=idd, codigo_muestra=code, tipo_ensayo="Compresión triaxial", sondaje="DH",
                        triaxial_carga_confinamiento=sigma3, triaxial_esfuerzo_maximo=sigma1)
        for idd, (sigma3, sigma1) in enumerate(pairs, 1)
    )
    report_db.flush()
    emission = SaveEmission(codigo_muestra=code, solicitud_id=uuid4())
    issued = save(emission, report_db, SimpleNamespace(id=1, usuario="TEST_TX"))
    html = issued["html"]
    assert html.count('data-report-charts') == 1
    assert "Círculos de Mohr y envolvente Mohr-Coulomb" in html
    assert "Envolvente en el plano σ1–σ3" in html
    assert html.count('class="triaxial-circulo"') == html.count('class="triaxial-punto"') == 4
    assert html.count('class="triaxial-ajuste"') == 2
    assert "c = 15 MPa" in html and "φ = 36.87°" in html and "σ₁ = 4 σ₃ + 60" in html
    assert "Filas omitidas en los gráficos por esfuerzos incompletos o inválidos: 1." in html
    assert html.index("</table>") < html.index("data-report-charts") < html.index('class="firmas firmas-comunes"')
    data = json.loads(report_db.get(Report, issued["id_reporte"]).datos_emitidos)
    assert len(data["corridas"]) == 5

    assert get_report(issued["id_reporte"], report_db)["html"] == html


@pytest.mark.parametrize("marker,last_stage", [("TX", "C"), ("TRX", "B")])
def test_reports_share_triaxial_identity_with_borehole_verification(report_db, marker, last_stage):
    db = report_db
    hole = "SONDAJE-PRUEBA26-005"
    code = f"{hole}-{marker}-M07"
    db.add_all(
        RegistroMaestro(
            idd=index, codigo_muestra=code + stage, tipo_ensayo=kind, sondaje=hole, proyecto="CHARCAS",
            desde=desde, hasta=hasta, longitud_muestra=longitud,
            triaxial_carga_confinamiento=index, triaxial_esfuerzo_maximo=60 + index * 4,
        )
        for index, (stage, kind, desde, hasta, longitud) in enumerate([
            ("A", "Compresión triaxial", 99.61, 99.87, 0.23),
            ("B", "TX", 99.80, 100.08, 0.31),
            (last_stage, "Compresión triaxial", 100.03, 100.20, None),
        ], 1)
    )
    db.flush()
    assert search(q=code + "B", db=db) == [{
        "codigo_muestra": code, "sondaje": hole, "tipos_ensayo": ["Compresión triaxial"],
        "estado_plantilla": "disponible",
    }]
    original = sample(codigo_muestra=code + "A", db=db)
    assert original["corridas"] == 3
    assert original["muestra"]["codigo"] == code
    assert original["muestra"]["profundidad"] == "Desde 99.61 hasta 100.20 m"
    assert original["muestra"]["longitud_muestra"] == "0.23–0.31 m"

    # The same base code in a different borehole or assay type is outside the selection.
    db.add_all([
        RegistroMaestro(idd=4, codigo_muestra=code + "C", tipo_ensayo="Compresión triaxial", sondaje="DH-02",
                        desde=47.51, hasta=47.77),
        RegistroMaestro(idd=5, codigo_muestra=code, tipo_ensayo="UCS", sondaje=hole, desde=47.51, hasta=47.77),
    ])
    db.flush()
    profile = get_verification_profile(sondaje=hole, db=db)
    marker = next(item for item in profile.intervalos if item.tipo_clave == "TX")
    assert marker.codigo == code
    verified = get_assay_verification(
        sondaje=hole, tipo=None, codigo_ensayo=marker.codigo, tipo_seleccion=marker.tipo_clave, pagina=1, db=db,
    )
    selection = {"codigo_muestra": marker.codigo, "sondaje": hole, "tipo_clave": marker.tipo_clave}
    assert sample(**selection, db=db)["corridas"] == 3
    assert sample(**{**selection, "tipo_clave": "UCS"}, db=db)["corridas"] == 1
    assert search(q=code, db=db)[0]["estado_plantilla"] == "revisar"

    emission = SaveEmission(**selection, solicitud_id=uuid4())
    actor = SimpleNamespace(id=1, usuario="TEST_TX")
    preview_html = preview(emission, db)["html"]
    issued = save(emission, db, actor)
    data = json.loads(db.get(Report, issued["id_reporte"]).datos_emitidos)
    assert [row["idd"] for row in data["corridas"]] == [row["idd"] for row in verified["filas"]] == [1, 2, 3]
    assert issued["codigo_muestra"] == code
    assert data["contexto"]["muestra"] == original["muestra"]
    assert "Desde 99.61 hasta 100.20 m" in issued["html"]
    assert issued["html"] == preview_html.replace("Se asigna al guardar", issued["codigo_reporte"])
    assert save(emission, db, actor) == get_report(issued["id_reporte"], db) == issued
    with pytest.raises(HTTPException) as conflict:
        save(emission.model_copy(update={"tipo_clave": "UCS"}), db, actor)
    assert conflict.value.status_code == 409


@pytest.mark.parametrize("code,kind", [
    ("DH-01-TX-M03", "Compresión triaxial"),
    ("DH-01-CD-M03A", "Corte directo"),
])
def test_reports_keep_depth_conflict_for_codes_without_triaxial_stages(report_db, code, kind):
    report_db.add_all(
        RegistroMaestro(idd=index, codigo_muestra=code, tipo_ensayo=kind, sondaje="DH-01",
                        desde=desde, hasta=50.0)
        for index, desde in enumerate((47.0, 48.0), 1)
    )
    report_db.flush()
    with pytest.raises(HTTPException) as conflict:
        sample(codigo_muestra=code, db=report_db)
    assert conflict.value.status_code == 422
    assert "distintos valores para Desde" in conflict.value.detail


def test_report_filters_use_master_values_and_preserve_mixed_type_diagnostics(report_db):
    db = report_db
    db.add_all([
        RegistroMaestro(idd=23, codigo_muestra="DH-UCS-M01", tipo_ensayo="Compresión uniaxial",
                        sondaje="DH-01", proyecto="FRBB", laboratorio="UNI", campana="2025"),
        RegistroMaestro(idd=24, codigo_muestra="DH-UCS-M02", tipo_ensayo="Determinación de constantes elásticas",
                        sondaje="DH-01", proyecto="FRBB", laboratorio="UNI", campana="2025"),
        RegistroMaestro(idd=25, codigo_muestra="DH-UCS-M02", tipo_ensayo="UCS",
                        sondaje="DH-02", proyecto="CHABB", laboratorio="Geomec", campana="2024"),
    ])
    db.flush()
    options = search_filters(db)
    assert {"valor": "ucs", "etiqueta": "Compresión uniaxial (UCS)"} in options["tipo_ensayo"]
    assert {"valor": "FRBB", "etiqueta": "Ferro (FRBB)"} in options["proyecto"]
    assert [item["valor"] for item in options["campana"]] == ["2025", "2024"]
    assert [item["codigo_muestra"] for item in search(tipo_ensayo="ucs", campana="2025", db=db)] == ["DH-UCS-M01"]
    result = search(q="DH-01", tipo_ensayo="determinación de constantes elásticas", proyecto="FRBB", laboratorio="UNI", campana="2025", db=db)
    assert [item["codigo_muestra"] for item in result] == ["DH-UCS-M02"]
    assert result[0]["estado_plantilla"] == "revisar"
    assert search(q="DH-01", laboratorio="Geomec", db=db) == []


@pytest.mark.parametrize('kind', ['UCS', 'Corte directo', 'Compresión triaxial', 'Tracción indirecta', 'Determinación de constantes elásticas'])
def test_current_templates_share_registration_sample_and_fixed_signatures(report_db, kind):
    code = 'DH-ENSAYO-M01'
    report_db.add(RegistroMaestro(idd=1, codigo_muestra=code, tipo_ensayo=kind, sondaje='DH'))
    report_db.flush()
    html = preview(Emission(codigo_muestra=code), report_db)['html']

    assert 'Datos de Registro' in html and 'Datos de la Muestra' in html
    assert 'data-report-first-page' in html and 'font-size: 10.125pt;' in html
    assert 'nombre-proyecto' not in html and '<dt>Muestreo</dt>' not in html
    assert html.count('class="firmas firmas-comunes"') == 1
    assert html.count('class="firma-trazo"') == 2
    assert 'class="firma-nombre"' not in html
    assert html.count('Ejecutor del Ensayo') == 1
    assert html.count('Supervisor de Laboratorio') == 1
    assert html.index('class="firmas firmas-comunes"') > html.index('</table>')
