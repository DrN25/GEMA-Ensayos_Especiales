from sqlalchemy import text
from decimal import Decimal


EDGE_TOLERANCE = Decimal('0.05')


def resolve_borehole(db, sondaje_id=None, sondaje_codigo=None):
    """Resolve existing metadata without creating a Sondajes record."""
    from fastapi import HTTPException
    if sondaje_id is not None:
        row = db.execute(text('SELECT SondajeID AS id, CodigoSondaje AS code FROM dbo.Sondajes WHERE SondajeID = :id'), {'id': sondaje_id}).mappings().first()
        if row is None:
            raise HTTPException(404, 'El sondaje seleccionado no existe.')
        if sondaje_codigo and row['code'].strip().casefold() != sondaje_codigo.strip().casefold():
            raise HTTPException(422, 'El código y el identificador del sondaje no coinciden.')
        return row['id'], row['code']
    code = (sondaje_codigo or '').strip()
    if not code:
        raise HTTPException(422, 'Selecciona o escribe un sondaje.')
    row = db.execute(text('SELECT SondajeID AS id, CodigoSondaje AS code FROM dbo.Sondajes WHERE CodigoSondaje = :code'), {'code': code}).mappings().first()
    return (row['id'], row['code']) if row else (None, code)


def _affects_core(row, desde, hasta):
    start, end = Decimal(str(desde)), Decimal(str(hasta))
    overlap_start = max(start, Decimal(str(row['desde'])))
    overlap_end = min(end, Decimal(str(row['hasta'])))
    # Only fractures wholly confined to an edge strip are tolerated. For
    # samples <= 10 cm the strips overlap, so all overlapping fractures fit.
    return (overlap_start < overlap_end and end-start > EDGE_TOLERANCE*2
            and overlap_start < end-EDGE_TOLERANCE and overlap_end > start+EDGE_TOLERANCE)


_STRUCTURES = text("""
    SELECT e.IntervaloDe AS desde, e.IntervaloA AS hasta,
           t.CodigoEstructura AS tipo,
           l1.CodigoLitologia AS lito1, l2.CodigoLitologia AS lito2,
           l3.CodigoLitologia AS lito3
    FROM dbo.LogueoEstructural AS e
    LEFT JOIN dbo.TiposEstructura AS t ON t.TipoEstructuraID = e.TipoEstructuraID
    LEFT JOIN dbo.Litologias AS l1 ON l1.LitologiaID = e.Litologia1ID
    LEFT JOIN dbo.Litologias AS l2 ON l2.LitologiaID = e.Litologia2ID
    LEFT JOIN dbo.Litologias AS l3 ON l3.LitologiaID = e.Litologia3ID
    WHERE e.SondajeID = :sondaje_id
      AND e.IntervaloDe < :hasta AND e.IntervaloA > :desde
    ORDER BY e.IntervaloDe, e.IntervaloA, e.LogueoEstructuralID
""")

_GENERAL_LOG = text("""
    SELECT g.IntervaloDe AS desde, g.IntervaloA AS hasta,
           l1.CodigoLitologia AS lito1, l2.CodigoLitologia AS lito2,
           l3.CodigoLitologia AS lito3
    FROM dbo.LogueoGeotecnicoGeneral AS g
    LEFT JOIN dbo.Litologias AS l1 ON l1.LitologiaID = g.Litologia1ID
    LEFT JOIN dbo.Litologias AS l2 ON l2.LitologiaID = g.Litologia2ID
    LEFT JOIN dbo.Litologias AS l3 ON l3.LitologiaID = g.Litologia3ID
    WHERE g.SondajeID = :sondaje_id
      AND g.IntervaloDe < :hasta AND g.IntervaloA > :desde
    ORDER BY g.IntervaloDe, g.IntervaloA, g.LogueoGeneralID
""")


def _normalize_lito_code(value):
    if value is None:
        return None
    normalized = str(value).strip().upper()
    return normalized or None


