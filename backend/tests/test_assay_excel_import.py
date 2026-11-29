import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.models import RegistroMaestro
from app.routers.ensayos import batch_upsert_ensayos


def imported(idd, **values):
    return {"idd": idd, "_source": "excel", "_excelRowNumber": 3,
            "sondaje": "DH-01", "codigo_muestra": "DH-01-CD-M01", **values}


@pytest.fixture
def db():
    engine = create_engine("sqlite:///:memory:")
    RegistroMaestro.__table__.create(engine)
    with Session(engine) as session:
        yield session
    engine.dispose()


def test_import_preserves_range_violations_and_supplied_derived_values(db):
    payload = imported(1, codigo_muestra=None, elevacion=-8.98765, elasticas_poisson="0,6051",
                       desde=1.25, hasta=2.25, longitud_muestra=0.985432, corte_esf_normal_kpa=500,
                       corte_esf_normal_mpa=0.49327,
                       ucs_resistencia_calculada=44.12566)
    assert batch_upsert_ensayos([payload], db)["upserted_count"] == 1
    row = db.get(RegistroMaestro, 1)
    assert row.codigo_muestra is None
    assert row.elevacion == -8.98765
    assert row.elasticas_poisson == 0.6051
    assert row.longitud_muestra == 0.985432
    assert row.corte_esf_normal_mpa == 0.49327
    assert row.ucs_resistencia_calculada == 44.12566
    assert row.traccion_vacia_28 is None


def test_import_calculates_missing_ucs_but_keeps_other_missing_measurements(db):
    row = imported(1, ucs_diametro=5, ucs_carga_rotura=100, desde=0, hasta=1,
                   corte_esf_normal_kpa=500, corte_esf_normal_mpa=None)
    batch_upsert_ensayos([row], db)
    saved = db.get(RegistroMaestro, 1)
    assert saved.ucs_resistencia_calculada == 50.93
    assert saved.longitud_muestra is None
    assert saved.corte_esf_normal_mpa is None
    assert saved.traccion_vacia_28 is None
    assert saved.dia is None


def test_import_rolls_back_invalid_rows_and_protects_existing_collisions(db):
    batch_upsert_ensayos([imported(2, longitud_muestra=1.2345, observacion="Conservar")], db)
    with pytest.raises(HTTPException) as collision:
        batch_upsert_ensayos([imported(1), imported(2, codigo_muestra="DISTINTO")], db)
    assert collision.value.status_code == 409
    assert db.scalars(select(RegistroMaestro.idd)).all() == [2]

    with pytest.raises(HTTPException) as invalid:
        batch_upsert_ensayos([imported(1), imported(3, dia="1.5")], db)
    assert invalid.value.status_code == 422
    assert "Fila 3, campo dia" in invalid.value.detail
    assert db.scalars(select(RegistroMaestro.idd)).all() == [2]

    # Retrying an import with the same identity preserves omitted columns.
    batch_upsert_ensayos([imported(2, longitud_muestra=0.986)] * 2, db)
    assert db.get(RegistroMaestro, 2).longitud_muestra == 0.986
    assert db.get(RegistroMaestro, 2).observacion == "Conservar"


def test_regular_grid_batches_keep_existing_behavior(db):
    batch_upsert_ensayos([{"idd": 1, "desde": 2, "hasta": 3, "elasticas_poisson": 0.6}], db)
    row = db.get(RegistroMaestro, 1)
    assert row.longitud_muestra == 1
    assert row.elasticas_poisson == 0.45
