"""Controls for a staged workbook. All calculations use only values in that workbook."""

import math
import re
import unicodedata
from dataclasses import dataclass
from itertools import groupby

from .catalog import DASHES, lithology_status

VERSION = "1"
EPSILON = 1e-9
TYPE_NAMES = {
    "UCS": "UCS", "CE": "Constantes elásticas", "TI": "Tracción indirecta",
    "CD": "Corte directo", "TX": "Compresión triaxial", "PF": "Propiedades físicas",
}
TYPES = {
    "ucs": "UCS", "compresion uniaxial": "UCS",
    "determinacion de constantes elasticas": "CE", "constantes elasticas": "CE", "ce": "CE",
    "traccion indirecta": "TI", "ti": "TI", "tr": "TI",
    "corte directo": "CD", "cd": "CD", "compresion triaxial": "TX", "tx": "TX", "trx": "TX",
    "propiedades fisicas": "PF", "pf": "PF",
}
SIGLAS = {"UCS": ("UCS",), "CE": ("UCS",), "TI": ("TI", "TR"), "CD": ("CD",), "TX": ("TX", "TRX"), "PF": ("PF",)}
GROUPS = {
    "ID": "Identificación", "DAT": "Datos", "LIT": "Litología", "INT": "Intervalos",
    "UCS": "UCS / CE", "CE": "Constantes elásticas", "TI": "Tracción indirecta",
    "CD": "Corte directo", "TX": "Compresión triaxial", "ROT": "Rotura",
}


@dataclass(frozen=True, slots=True)
class Control:
    title: str
    criterion: str
    unit: str = "Fila"
    severity: str = "Alerta"


CONTROLS = {
    "ID-01": Control("Código, sondaje y tipo", "El código empieza con el sondaje y la sigla del ensayo. CE usa UCS, TI admite TI/TR y TX admite TX/TRX."),
    "ID-02": Control("Año y laboratorio", "Identificar el año y el laboratorio de la medición."),
    "ID-03": Control("Proyecto por fila", "La fila identifica el proyecto confirmado para el libro.", severity="Advertencia"),
    "DAT-01": Control("Valores numéricos", "Los campos de medición completados deben contener valores numéricos finitos."),
    "LIT-01": Control("Combinación litológica", "La combinación ordenada Lito 1 / Lito 2 / Lito 3 debe corresponder al catálogo del proyecto."),
    "INT-01": Control("Orden del intervalo", "Desde ≥ 0 y Hasta > Desde."),
    "INT-02": Control("Longitud de muestra", "Longitud = Hasta − Desde con tolerancia de ±0.01 m."),
    "UCS-01": Control("Diámetro del testigo", "Diámetro de 4 a 8 cm."),
    "UCS-02": Control("Resistencia a la compresión", "UCS de 1 a 350 MPa."),
    "UCS-03": Control("Carga, área y UCS", "UCS = 10 × carga (kN) / (π × diámetro² (cm²) / 4), tolerancia relativa de 2.5 %."),
    "CE-01": Control("Módulo de Young", "E de 1 a 120 GPa."),
    "CE-02": Control("Relación de Poisson", "ν de 0.05 a 0.45. Un valor mayor de 0.50 es imposible según la regla entregada."),
    "CE-03": Control("Relación E/UCS", "E/UCS de 100 a 1000, con ambas magnitudes en MPa."),
    "CE-04": Control("Clasificación UCS / CE", "Si E y ν están registrados, revisar su clasificación como constantes elásticas.", severity="Advertencia"),
    "TI-01": Control("Resistencia a la tracción", "Resistencia de 0.5 a 30 MPa."),
    "TI-02": Control("Conversión de resistencia", "kg/cm² = MPa × 10.197, tolerancia de ±0.01 kg/cm²."),
    "CD-01": Control("Conversión de esfuerzo normal", "MPa = kPa / 1000, tolerancia de ±0.01 MPa."),
    "CD-02": Control("Conversión de esfuerzo de corte", "MPa = kPa / 1000, tolerancia de ±0.01 MPa."),
    "CD-03": Control("Área de corte", "Área de 10 a 80 cm²."),
    "CD-04": Control("Ángulo de fricción", "φ de 15° a 60°."),
    "CD-05": Control("Esfuerzo de corte positivo", "τ debe ser mayor que cero."),
    "CD-06": Control("Secuencia de esfuerzo normal", "σn aumenta entre etapas en el orden del Excel.", "Ensayo"),
    "CD-07": Control("Parámetros constantes", "Área, c y φ se mantienen entre etapas. Margen de redondeo de 0.01.", "Ensayo"),
    "CD-08": Control("Ajuste de corte directo", "τ = c + σn·tanφ, R² ≥ 0.95, Δc ≤ 0.015 MPa y Δφ ≤ 0.5°.", "Ensayo"),
    "CD-09": Control("Ajuste con dos etapas", "Con dos etapas R² puede ser 1 por construcción.", "Ensayo", "Advertencia"),
    "TX-01": Control("Relación entre esfuerzos", "σ3 no negativo y σ1 > σ3."),
    "TX-02": Control("Rango de mi", "mi de 1 a 40."),
    "TX-03": Control("Confinamientos distintos", "Al menos dos confinamientos distintos con esfuerzos utilizables.", "Ensayo"),
    "TX-04": Control("Secuencia de esfuerzo máximo", "σ1 aumenta al aumentar σ3.", "Ensayo"),
    "TX-05": Control("Parámetros constantes", "Resistencia, mi, c y φ se mantienen entre etapas. Margen de redondeo de 0.01.", "Ensayo"),
    "TX-06": Control("Identificación de etapas", "Las etapas con letra pueden agruparse. La coexistencia con el código sin letra requiere revisión.", "Ensayo", "Advertencia"),
    "ROT-01": Control("Tipo de rotura", "Geomec: clases I–V en UCS y TX. Ingeotest: matriz, estructura o ambas donde se registra rotura."),
}
CD_GROUP = ("CD-06", "CD-07", "CD-08", "CD-09")
TX_GROUP = ("TX-03", "TX-04", "TX-05", "TX-06")