def _lithology_details_for_interval(rows, desde, hasta):
    start = Decimal(str(desde))
    end = Decimal(str(hasta))
    grouped = {}
    order = []

    for row in rows:
        l1 = _normalize_lito_code(row.get("lito1"))
        l2 = _normalize_lito_code(row.get("lito2"))
        l3 = _normalize_lito_code(row.get("lito3"))
        if not (l1 or l2 or l3):
            continue

        row_start = Decimal(str(row["desde"]))
        row_end = Decimal(str(row["hasta"]))
        overlap = min(end, row_end) - max(start, row_start)
        if overlap <= 0:
            continue

        key = (l1, l2, l3)
        if key not in grouped:
            grouped[key] = {
                "desde": row_start,
                "hasta": row_end,
                "traslape_m": overlap,
                "lito1": l1,
                "lito2": l2,
                "lito3": l3,
            }
            order.append(key)
        else:
            item = grouped[key]
            item["desde"] = min(item["desde"], row_start)
            item["hasta"] = max(item["hasta"], row_end)
            item["traslape_m"] += overlap

    if not grouped:
        return None, None, None, None, []

    ranked = sorted(
        (grouped[k] for k in order),
        key=lambda item: (-item["traslape_m"], item["desde"], item["hasta"]),
    )
    candidates = [
        {
            "desde": float(item["desde"]),
            "hasta": float(item["hasta"]),
            "traslape_m": float(round(item["traslape_m"], 3)),
            "lito1": item["lito1"],
            "lito2": item["lito2"],
            "lito3": item["lito3"],
            "codigo": " / ".join(c for c in (item["lito1"], item["lito2"], item["lito3"]) if c),
        }
        for item in ranked
    ]
    top = candidates[0]
    return top["codigo"], top["lito1"], top["lito2"], top["lito3"], candidates


def _lithology_for_interval(rows, desde, hasta):
    codigo, *_ = _lithology_details_for_interval(rows, desde, hasta)
    return codigo


def validate_sample_interval(db, sondaje_id, desde, hasta, ensayo=None):
    params = {"sondaje_id": sondaje_id, "desde": desde, "hasta": hasta}
    general_log = db.execute(_GENERAL_LOG, params).mappings().all() if sondaje_id is not None else []
    lithology, lito1, lito2, lito3, candidates = _lithology_details_for_interval(general_log, desde, hasta)
    source = "geotecnico_general" if lithology else None

    structures = db.execute(_STRUCTURES, params).mappings().all() if sondaje_id is not None else []
    if lithology is None and structures:
        lithology, lito1, lito2, lito3, candidates = _lithology_details_for_interval(structures, desde, hasta)
        source = "estructural" if lithology else None

    codes = [(row["tipo"] or "").strip().upper() for row in structures]
    fractures = sum(bool(code) and code != "SE" and _affects_core(row, desde, hasta)
                    for row, code in zip(structures, codes))
    total_fractures = sum(bool(code) and code != 'SE' for code in codes)
    unknown = codes.count("")
    reason = None
    valida = None
    if ensayo is not None:
        if ensayo != "CD":
            if fractures:
                reason = "fracturas"
            elif unknown:
                reason = "tipo_desconocido"
            elif not structures:
                reason = "sin_registros"
        valida = reason is None

    return {
        "valida": valida,
        "motivo": reason,
        "fracturas": fractures,
        "fracturas_totales": total_fractures,
        "fracturas_toleradas": total_fractures - fractures,
        "tolerancia_extremos_m": float(EDGE_TOLERANCE),
        "tipos_sin_dato": unknown,
        "registros_estructurales": len(structures),
        "litologia": lithology,
        "lito1": lito1,
        "lito2": lito2,
        "lito3": lito3,
        "fuente_litologia": source,
        "ambiguedad_litologia": len(candidates) > 1,
        "litologias_tramo": candidates,
    }
