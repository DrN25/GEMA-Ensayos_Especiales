"""Evaluates stored measurements without normalizing their numeric values."""
import math
import re
from collections import Counter, defaultdict
from dataclasses import dataclass
from itertools import groupby

from app.services.assay_identity import TRIAXIAL_SAMPLE_EXCEPTIONS

VERSION = "2026-12-v3"
EPSILON = 1e-9
REVIEW, PENDING, PASS, REFERENCE = "Revisar", "Pendiente", "Conforme", "Referencia"
TYPES = {
    "ucs": "UCS", "compresión uniaxial": "UCS",
    "determinación de constantes elásticas": "CE", "constantes elásticas": "CE", "ce": "CE",
    "tracción indirecta": "TI", "ti": "TI", "tr": "TI",
    "corte directo": "CD", "cd": "CD", "compresión triaxial": "TX", "tx": "TX",
    "propiedades físicas": "PF", "pf": "PF",
}
TX_STAGE = re.compile(r"(.+-TX-M\d+)([A-Z])$")
DASHES = str.maketrans("–—−‑", "----")
CATEGORIES = {"ID": "Identificación", "INT": "Intervalos", "UCS": "UCS / CE", "CE": "Constantes elásticas",
              "TI": "Tracción indirecta", "CD": "Corte directo", "TX": "Triaxial", "ROT": "Tipo de rotura"}
CONTROLS = (
    ("ID-01", "Código, sondaje y tipo", "Verifica el prefijo del sondaje y la sigla. CE usa UCS. TI admite TI o TR."),
    ("ID-02", "Año y laboratorio", "Verifica que estén registrados el año del ensayo y su laboratorio."),
    ("INT-01", "Orden del intervalo", "Desde debe ser mayor o igual a cero y Hasta debe superar Desde."),
    ("INT-02", "Longitud de muestra", "Longitud = Hasta − Desde, con una tolerancia de ±0.01 m."),
    ("UCS-01", "Diámetro", "Diámetro entre 4 y 8 cm inclusive, para UCS y CE."),
    ("UCS-02", "Resistencia a compresión", "Resistencia registrada entre 1 y 350 MPa inclusive, para UCS y CE."),
    ("UCS-03", "Resistencia calculada", "Compara UCS registrada con carga / área (kN y cm). Tolerancia relativa de 2.5 %, para UCS y CE."),
    ("CE-01", "Módulo de Young", "E entre 1 y 120 GPa inclusive."),
    ("CE-02", "Relación de Poisson", "ν entre 0.05 y 0.45 inclusive. Un valor mayor a 0.50 requiere revisión especial."),
    ("CE-03", "Relación E/UCS", "E en MPa dividido por UCS en MPa debe estar entre 100 y 1000 inclusive."),
    ("CE-04", "Clasificación UCS / CE", "Una corrida UCS con E y ν registrados debe revisarse como posible ensayo CE."),
    ("TI-01", "Resistencia", "Resistencia promedio entre 0.5 y 30 MPa inclusive."),
    ("TI-02", "Conversión de unidades", "kg/cm² = MPa × 10.197. Tolerancia de ±0.01 kg/cm²."),
    ("CD-01", "Conversión de esfuerzo normal", "MPa = kPa / 1000. Tolerancia de ±0.01 MPa."),
    ("CD-02", "Conversión de esfuerzo de corte", "MPa = kPa / 1000. Tolerancia de ±0.01 MPa."),
    ("CD-03", "Área", "Área entre 10 y 80 cm² inclusive."),
    ("CD-04", "Ángulo de fricción", "φ entre 15° y 60° inclusive."),
    ("CD-05", "Esfuerzo de corte", "El esfuerzo de corte debe ser positivo."),
    ("CD-06", "Secuencia del esfuerzo normal", "σn debe aumentar entre etapas ordenadas por IDD."),
    ("CD-07", "Parámetros constantes", "Área, c y φ se mantienen entre etapas, con margen de 0.01 en cada magnitud."),
    ("CD-08", "Ajuste lineal", "Compara τ = c + σn·tanφ. Requiere R² ≥ 0.95, Δc ≤ 0.015 MPa y Δφ ≤ 0.5°."),
    ("TX-01", "Esfuerzos", "σ3 debe ser no negativo y σ1 debe superar σ3."),
    ("TX-02", "Rango de mi", "mi entre 1 y 40 inclusive."),
    ("TX-03", "Confinamientos distintos", "Se requieren al menos dos confinamientos distintos con esfuerzos válidos."),
    ("TX-04", "Aumento del esfuerzo máximo", "Al aumentar σ3 también debe aumentar σ1. Se comparan confinamientos distintos."),
    ("TX-05", "Parámetros constantes", "σci, mi, c y φ se mantienen entre etapas, con margen de 0.01 en cada magnitud."),
    ("TX-06", "Ajuste Hoek–Brown", "Regresión de (σ1−σ3)² contra σ3. Tolerancias de 3 % para σci y 10 % para mi."),
    ("TX-07", "Cálculo Mohr–Coulomb", "Comprueba si el ajuste lineal de Geomec e Ingeotest permite obtener c y φ. Resultados de referencia."),
    ("TX-08", "Identificación de etapas", "Cuando coexisten un código base y etapas con letra, se solicita revisión de su agrupación."),
    ("ROT-01", "Categoría por laboratorio", "Geomec: clases I–V en UCS y TX. Ingeotest: matriz, estructura o ambas en UCS, CE y TX."),
)
GROUP_CONTROLS = {"CD-06", "CD-07", "CD-08", "TX-03", "TX-04", "TX-05", "TX-06", "TX-07", "TX-08"}
ROW_FIELDS = (
    "idd", "codigo_muestra", "sondaje", "tipo_ensayo", "anio", "laboratorio", "desde", "hasta", "longitud_muestra",
    "ucs_diametro", "ucs_carga_rotura", "ucs_resistencia", "elasticas_modulo_young", "elasticas_poisson", "ucs_rotura",
    "traccion_resistencia_mpa", "traccion_resistencia_kgcm2", "corte_area", "corte_esf_normal_kpa", "corte_esf_normal_mpa",
    "corte_esf_corte_kpa", "corte_esf_corte_mpa", "corte_cohesion_mpa", "corte_angulo_friccion",
    "triaxial_carga_confinamiento", "triaxial_esfuerzo_maximo", "triaxial_resistencia_mpa", "triaxial_mi",
    "triaxial_cohesion_mpa", "triaxial_angulo_friccion", "triaxial_rotura",
)