COMMON_NUMBERS = ("desde", "hasta", "longitud_muestra")
UCS_NUMBERS = ("ucs_diametro", "ucs_carga_rotura", "ucs_resistencia")
CE_NUMBERS = ("elasticas_modulo_young", "elasticas_poisson")
TI_NUMBERS = ("traccion_resistencia_mpa", "traccion_resistencia_kgcm2")
CD_PARAMS = ("corte_area", "corte_cohesion_mpa", "corte_angulo_friccion")
TX_PARAMS = ("triaxial_resistencia_mpa", "triaxial_mi", "triaxial_cohesion_mpa", "triaxial_angulo_friccion")
TX_AXES = ("triaxial_carga_confinamiento", "triaxial_esfuerzo_maximo")
NUMBERS = {
    "UCS": UCS_NUMBERS + CE_NUMBERS, "CE": UCS_NUMBERS + CE_NUMBERS, "TI": TI_NUMBERS,
    "CD": CD_PARAMS + tuple(f"corte_esf_{side}_{unit}" for side in ("normal", "corte") for unit in ("kpa", "mpa")),
    "TX": TX_PARAMS + TX_AXES,
}


@dataclass(slots=True)
class Check:
    code: str
    outcome: str
    seen: str = ""
    note: str = ""


@dataclass(slots=True)
class Stage:
    ref: tuple
    x: float | None
    y: float | None
    params: tuple
    letter: str


def cleaned(value):
    return " ".join(str(value if value is not None else "").split())


def folded(value):
    value = unicodedata.normalize("NFD", cleaned(value).casefold())
    return "".join(char for char in value if unicodedata.category(char) != "Mn")


def kind_of(value):
    return TYPES.get(folded(value))


def normal_code(value):
    code = re.sub(r"[\s()]+", "", cleaned(value).upper().translate(DASHES))
    return code if len(code) <= 120 else ""


