from app.models import RegistroMaestro


def test_verification_filters_exact_borehole_and_preserves_original_rows(client, db_session):
    hole = "TEST-01"
    rows = [
        (1, hole, "TEST-01-TX-M07A", "Compresión triaxial", 2.0),
        (2, hole, "TEST-01-TX-M07B", "TX", 1.0),
        (3, hole, "TEST-01-TX-M07B", "TX", 1.0),
        (4, hole, "TEST-01-TRX-M08A", "TX", 3.0),
        (5, hole, "TEST-01-TRX-M08B", "TX", 3.0),
        (6, hole, "TEST-01-UCS-M01", "UCS", 4.0),
        (7, hole, "TEST-01-UCS-M01", "Determinación de constantes elásticas", 4.0),
        (8, hole, "TEST-01-PF-M01", "Propiedades Físicas", 5.0),
        (9, hole, "TEST-01-PF-M01", "propiedades físicas", 5.0),
        (10, hole, " ", None, None),
        (11, hole + "0", "TEST-010-CD-M01", "Corte directo", 1.0),
    ]
    db_session.add_all([
        RegistroMaestro(idd=idd, sondaje=borehole, codigo_muestra=code, tipo_ensayo=kind,
                       desde=depth, proyecto="Ferro", este=0, lito1="LMT", observacion="Registro de prueba")
        for idd, borehole, code, kind, depth in rows
    ])
    db_session.flush()

    suggestions = client.get("/api/ensayos/verificar/sondajes", params={"q": "st-01"})
    assert suggestions.status_code == 200
    assert suggestions.json() == [hole, hole + "0"]

    def verify(kind=None, **filters):
        params = {"sondaje": " test-01 ", **filters}
        if kind is not None:
            params["tipo"] = kind
        response = client.get("/api/ensayos/verificar", params=params)
        assert response.status_code == 200
        return response.json()

    all_rows = verify()
    assert all_rows["proyecto"] == "Ferro"
    assert (all_rows["total_ensayos"], all_rows["total_filas"]) == (4, 10)
    assert set(all_rows["tipos"]) == {"CE", "PF", "TX", "UCS", None}

    tx_rows = verify("TX")
    assert (tx_rows["total_ensayos"], tx_rows["total_filas"]) == (2, 5)
    assert tx_rows["tipos"] == all_rows["tipos"]
    assert [row["idd"] for row in tx_rows["filas"]] == [2, 3, 1, 4, 5]
    assert [row["codigo_muestra"] for row in tx_rows["filas"][:3]] == [
        "TEST-01-TX-M07B", "TEST-01-TX-M07B", "TEST-01-TX-M07A",
    ]
    first = tx_rows["filas"][0]
    assert first["este"] == 0
    assert first["lito1"] == "LMT"
    assert first["observacion"] == "Registro de prueba"
    assert [row["idd"] for row in verify("CE")["filas"]] == [7]
    assert [row["idd"] for row in verify("UCS")["filas"]] == [6]
    assert verify("PF")["total_ensayos"] == 1
    assert verify("PF")["total_filas"] == 2
    assert verify("")["total_ensayos"] == 0
    assert [row["idd"] for row in verify("")["filas"]] == [10]

    selected_tx = verify(codigo_ensayo="TEST-01-TX-M07", tipo_seleccion="TX")
    assert [row["idd"] for row in selected_tx["filas"]] == [2, 3, 1]
    assert (selected_tx["total_ensayos"], selected_tx["total_filas"]) == (4, 10)
    assert selected_tx["tipos"] == all_rows["tipos"]
    for kind, idd in (("CE", 7), ("UCS", 6)):
        selected = verify(codigo_ensayo="TEST-01-UCS-M01", tipo_seleccion=kind)
        assert [row["idd"] for row in selected["filas"]] == [idd]


def test_verification_borehole_search_lists_every_matching_code(client, db_session):
    codes = [f"TEST-{index:02}" for index in range(1, 33)]
    db_session.add_all([
        RegistroMaestro(idd=index, sondaje=code) for index, code in enumerate(codes, 1)
    ])
    db_session.add(RegistroMaestro(idd=33, sondaje="OTHER-01"))
    db_session.add(RegistroMaestro(idd=34, sondaje=" test-32 "))
    db_session.flush()

    route = "/api/ensayos/verificar/sondajes"
    response = client.get(route)
    assert response.status_code == 200
    assert response.json() == ["OTHER-01", *codes]
    assert client.get(route, params={"q": "test"}).json() == codes


