from sqlalchemy import event

from app.models import RegistroMaestro
from app.routers.ensayos import get_ensayos_summary


def test_summary_separates_elastic_constants_from_ucs_by_recorded_type(db_session):
    db_session.add_all([
        RegistroMaestro(idd=701, codigo_muestra="S-UCS-M01", tipo_ensayo="UCS", campana="2025", laboratorio="UNI"),
        RegistroMaestro(idd=702, codigo_muestra="S-UCS-M01", tipo_ensayo="Compresión uniaxial", campana="2025", laboratorio="UNI"),
        RegistroMaestro(idd=703, codigo_muestra="S-UCS-M02", tipo_ensayo="Determinación de constantes elásticas", campana="2025", laboratorio="UNI"),
        RegistroMaestro(idd=704, codigo_muestra="S-UCS-M02", tipo_ensayo="Constantes elásticas", campana="2025", laboratorio="UNI"),
        RegistroMaestro(idd=705, codigo_muestra="S-TX-M01", tipo_ensayo="Compresión triaxial", campana="2025", laboratorio="UNI"),
    ])
    db_session.flush()

    data = get_ensayos_summary(db_session)
    assert data["total_ensayos"] == 3
    assert data["por_tipo"] == [
        {"etiqueta": "CE", "ensayos": 1},
        {"etiqueta": "TX", "ensayos": 1},
        {"etiqueta": "UCS", "ensayos": 1},
    ]
    for dimension, label in [("por_campana", "2025"), ("por_laboratorio", "UNI")]:
        [group] = data[dimension]
        assert group["etiqueta"] == label
        assert group["ensayos"] == 3
        assert {item["etiqueta"]: item["ensayos"] for item in group["series"]} == {"CE": 1, "UCS": 1, "TX": 1}

def test_summary_counts_triaxial_stages_as_one_sample_across_all_aggregations(db_session):
    stages = ("M06A", "M06B", "M06B", "M07A", "M07A", "M07B", "M08A", "M08A", "M08B")
    db_session.add_all([
        RegistroMaestro(
            idd=800 + index, codigo_muestra=f"FEGT20-011-TX-{stage}",
            tipo_ensayo="Compresión triaxial", campana="2020", laboratorio="UNI",
        )
        for index, stage in enumerate(stages)
    ])
    db_session.flush()

    connection = db_session.connection()
    type_groupings = []

    def capture_grouping(_connection, _cursor, statement, _parameters, _context, _many):
        sql = statement.upper()
        if "COUNT(DISTINCT " in sql and "GROUP BY " in sql:
            type_groupings.append(sql.rsplit("GROUP BY ", 1)[1])

    event.listen(connection, "before_cursor_execute", capture_grouping)
    try:
        data = get_ensayos_summary(db_session)
    finally:
        event.remove(connection, "before_cursor_execute", capture_grouping)

    # pyodbc binds repeated CASE expressions to separate parameters.
    assert len(type_groupings) == 1
    assert type_groupings[0].strip().endswith(".TIPO")
    assert "CASE" not in type_groupings[0]
    assert data["total_ensayos"] == 3
    assert data["por_tipo"] == [{"etiqueta": "TX", "ensayos": 3}]
    for dimension, label in [("por_campana", "2020"), ("por_laboratorio", "UNI")]:
        assert data[dimension] == [{
            "etiqueta": label, "ensayos": 3, "series": [{"etiqueta": "TX", "ensayos": 3}],
        }]
    assert data["recent"][0]["codigo_muestra"] == "FEGT20-011-TX-M08B"


def test_summary_only_strips_a_stage_letter_after_a_triaxial_sample_number(db_session):
    samples = [
        ("S-TX-M01", "TX"), ("S-TX-M01a", "TX"),
        ("S-TX-M01AA", "TX"), ("S-TX-MX01A", "TX"), ("S-TX-MX01B", "TX"),
        ("S-TRX-M02A", "Compresión triaxial"), ("S-TRX-M02B", "Compresión triaxial"),
        ("S-UCS-M01A", "UCS"), ("S-UCS-M01B", "UCS"),
        ("Q-TX-M01A", "UCS"), ("Q-TX-M01B", "UCS"),
        ("FEGT21-007-TX-M3A", "TX"), ("FEGT21-007-TX-M3B", "TX"),
        ("FEGT21-007-TX-M3A1", "TX"), ("FEGT21-007-TX-M3B1", "TX"),
    ]
    db_session.add_all([
        RegistroMaestro(idd=900 + index, codigo_muestra=code, tipo_ensayo=kind, campana="2025", laboratorio="UNI")
        for index, (code, kind) in enumerate(samples)
    ])
    db_session.flush()

    data = get_ensayos_summary(db_session)
    assert data["total_ensayos"] == 12
    assert data["por_tipo"] == [{"etiqueta": "TX", "ensayos": 8}, {"etiqueta": "UCS", "ensayos": 4}]
    for dimension in ("por_campana", "por_laboratorio"):
        [group] = data[dimension]
        assert group["ensayos"] == 12
        assert {entry["etiqueta"]: entry["ensayos"] for entry in group["series"]} == {"TX": 8, "UCS": 4}