def assay_identity(sondaje, code, kind):
    prefixes = [f"{sondaje}-{abbr}-" for abbr in SIGLAS.get(kind, ())] if sondaje else []
    for prefix in prefixes:
        if code.startswith(prefix) and len(code) > len(prefix):
            suffix = code[len(prefix):]
            canonical = f"{sondaje}-{SIGLAS[kind][0]}-"
            stage = re.fullmatch(r"(M\d+)([A-Z])", suffix) if kind == "TX" else None
            return (canonical + stage[1], stage[2]) if stage else (canonical + suffix, "")
    return None


def missing(value):
    return cleaned(value).upper() in {"", "-"}


def number(value):
    if isinstance(value, bool):
        return None
    if not isinstance(value, (int, float)):
        value = cleaned(value)
        if not re.fullmatch(r"[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?", value, re.I):
            return None
        value = value.replace(",", ".")
    try:
        value = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return value if math.isfinite(value) else None


def essay_year(value):
    year = number(value)
    return int(year) if year is not None and 1000 <= year <= 9999 and year.is_integer() else None


def describe(**values):
    def display(value):
        if isinstance(value, float):
            return f"{value:.10g}"
        return "—" if value is None else str(value)
    return " · ".join(f"{key}: {display(value)}" for key, value in values.items())


def test(code, passed, seen="", note=""):
    outcome = "pending" if passed is None else "ok" if passed else CONTROLS[code].severity
    return Check(code, outcome, seen, note)


def close(a, b, tolerance):
    return abs(a - b) <= tolerance + EPSILON


def range_check(code, value, low, high, label, note=""):
    return test(code, None if value is None else low <= value <= high, describe(**{label: value}), note)


def stresses(row, side):
    kpa, mpa = (number(row.get(f"corte_esf_{side}_{unit}")) for unit in ("kpa", "mpa"))
    return kpa, mpa, mpa if mpa is not None else None if kpa is None else kpa / 1000


def row_checks(row, project, kind, identity):
    code, hole, type_name = map(cleaned, (row.get("codigo_muestra"), row.get("sondaje"), row.get("tipo_ensayo")))
    yield test("ID-01", bool(identity) if code and hole and type_name else None,
               describe(Sondaje=hole, Código=code, Tipo=type_name))
    year, lab = row.get("anio"), cleaned(row.get("laboratorio"))
    yield test("ID-02", essay_year(year) is not None if cleaned(year) and lab else None,
               describe(Año=year, Laboratorio=lab))
    yield test("ID-03", bool(cleaned(row.get("proyecto"))), describe(Proyecto=row.get("proyecto")),
               "Proyecto vacío en esta fila.")
    invalid_values = {key: row[key] for key in COMMON_NUMBERS + NUMBERS.get(kind, ())
                      if not missing(row.get(key)) and number(row.get(key)) is None}
    yield test("DAT-01", not invalid_values, describe(**invalid_values))

    lito = tuple(row.get(f"lito{level}") for level in range(1, 4))
    state, note = lithology_status(project, *lito)
    yield Check("LIT-01", {"warning": "Advertencia", "alert": "Alerta"}.get(state, state),
                describe(**dict(zip(("Lito 1", "Lito 2", "Lito 3"), lito))), note)

    start, end, length = (number(row.get(key)) for key in COMMON_NUMBERS)
    delta = number(end - start) if None not in (start, end) else None
    yield test("INT-01", None if delta is None else start >= 0 and delta > 0, describe(Desde=start, Hasta=end))
    yield test("INT-02", None if None in (delta, length) or delta <= 0 else close(length, delta, 0.01),
               describe(Longitud=length, **{"Hasta − Desde": delta}))

    if kind in {"UCS", "CE"}:
        yield from uniaxial(row, kind)
    elif kind == "TI":
        mpa, kg = (number(row.get(key)) for key in TI_NUMBERS)
        expected = number(mpa * 10.197) if mpa is not None else None
        yield range_check("TI-01", mpa, 0.5, 30, "MPa")
        yield test("TI-02", None if None in (expected, kg) else close(kg, expected, 0.01),
                   describe(MPa=mpa, **{"kg/cm²": kg, "kg/cm² calculados": expected}))
    elif kind == "CD":
        for side, rule in (("normal", "CD-01"), ("corte", "CD-02")):
            kpa, mpa, value = stresses(row, side)
            yield test(rule, None if None in (kpa, mpa) else close(mpa, kpa / 1000, 0.01),
                       describe(kPa=kpa, MPa=mpa, **{"MPa calculados": kpa / 1000 if kpa is not None else None}))
        yield range_check("CD-03", number(row.get("corte_area")), 10, 80, "Área (cm²)")
        yield range_check("CD-04", number(row.get("corte_angulo_friccion")), 15, 60, "φ (°)")
        yield test("CD-05", None if value is None else value > 0, describe(**{"τ (MPa)": value}))
    elif kind == "TX":
        x, y = (number(row.get(key)) for key in TX_AXES)
        yield test("TX-01", None if None in (x, y) else 0 <= x < y, describe(σ3=x, σ1=y))
        yield range_check("TX-02", number(row.get("triaxial_mi")), 1, 40, "mi")

    lab = folded(row.get("laboratorio"))
    if ("geomec" in lab and kind in {"UCS", "TX"}) or ("ingeotest" in lab and kind in {"UCS", "CE", "TX"}):
        original = row.get("triaxial_rotura" if kind == "TX" else "ucs_rotura")
        value = folded(original).removeprefix("por ").replace(" y por ", " y ")
        accepted = {"i", "ii", "iii", "iv", "v"} if "geomec" in lab else {"matriz", "estructura", "matriz y estructura"}
        yield test("ROT-01", None if missing(original) else value in accepted, describe(Rotura=original))