def test_verification_counts_all_filtered_rows_before_paginating(client, db_session):
    db_session.add_all([
        RegistroMaestro(idd=idd, sondaje="H-01", codigo_muestra="H-01-UCS-M01",
                       tipo_ensayo="UCS", desde=float(idd))
        for idd in range(1, 29)
    ])
    db_session.flush()

    response = client.get("/api/ensayos/verificar", params={"sondaje": "H-01", "pagina": 2})
    assert response.status_code == 200
    data = response.json()
    assert (data["total_ensayos"], data["total_filas"]) == (1, 28)
    assert (data["pagina"], data["paginas"]) == (2, 2)
    assert [row["idd"] for row in data["filas"]] == [26, 27, 28]

    db_session.add(RegistroMaestro(
        idd=99, sondaje="H-01", codigo_muestra="H-01-UCS-M02", tipo_ensayo="UCS", desde=20.5,
    ))
    db_session.flush()
    filtered = client.get("/api/ensayos/verificar", params={
        "sondaje": "H-01", "codigo_ensayo": "H-01-UCS-M01", "tipo_seleccion": "UCS", "pagina": 2,
    })
    assert filtered.status_code == 200
    details = filtered.json()
    assert (details["total_ensayos"], details["total_filas"]) == (2, 29)
    assert (details["pagina"], details["paginas"]) == (2, 2)
    assert [row["idd"] for row in details["filas"]] == [26, 27, 28]


def test_profile_consolidates_repeated_intervals_and_keeps_gaps(client, db_session):
    hole = "TEST-01"
    samples = [
        *[("TEST-01-CD-M02", "Corte directo", 47.51, 47.77)] * 4,
        ("TEST-01-TX-M07A", "Compresión triaxial", 61.0, 61.3),
        ("TEST-01-TX-M07B", "TX", 61.0, 61.3),
        ("TEST-01-TX-M07B", "TX", 61.0, 61.3),
        ("TEST-01-TRX-M09A", "TX", 64.0, 64.5),
        ("TEST-01-TRX-M09B", "TX", 64.25, 65.0),
        ("TEST-01-TRX-M09C", "TX", 70.0, 70.3),
        ("TEST-01-UCS-M01", "UCS", 77.0, 77.4),
        ("TEST-01-UCS-M01", "Constantes elásticas", 77.0, 77.4),
        ("TEST-01-CD-M03", "CD", 110.0, None),
        ("TEST-01-CD-M04", "CD", 128.0, 127.0),
        ("TEST-01-CD-M05", "CD", -1.0, 135.0),
        ("TEST-01-CD-M06", "CD", 140.0, 140.0),
    ]
    db_session.add_all([
        RegistroMaestro(
            idd=index, sondaje=hole, codigo_muestra=code, tipo_ensayo=kind,
            desde=top, hasta=bottom, lito1=" MZH ", lito2="GSK", lito3="MZQ",
        )
        for index, (code, kind, top, bottom) in enumerate(samples, 1)
    ])
    db_session.add(RegistroMaestro(
        idd=100, sondaje=hole + "0", codigo_muestra="OTHER-CD-M01", tipo_ensayo="CD", desde=199, hasta=200,
    ))
    db_session.flush()

    response = client.get("/api/ensayos/verificar/perfil", params={"sondaje": " test-01 "})
    assert response.status_code == 200
    data = response.json()
    assert data["profundidad_total"] == 77.4
    assert data["intervalos"] == [
        {"codigo": code, "tipo_clave": kind, "desde": top, "hasta": bottom, "litologias": ["MZH / GSK / MZQ"]}
        for code, kind, top, bottom in [
            ("TEST-01-CD-M02", "CD", 47.51, 47.77),
            ("TEST-01-TX-M07", "TX", 61.0, 61.3),
            ("TEST-01-TRX-M09", "TX", 64.0, 65.0),
            ("TEST-01-TRX-M09", "TX", 70.0, 70.3),
            ("TEST-01-UCS-M01", "CE", 77.0, 77.4),
            ("TEST-01-UCS-M01", "UCS", 77.0, 77.4),
        ]
    ]
    rows = client.get("/api/ensayos/verificar", params={"sondaje": hole, "tipo": "CD"}).json()["filas"]
    assert len([row for row in rows if row["codigo_muestra"] == "TEST-01-CD-M02"]) == 4


def test_profile_uses_the_full_borehole_with_no_table_pagination(client, db_session):
    db_session.add_all([
        RegistroMaestro(idd=idd, sondaje="H-01", codigo_muestra=f"H-01-UCS-M{idd:02}",
                       tipo_ensayo="UCS", desde=float(idd), hasta=float(idd) + 0.5)
        for idd in range(1, 29)
    ])
    db_session.flush()

    response = client.get("/api/ensayos/verificar/perfil", params={"sondaje": "H-01"})
    assert response.status_code == 200
    profile = response.json()
    assert len(profile["intervalos"]) == 28
    assert profile["profundidad_total"] == 28.5

    missing = client.get("/api/ensayos/verificar/perfil", params={"sondaje": "H-02"})
    assert missing.json() == {"profundidad_total": None, "intervalos": []}
