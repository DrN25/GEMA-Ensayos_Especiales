"""Catalogues transcribed from the project tables supplied for Carga para Revisión."""

import re

VERSION = "1"
PROJECT_NAMES = {"ferrobamba": "Ferrobamba", "chalcobamba": "Chalcobamba"}
PROJECT_ALIASES = {
    "FERRO": "ferrobamba", "FERROBAMBA": "ferrobamba", "FRBB": "ferrobamba",
    "CHALCO": "chalcobamba", "CHALCOBAMBA": "chalcobamba", "CHABB": "chalcobamba",
}

# A comma in Lito 3 denotes the alternatives listed in the source cell.
# Slashes in Lito 1 are part of the catalogue entry.
SOURCE = {
    "ferrobamba": """
        MZB|MZB|MZB_EQ
        MZB|MZB|MZB_P
        MBF1|MBF|MBF1
        MBF2|MBF|MBF2
        MBF2|MBF|MBF_P
        MZM|MZM|MZM_F
        MZM|MZM|MZM_M
        MZH|MZH|MZH_1
        MZH|MZH|MZH_2
        MZD|MZD|MZD
        MZQ|MZQ|MZQ
        AN|AN|LAM
        LMT|LMT|LMT_M
        LMT|LMT|LMT_MG
        LMT|LMT|LMT_S
        LMT|LMT|LMT_C
        LMT|LMT|LMT_U
        SHL|HFL|SHL_MA
        LMT|GSK|VARIOS
        LMT|PSK|VARIOS
        LMT|MSK|VARIOS
        LMT|ESK|VARIOS
        LMT|MBC|VARIOS
        LMT|MBL|VARIOS
        SHL|HFL|-
        SND|QZT|-
        TBX|TBX|TBX
        HBX|HBX|HBX
        MBX/VARIOS|MBX|MBX
        INTRUSIVO|EPG|-
        INTRUSIVO|EGT|-
    """,
    "chalcobamba": """
        INTRUSIVO|EGT|VARIOS
        INTRUSIVO|EPG|VARIOS
        LMT|GSK|LMT_M,LMT_S,LMT_U
        LMT|PSK|LMT_MG,LMT_S,LMT_U
        LMT|MSK|LMT_MG,LMT_M,LMT_U
        LMT|ESK|LMT_M,LMT_MG,LMT_U
        LMT|MBC|LMT_MG,LMT_S,LMT_M
        LMT|MBL|LMT_MG,LMT_S,LMT_M
        SHL|HFL|SHL_MA
        SND|QZT|-
        DI|DI|DIO_1
        DI|DI|DIO_2
        DI|DI|DIO_P
        MZM|MZM|MZM_1
        MZM|MZM|MZM_2
        MZH|MZH|MZH
        MZH|MZH|MZH_K
        MZH|MZH|MZH_J
        MZB|MZB|MZB_1
        MZB|MZB|MZB_2
        MZQ|MZQ|MZQ_1A
        MZQ|MZQ|MZQ_1B
        MZQ|MZQ|MZQ_2
        MZQ|MZQ|MZQ_3A
        MZQ|MZQ|MZQ_3B
        LMT|LMT|LMT_M
        LMT|LMT|LMT_MG
        LMT|LMT|LMT_S
        LMT|LMT|LMT_C
        LMT|LMT|LMT_U
        SHL|HFL|SHL_MA
        TBX|TBX|TBX
        HBX|HBX|HBX_MM
        HBX|HBX|HBX_MG
        HBX|HBX|HBX_MP
        HBX|HBX|HBX_MI
        HBX|HBX|HBX_MS
        HBX|HBX|HBX_P
        HBX/LMT|HBX|HBX_CM
        HBX/LMT|HBX|HBX_CG
        HBX/LMT|HBX|HBX_CP
        HBX/VARIOS|HBX|HBX_CI
        HBX/SHL|HBX|HBX_CS
        HBX|HBX|HBX_U
        MBX/VARIOS|MBX|MBX
    """,
}

INTRUSIVES = {
    "ferrobamba": frozenset("MZB MBF1 MBF2 MZM MZH MZD MZQ AN".split()),
    "chalcobamba": frozenset("DI MZM MZH MZB MZQ".split()),
}
DASHES = str.maketrans("–—−‑", "----")


def catalog_triples(source):
    triples = set()
    for line in source.split():
        first, second, alternatives = line.split("|")
        triples.update((first, second, third) for third in alternatives.split(","))
    return frozenset(triples)


CATALOGS = {project: catalog_triples(source) for project, source in SOURCE.items()}


def token(value):
    return re.sub(r"\s*/\s*", "/", str(value if value is not None else "").strip().upper().translate(DASHES))


def lithology_status(project, first, second, third):
    """Return a categorical result and the row/pattern that supports it."""
    first, second, third = map(token, (first, second, third))
    if not all((first, second, third)):
        return "pending", "Faltan uno o más niveles para comprobar la combinación."

    catalog = CATALOGS[project]
    if (first, second, third) in catalog and third != "VARIOS":
        return "ok", "Combinación explícita del catálogo."

    for allowed_first, allowed_second, allowed_third in sorted(catalog):
        if second != allowed_second:
            continue
        compound = "/" in allowed_first and first in allowed_first.split("/") and first != "VARIOS"
        family = allowed_first == "INTRUSIVO" and first in INTRUSIVES[project]
        if not (first == allowed_first or compound or family):
            continue
        open_third = allowed_third == "VARIOS" and third not in {"-", "NR", "N/A", "NONE"}
        if third == allowed_third or open_third:
            return "warning", f"Interpretar {allowed_first} / {allowed_second} / {allowed_third}."

    return "alert", f"Combinación no registrada para {PROJECT_NAMES[project]}."