def uniaxial(row, kind):
    d, load, ucs, e, nu = (number(row.get(key)) for key in UCS_NUMBERS + CE_NUMBERS)
    yield range_check("UCS-01", d, 4, 8, "Diámetro (cm)")
    yield range_check("UCS-02", ucs, 1, 350, "UCS (MPa)")
    calculated = number((load / d) / d * (40 / math.pi)) if d and d > 0 and load and load > 0 else None
    if ucs is not None and d is not None and load is not None:
        matches = calculated is not None and close(ucs, calculated, calculated * 0.025)
    else:
        matches = None
    yield test("UCS-03", matches, describe(**{"Diámetro (cm)": d, "Carga (kN)": load,
                                             "UCS (MPa)": ucs, "UCS calculada (MPa)": calculated}))
    if kind == "CE":
        yield range_check("CE-01", e, 1, 120, "E (GPa)")
        yield range_check("CE-02", nu, 0.05, 0.45, "ν", "ν supera 0.50." if nu is not None and nu > 0.50 else "")
        ratio = number(e / ucs * 1000) if e is not None and ucs and ucs > 0 else None
        yield range_check("CE-03", ratio, 100, 1000, "E / UCS")
    else:
        yield test("CE-04", e is None or nu is None, describe(**{"E (GPa)": e, "ν": nu}))


def stage_for(row, reference, kind, letter):
    if kind == "CD":
        x, y = (stresses(row, side)[2] for side in ("normal", "corte"))
        fields = CD_PARAMS
    else:
        x, y = (number(row.get(key)) for key in TX_AXES)
        fields = TX_PARAMS
    return Stage(reference, x, y, tuple(number(row.get(key)) for key in fields), letter)


def compare_parameters(code, stages, labels, expected=None, tolerance=()):
    observed, complete, matches = {}, True, True
    for index, label in enumerate(labels):
        values = [stage.params[index] for stage in stages if stage.params[index] is not None]
        complete &= len(values) == len(stages)
        if expected is not None:
            observed[label + " esperado"] = expected[index]
        if not values:
            continue
        low, high = min(values), max(values)
        observed[label + " mín."] = low
        observed[label + " máx."] = high
        if expected is None:
            matches &= close(low, high, 0.01)
        else:
            matches &= close(low, expected[index], tolerance[index]) and close(high, expected[index], tolerance[index])
    return test(code, False if not matches else True if complete else None, describe(**observed))