def normalize(value):
    return re.sub(r"[\s()]+", "", (value or "").upper().translate(DASHES))


def number(value):
    return value if value is not None and math.isfinite(value) else None


def near(a, b, tolerance):
    return math.isfinite(a) and math.isfinite(b) and abs(a - b) <= tolerance + EPSILON


def abbr(value):
    return TYPES.get(" ".join((value or "").casefold().split()))


@dataclass(slots=True)
class Check:
    control: str
    ok: bool | None
    values: dict
    note: str = ""
    reference: bool = False


def check_range(control, label, value, low, high, note=""):
    return Check(control, None if value is None else low <= value <= high, {label: value}, note)


def identity(kind, code, hole, original_type):
    if not (code and hole and (original_type or "").strip()):
        return None
    uses = {"CE": ("UCS",), "TI": ("TI", "TR")}.get(kind, (kind,))
    prefixes = [f"{hole}-{part}-" for part in uses if part]
    return any(code.startswith(prefix) and len(code) > len(prefix) for prefix in prefixes)


def uniaxial(row, kind):
    d, load, ucs, e, nu = (number(row[field]) for field in (
        "ucs_diametro", "ucs_carga_rotura", "ucs_resistencia", "elasticas_modulo_young", "elasticas_poisson"))
    yield check_range("UCS-01", "Diámetro (cm)", d, 4, 8)
    yield check_range("UCS-02", "UCS registrada (MPa)", ucs, 1, 350)
    area = math.pi * (d / 2) * (d / 2) if d is not None and d > 0 else 0
    calc = number(load / area * 10) if area > 0 and load is not None and load > 0 else None
    check = near(ucs, calc, calc * 0.025) if None not in (ucs, calc) else None
    if check is None and None not in (ucs, load, d) and (load <= 0 or d <= 0):
        check = False
    yield Check("UCS-03", check, {"Diámetro (cm)": d, "Carga (kN)": load, "UCS registrada (MPa)": ucs,
                                  "UCS calculada (MPa)": None if calc is None else round(calc, 6)})
    if kind == "CE":
        yield check_range("CE-01", "E (GPa)", e, 1, 120)
        yield check_range("CE-02", "ν", nu, 0.05, 0.45,
                          "La relación de Poisson supera 0.50." if nu is not None and nu > 0.5 else "")
        yield check_range("CE-03", "E/UCS", number(e / ucs * 1000) if None not in (e, ucs) and ucs > 0 else None, 100, 1000)
    else:
        yield Check("CE-04", e is None or nu is None, {"E (GPa)": e, "ν": nu})


def stress(kpa, mpa):
    return mpa if mpa is not None else kpa / 1000 if kpa is not None else None


