"""Prepare report plots from the saved assay measurements."""

from math import asin, atan, degrees, floor, isfinite, log10, sqrt

from app.assay_audit.engine import fit_line, number, stress


COLORS = ("#0284c7", "#ea580c", "#059669", "#dc2626", "#7c3aed", "#0d9488", "#a16207", "#be185d")
MOHR_PLOT_RATIO = 240 / 300


def axis_ticks(maximum: float) -> list[float]:
    rough_step = (maximum or 5) / 5
    magnitude = 10.0 ** floor(log10(rough_step)) if rough_step else 0
    if magnitude:
        multiplier = next((value for value in (1, 2, 2.5, 5) if value >= rough_step / magnitude), 10)
        step = multiplier * magnitude
        if isfinite(step * 5):
            return [step * index for index in range(6)]
    return [maximum * (index / 5) for index in range(6)]


def prepare_direct_shear_chart(rows: list[dict]) -> dict:
    points = []
    for index, row in enumerate(rows, 1):
        normal = stress(number(row["corte_esf_normal_kpa"]), number(row["corte_esf_normal_mpa"]))
        shear = stress(number(row["corte_esf_corte_kpa"]), number(row["corte_esf_corte_mpa"]))
        if normal is not None and shear is not None and normal >= 0 and shear > 0:
            points.append({"label": f"E{index}", "normal": normal, "shear": shear})

    if not points:
        return {"points": []}

    max_stress = max(max(point["normal"], point["shear"]) for point in points)
    ticks = axis_ticks(max_stress)
    fit = None
    regression = fit_line([(point["normal"], point["shear"]) for point in points])
    if regression is not None:
        slope, cohesion, r2 = regression
        # A true zero intercept can be a little negative after floating-point regression.
        if slope >= 0 and cohesion >= -1e-9:
            cohesion = max(0.0, cohesion)
            end_x = min(ticks[-1], (ticks[-1] - cohesion) / slope) if slope else ticks[-1]
            fit = {
                "slope": slope, "cohesion": cohesion, "friction": degrees(atan(slope)), "r2": r2,
                "end_x": end_x, "end_y": min(ticks[-1], cohesion + slope * end_x),
            }

    return {"points": points, "ticks": ticks, "fit": fit, "omitted": len(rows) - len(points)}


def prepare_triaxial_charts(rows: list[dict]) -> dict:
    points = []
    for index, row in enumerate(rows, 1):
        sigma3 = number(row["triaxial_carga_confinamiento"])
        sigma1 = number(row["triaxial_esfuerzo_maximo"])
        if sigma3 is not None and sigma1 is not None and 0 <= sigma3 < sigma1:
            points.append({
                "label": f"P{index}",
                "color": COLORS[(index - 1) % len(COLORS)],
                "sigma3": sigma3,
                "sigma1": sigma1,
                "center": sigma3 + (sigma1 - sigma3) / 2,
                "radius": (sigma1 - sigma3) / 2,
            })

    if not points:
        return {"points": []}

    sigma1_max = max(point["sigma1"] for point in points)
    mohr_x_ticks = axis_ticks(sigma1_max)
    # Use the same MPa-per-pixel ratio on the two axes so the arcs are semicircles.
    mohr_y_ticks = mohr_x_ticks[:-1]
    sigma3_ticks = axis_ticks(max(point["sigma3"] for point in points))
    sigma1_ticks = axis_ticks(sigma1_max)
    fit = None
    pairs = [(point["sigma3"], point["sigma1"]) for point in points]
    regression = fit_line(pairs) if len(pairs) >= 3 else None
    if regression is not None:
        slope, intercept, r2 = regression
        if slope >= 1 and intercept >= 0:
            root = sqrt(slope)
            cohesion = (intercept / 2) / root
            friction = degrees(asin((slope - 1) / (slope + 1)))
            shear_slope = ((slope - 1) / 2) / root
            # Stop the envelope at the first edge it reaches in each panel.
            mohr_end = mohr_x_ticks[-1]
            if shear_slope:
                mohr_end = min(mohr_end, (mohr_x_ticks[-1] * MOHR_PLOT_RATIO - cohesion) / shear_slope)
            sigma3_end = min(sigma3_ticks[-1], (sigma1_ticks[-1] - intercept) / slope)
            fit = {
                "cohesion": cohesion, "friction": friction, "r2": r2,
                "slope": slope, "intercept": intercept,
                "mohr_end": (mohr_end, cohesion + shear_slope * mohr_end),
                "sigma_end": (sigma3_end, intercept + slope * sigma3_end),
            }

    return {
        "points": points, "omitted": len(rows) - len(points), "fit": fit,
        "mohr_x_ticks": mohr_x_ticks, "mohr_y_ticks": mohr_y_ticks,
        "sigma3_ticks": sigma3_ticks, "sigma1_ticks": sigma1_ticks,
    }