def test_summary_filters_all_counts_by_project_but_keeps_recent_rows_global(db_session):
    samples = [
        ("S-TX-M01A", "Compresión triaxial", " ferro ", "2021", "UNI"),
        ("S-TX-M01B", "TX", "FERRO", "2021", "UNI"),
        ("F-UCS-M02", "UCS", "FRBB", "2021", "UNI"),
        ("S-TX-M01C", "TX", "CHALCO", "2022", "Geomec"),
        ("C-UCS-M02", "Constantes elásticas", "CHABB", "2022", "Geomec"),
        ("R-TI-M01", "Tracción indirecta", "CHARCAS", "2023", "Ingeotest"),
        ("X-CD-M01", "Corte directo", None, "2024", "Otro"),
    ]
    db_session.add_all([
        RegistroMaestro(idd=1000 + index, codigo_muestra=code, tipo_ensayo=kind,
                       proyecto=project, campana=campaign, laboratorio=lab)
        for index, (code, kind, project, campaign, lab) in enumerate(samples)
    ])
    db_session.flush()

    totals = get_ensayos_summary(db_session)
    assert totals["total_ensayos"] == 5
    assert {item["etiqueta"] for item in totals["por_laboratorio"]} == {"UNI", "Geomec", "Ingeotest", "Otro"}

    for project, expected, campaign, lab in (
        ("ferro", {"TX": 1, "UCS": 1}, "2021", "UNI"),
        ("chalco", {"CE": 1, "TX": 1}, "2022", "Geomec"),
        ("charcas", {"TI": 1}, "2023", "Ingeotest"),
    ):
        filtered = get_ensayos_summary(db_session, proyecto=project)
        assert filtered["total_ensayos"] == sum(expected.values())
        assert {row["etiqueta"]: row["ensayos"] for row in filtered["por_tipo"]} == expected
        for dimension, label in (("por_campana", campaign), ("por_laboratorio", lab)):
            [group] = filtered[dimension]
            assert group["etiqueta"] == label
            assert group["ensayos"] == filtered["total_ensayos"]
            assert {row["etiqueta"]: row["ensayos"] for row in group["series"]} == expected
        assert filtered["recent"] == totals["recent"]


def test_summary_returns_zero_for_a_project_without_rows(db_session):
    db_session.add(RegistroMaestro(idd=1100, codigo_muestra="F-UCS-M01", tipo_ensayo="UCS", proyecto="ferro"))
    db_session.flush()

    summary = get_ensayos_summary(db_session, proyecto="charcas")
    assert summary["total_ensayos"] == 0
    assert summary["por_tipo"] == summary["por_campana"] == summary["por_laboratorio"] == []


def test_summary_filters_by_drilling_campaign_and_project_before_counting(db_session):
    db_session.add_all([
        RegistroMaestro(idd=1151, codigo_muestra="S-TX-M04A", tipo_ensayo="TX", proyecto="FERRO",
                        campana=" 2024 ", anio=2026, laboratorio="UNI"),
        RegistroMaestro(idd=1152, codigo_muestra="S-TX-M04B", tipo_ensayo="TX", proyecto="FERRO",
                        campana="2024", anio=2025, laboratorio="UNI"),
        RegistroMaestro(idd=1153, codigo_muestra="F-UCS-M05", tipo_ensayo="UCS", proyecto="FERRO",
                        campana="2025", anio=2024, laboratorio="Geomec"),
        RegistroMaestro(idd=1154, codigo_muestra="C-UCS-M06", tipo_ensayo="UCS", proyecto="CHALCO",
                        campana="2024", anio=2024, laboratorio="Geomec"),
    ])
    db_session.flush()
    summary = get_ensayos_summary(db_session, proyecto="ferro", campana="2024")
    assert summary["total_ensayos"] == 1
    assert summary["por_tipo"] == [{"etiqueta": "TX", "ensayos": 1}]
    assert [row["etiqueta"] for row in summary["por_campana"]] == ["2024"]
    assert [row["etiqueta"] for row in summary["por_laboratorio"]] == ["UNI"]
    assert set(summary["campanas"]) == {"2024", "2025"}


def test_summary_groups_physical_properties_under_pf_in_cards_and_charts(db_session):
    samples = [
        ("S-PF-M01", "Propiedades Físicas", "ferro"),
        ("S-PF-M01", "Propiedades físicas", "ferro"),
        ("S-PF-M02", "Propiedades Físicas", "ferro"),
        ("S-PF-M03", "PF", "chalco"),
    ]
    db_session.add_all([
        RegistroMaestro(idd=1200 + index, codigo_muestra=code, tipo_ensayo=kind,
                       proyecto=project, campana="2025", laboratorio="UNI")
        for index, (code, kind, project) in enumerate(samples)
    ])
    db_session.flush()

    for project, total in ((None, 3), ("ferro", 2), ("chalco", 1)):
        data = get_ensayos_summary(db_session, proyecto=project)
        assert data["total_ensayos"] == total
        assert data["por_tipo"] == [{"etiqueta": "PF", "ensayos": total}]
        for dimension, label in (("por_campana", "2025"), ("por_laboratorio", "UNI")):
            assert data[dimension] == [{
                "etiqueta": label, "ensayos": total, "series": [{"etiqueta": "PF", "ensayos": total}],
            }]