def row_checks(row, kind, lab, has_identity):
    yield Check("ID-01", has_identity, {"Código": row["codigo_muestra"], "Sondaje": row["sondaje"],
                                        "Tipo de ensayo": row["tipo_ensayo"]})
    yield Check("ID-02", True if row["anio"] and lab else None, {"Año": row["anio"], "Laboratorio": lab})
    d, h, length = (number(row[field]) for field in ("desde", "hasta", "longitud_muestra"))
    delta = number(h - d) if None not in (d, h) else None
    yield Check("INT-01", None if None in (d, h) else d >= 0 and h > d, {"Desde (m)": d, "Hasta (m)": h})
    yield Check("INT-02", None if None in (delta, length) or delta <= 0 else near(length, delta, 0.01),
                {"Longitud registrada (m)": length, "Longitud calculada (m)": delta})
    if kind in ("UCS", "CE"):
        yield from uniaxial(row, kind)
    if kind == "TI":
        mpa, kg = (number(row[field]) for field in ("traccion_resistencia_mpa", "traccion_resistencia_kgcm2"))
        yield check_range("TI-01", "Resistencia (MPa)", mpa, 0.5, 30)
        expected = number(mpa * 10.197) if mpa is not None else None
        yield Check("TI-02", None if None in (kg, expected) else near(kg, expected, 0.01),
                    {"MPa": mpa, "kg/cm²": kg, "kg/cm² calculados": expected})
    if kind == "CD":
        for suffix, control in (("normal", "CD-01"), ("corte", "CD-02")):
            kpa, mpa = (number(row[f"corte_esf_{suffix}_{unit}"]) for unit in ("kpa", "mpa"))
            yield Check(control, None if None in (kpa, mpa) else near(mpa, kpa / 1000, 0.01), {"kPa": kpa, "MPa": mpa})
        yield check_range("CD-03", "Área (cm²)", number(row["corte_area"]), 10, 80)
        yield check_range("CD-04", "φ (°)", number(row["corte_angulo_friccion"]), 15, 60)
        shear = stress(number(row["corte_esf_corte_kpa"]), number(row["corte_esf_corte_mpa"]))
        yield Check("CD-05", None if shear is None else shear > 0, {"τ (MPa)": shear})
    if kind == "TX":
        x, y = (number(row[field]) for field in ("triaxial_carga_confinamiento", "triaxial_esfuerzo_maximo"))
        yield Check("TX-01", None if None in (x, y) else 0 <= x < y, {"σ3 (MPa)": x, "σ1 (MPa)": y})
        yield check_range("TX-02", "mi", number(row["triaxial_mi"]), 1, 40)
    geomec, ingeotest = "GEOMEC" in lab, "INGEOTEST" in lab
    if (geomec and kind in ("UCS", "TX")) or (ingeotest and kind in ("UCS", "CE", "TX")):
        original = row["triaxial_rotura" if kind == "TX" else "ucs_rotura"]
        value = " ".join((original or "").upper().split()).removeprefix("POR ").replace(" Y POR ", " Y ")
        accepted = ("I", "II", "III", "IV", "V") if geomec else ("MATRIZ", "ESTRUCTURA", "MATRIZ Y ESTRUCTURA")
        yield Check("ROT-01", value in accepted if value else None, {"Tipo de rotura": original})


@dataclass(slots=True)
class Stage:
    idd: int
    code: str
    x: float | None
    y: float | None
    parameters: tuple


CD_PARAMS = ("Área (cm²)", "c (MPa)", "φ (°)")
TX_PARAMS = ("σci (MPa)", "mi", "c (MPa)", "φ (°)")


def stage_of(row, kind):
    if kind == "CD":
        x, y = (stress(number(row[f"corte_esf_{side}_kpa"]), number(row[f"corte_esf_{side}_mpa"]))
                for side in ("normal", "corte"))
        fields = ("corte_area", "corte_cohesion_mpa", "corte_angulo_friccion")
    else:
        x, y = (number(row[field]) for field in ("triaxial_carga_confinamiento", "triaxial_esfuerzo_maximo"))
        fields = ("triaxial_resistencia_mpa", "triaxial_mi", "triaxial_cohesion_mpa", "triaxial_angulo_friccion")
    return Stage(row["idd"], row["codigo_muestra"] or "", x, y, tuple(number(row[field]) for field in fields))