def fit_line(points):
    if len(points) < 2:
        return None
    scale_x = max(abs(x) for x, _ in points)
    scale_y = max(abs(y) for _, y in points)
    if not scale_x or not scale_y:
        return None
    scaled = [(x / scale_x, y / scale_y) for x, y in points]
    mean_x = math.fsum(x for x, _ in scaled) / len(scaled)
    mean_y = math.fsum(y for _, y in scaled) / len(scaled)
    xx = math.fsum((x - mean_x) ** 2 for x, _ in scaled)
    yy = math.fsum((y - mean_y) ** 2 for _, y in scaled)
    if not xx or not yy:
        return None
    xy = math.fsum((x - mean_x) * (y - mean_y) for x, y in scaled)
    slope = xy / xx * (scale_y / scale_x)
    intercept = (mean_y - xy / xx * mean_x) * scale_y
    if not math.isfinite(slope) or not math.isfinite(intercept):
        return None
    return slope, intercept, min(1.0, (xy / math.sqrt(xx) / math.sqrt(yy)) ** 2)


def direct_shear(stages):
    labels = ("Área (cm²)", "c (MPa)", "φ (°)")
    if len(stages) < 2:
        yield from (test(code, None, note="Se requieren al menos dos etapas.") for code in CD_GROUP)
        return
    normal = [stage.x for stage in stages if stage.x is not None]
    ordered = all(a < b for a, b in zip(normal, normal[1:]))
    yield test("CD-06", False if not ordered else True if len(normal) == len(stages) else None,
               note="Revisar σn en el orden de las filas de origen.")
    yield compare_parameters("CD-07", stages, labels)
    points = [(s.x, s.y) for s in stages if s.x is not None and s.y is not None and s.y > 0]
    fit = fit_line(points) if len(points) == len(stages) else None
    yield test("CD-09", None if fit is None else len(points) > 2,
               describe(Etapas=len(points)), "Con dos puntos, R² no refleja la dispersión del ajuste.")
    if fit is None:
        yield test("CD-08", None, describe(**{"Etapas utilizables": len(points)}),
                   "Faltan etapas utilizables o variación de los esfuerzos.")
        return
    slope, c, r2 = fit
    compared = [Stage((), None, None, s.params[1:], "") for s in stages]
    result = compare_parameters("CD-08", compared, labels[1:], (c, math.degrees(math.atan(slope))), (0.015, 0.5))
    if r2 < 0.95 - EPSILON:
        result.outcome = "Alerta"
    result.seen += " · " + describe(**{"R²": r2})
    if len(points) == 2:
        result.note = "Con dos etapas R² puede ser 1 por construcción."
    yield result


def triaxial(stages):
    mixed = any(s.letter for s in stages) and any(not s.letter for s in stages)
    yield test("TX-06", not mixed, note="Coexisten etapas con letra y un código base sin letra." if mixed else "")
    if mixed:
        yield from (test(code, None) for code in TX_GROUP[:-1])
        return
    points = sorted((s.x, s.y) for s in stages if s.x is not None and s.y is not None and 0 <= s.x < s.y)
    distinct = len({x for x, _ in points})
    complete = len(points) == len(stages)
    yield test("TX-03", True if distinct >= 2 else False if complete else None, describe(Confinamientos=distinct))
    previous_max = None
    ordered = True
    for _, group in groupby(points, key=lambda pair: pair[0]):
        values = [y for _, y in group]
        ordered &= previous_max is None or min(values) > previous_max
        previous_max = max(values)
    yield test("TX-04", False if not ordered else True if complete and distinct >= 2 else None)
    yield compare_parameters("TX-05", stages, ("Resistencia (MPa)", "mi", "c (MPa)", "φ (°)")) if len(stages) >= 2 else test("TX-05", None)