def fit_line(points):
    if len(points) < 2:
        return None
    scale_x = max(abs(x) for x, _ in points)
    scale_y = max(abs(y) for _, y in points) or 1
    if not scale_x or not math.isfinite(scale_x) or not math.isfinite(scale_y):
        return None
    scaled = [(x / scale_x, y / scale_y) for x, y in points]
    mean_x = math.fsum(x for x, _ in scaled) / len(points)
    mean_y = math.fsum(y for _, y in scaled) / len(points)
    xx = math.fsum((x - mean_x) ** 2 for x, _ in scaled)
    if not xx:
        return None
    yy = math.fsum((y - mean_y) ** 2 for _, y in scaled)
    xy = math.fsum((x - mean_x) * (y - mean_y) for x, y in scaled)
    scaled_slope = xy / xx
    slope, intercept = scaled_slope * scale_y / scale_x, (mean_y - scaled_slope * mean_x) * scale_y
    if not (math.isfinite(slope) and math.isfinite(intercept)):
        return None
    r2 = min(1.0, (xy / math.sqrt(xx) / math.sqrt(yy)) ** 2) if yy else None
    return slope, intercept, r2


def parameters(control, stages, labels, expected=None, tolerances=None, offset=0):
    values = {}
    missing, failed = False, False
    for idx, label in enumerate(labels):
        observed = [s.parameters[idx + offset] for s in stages if s.parameters[idx + offset] is not None]
        missing |= len(observed) != len(stages)
        if observed:
            low, high = min(observed), max(observed)
            values[label] = [low, high]
            if expected is None:
                failed |= not near(high, low, 0.01)
            else:
                failed |= not (near(low, expected[idx], tolerances[idx]) and near(high, expected[idx], tolerances[idx]))
        if expected is not None:
            values[f"{label} calculado"] = round(expected[idx], 6)
    return Check(control, False if failed else None if missing else True, values)


def direct_shear(stages):
    if len(stages) < 2:
        yield from (Check(control, None, {}, "Se requieren al menos dos etapas.")
                    for control in ("CD-06", "CD-07", "CD-08"))
        return
    x = [stage.x for stage in stages if stage.x is not None]
    ordered = all(right > left for left, right in zip(x, x[1:]))
    yield Check("CD-06", False if not ordered else True if len(x) == len(stages) else None,
                {"σn en orden de IDD (MPa)": x})
    yield parameters("CD-07", stages, CD_PARAMS)
    points = [(s.x, s.y) for s in stages if None not in (s.x, s.y) and s.y > 0]
    fit = fit_line(points) if len(points) == len(stages) else None
    if fit is None or fit[2] is None:
        yield Check("CD-08", None, {"Etapas con esfuerzos utilizables": len(points)},
                    "Faltan esfuerzos utilizables o variación para determinar el ajuste y R².")
        return
    slope, c, r2 = fit
    result = parameters("CD-08", stages, CD_PARAMS[1:], (c, math.degrees(math.atan(slope))), (0.015, 0.5), offset=1)
    note = "Con dos etapas, un R² de 1 no permite estimar la dispersión del ajuste." if len(points) == 2 else ""
    yield Check(result.control, False if r2 < 0.95 - EPSILON else result.ok,
                {**result.values, "R²": round(r2, 6)}, note, reference=True)


def triaxial(stages, lab, mixed):
    points = [(s.x, s.y) for s in stages if None not in (s.x, s.y) and 0 <= s.x < s.y]
    distinct = len({x for x, _ in points})
    incomplete = len(points) != len(stages)
    yield Check("TX-03", True if distinct >= 2 else None if incomplete else False, {"Confinamientos distintos": distinct})
    yield Check("TX-08", not mixed, {"Códigos": sorted({s.code for s in stages})},
                "Coexisten etapas con letra y el código base sin letra en el mismo contexto." if mixed else "")
    previous_max = None
    ordered = True
    for _, group in groupby(sorted(points), key=lambda pair: pair[0]):
        stresses = [y for _, y in group]
        ordered &= previous_max is None or min(stresses) > previous_max
        previous_max = max(stresses)
    yield Check("TX-04", False if not ordered else None if incomplete or distinct < 2 else True,
                {"Pares σ3 / σ1 (MPa)": sorted(points)})
    yield parameters("TX-05", stages, TX_PARAMS) if len(stages) >= 2 else Check("TX-05", None, {})
    hb = fit_line([(x, (y - x) * (y - x)) for x, y in points]) if not incomplete else None
    if hb is None:
        yield Check("TX-06", None, {"Etapas con esfuerzos utilizables": len(points)})
    elif hb[0] <= 0 or hb[1] <= 0:
        yield Check("TX-06", False, {"Pendiente": hb[0], "Intercepto": hb[1]},
                    "El ajuste no proporciona σci y mi positivos.")
    else:
        ci = math.sqrt(hb[1])
        mi = hb[0] / ci
        yield parameters("TX-06", stages, TX_PARAMS[:2], (ci, mi), (ci * 0.03, mi * 0.10))
    if any(name in lab for name in ("GEOMEC", "INGEOTEST")):
        mc = fit_line(points) if not incomplete else None
        if mc is None:
            yield Check("TX-07", None, {"Etapas con esfuerzos utilizables": len(points)})
        elif mc[0] <= 0 or mc[1] < 0:
            yield Check("TX-07", False, {"Pendiente": mc[0], "Intercepto": mc[1]}, "Ajuste físicamente inválido.")
        else:
            k, a, _ = mc
            reported = parameters("TX-07", stages, TX_PARAMS[2:], offset=2).values
            yield Check("TX-07", True, {**reported, "c calculada (MPa)": round(a / (2 * math.sqrt(k)), 6),
                                       "φ calculado (°)": round(math.degrees(math.asin((k - 1) / (k + 1))), 6)},
                        "Parámetros de referencia del ajuste lineal.", reference=True)


class Audit:
    def __init__(self):
        self.counts = defaultdict(Counter)
        self.rows = 0
        self.groups = defaultdict(list)

    def details(self, checks, code, hole, year, lab, kind, references):
        for item in checks:
            state = PENDING if item.ok is None else PASS if item.ok else REVIEW
            self.counts[item.control][state] += 1
            if state != PASS or item.reference:
                yield {"control": item.control, "estado": REFERENCE if state == PASS else state,
                       "codigo": code, "sondaje": hole, "anio": year, "laboratorio": lab, "tipo": kind or "Otro",
                       "evidencia": {"valores": item.values, "nota": item.note, "corridas": references}}

    def observe(self, row):
        self.rows += 1
        original = row["codigo_muestra"] or ""
        code, hole = normalize(original), normalize(row["sondaje"])
        lab = " ".join((row["laboratorio"] or "").upper().split())
        year, kind = row["anio"], abbr(row["tipo_ensayo"])
        valid = identity(kind, code, hole, row["tipo_ensayo"])
        identified = valid is True and bool(year and lab)
        triaxial = kind == "TX" and identified
        exception = TRIAXIAL_SAMPLE_EXCEPTIONS.get(original.strip().upper()) if triaxial else None
        match = TX_STAGE.fullmatch(code) if triaxial and exception is None else None
        base = exception or (match[1] if match else code)
        context = (year, lab, hole, kind, base)
        if kind in ("CD", "TX"):
            # A unique sentinel prevents incomplete identities from pooling measurements.
            key = (*context, bool(match), None if identified else row["idd"])
            self.groups[key].append(stage_of(row, kind))
        yield from self.details(row_checks(row, kind, lab, valid), original, row["sondaje"] or "",
                                year, lab, kind, [{"idd": row["idd"], "codigo": original}])

    def finish_groups(self):
        for key, stages in self.groups.items():
            year, lab, hole, kind, code, lettered, missing_id = key
            stages.sort(key=lambda stage: stage.idd)
            if missing_id is not None:
                checks = (Check(control, None, {}, "Falta una identidad válida para seleccionar las etapas.")
                          for control, _, _ in CONTROLS if control in GROUP_CONTROLS and control.startswith(kind))
            elif kind == "CD":
                checks = direct_shear(stages)
            else:
                checks = triaxial(stages, lab, (*key[:5], not lettered, None) in self.groups)
            refs = [{"idd": s.idd, "codigo": s.code} for s in stages]
            yield from self.details(checks, code, hole, year, lab, kind, refs)

    def summary(self, total_assays):
        rows = []
        for index, (control, title, description) in enumerate(CONTROLS, 1):
            counts = self.counts[control]
            status = next((value for value in (REVIEW, PENDING, PASS) if counts[value]), "No aplica")
            rows.append({"id": control, "numero": index, "categoria": CATEGORIES[control.split("-")[0]],
                         "titulo": title, "descripcion": description, "unidad": "Ensayo" if control in GROUP_CONTROLS else "Corrida",
                         "estado": status, "hallazgos": counts[REVIEW], "pendientes": counts[PENDING],
                         "evaluados": counts[REVIEW] + counts[PASS]})
        return {"ensayos_totales": total_assays, "corridas_evaluadas": self.rows, "controles_tecnicos": len(rows),
                "controles_conformes": sum(row["estado"] == PASS for row in rows),
                "controles_con_hallazgos": sum(row["estado"] == REVIEW for row in rows), "controles": rows}
