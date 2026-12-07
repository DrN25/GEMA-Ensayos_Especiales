"""Lithology colors for Verificar Ensayo, from the project color tables."""

# Ferrobamba: 31 rows of the supplied table, with the original Excel fill colors.
FERROBAMBA_COLORS = {
    ("MZB", "MZB", "MZB_EQ"): "#FAE6CE",
    ("MZB", "MZB", "MZB_P"): "#FAE6CE",
    ("MBF1", "MBF", "MBF1"): "#FFDD99",
    ("MBF2", "MBF", "MBF2"): "#FFDD99",
    ("MBF2", "MBF", "MBF_P"): "#FFDD99",
    ("MZM", "MZM", "MZM_F"): "#FFDDFF",
    ("MZM", "MZM", "MZM_M"): "#FFDDFF",
    ("MZH", "MZH", "MZH_1"): "#FF6699",
    ("MZH", "MZH", "MZH_2"): "#FF6699",
    ("MZD", "MZD", "MZD"): "#FF6699",
    ("MZQ", "MZQ", "MZQ"): "#FFFFD8",
    ("AN", "AN", "LAM"): "#FFC000",
    ("LMT", "LMT", "LMT_M"): "#BBFFFF",
    ("LMT", "LMT", "LMT_MG"): "#BBFFFF",
    ("LMT", "LMT", "LMT_S"): "#BBFFFF",
    ("LMT", "LMT", "LMT_C"): "#BBFFFF",
    ("LMT", "LMT", "LMT_U"): "#BBFFFF",
    ("SHL", "HFL", "SHL_MA"): "#0080FF",
    ("LMT", "GSK", "VARIOS"): "#BBDD55",
    ("LMT", "PSK", "VARIOS"): "#BBDD55",
    ("LMT", "MSK", "VARIOS"): "#BBDD55",
    ("LMT", "ESK", "VARIOS"): "#BBDD55",
    ("LMT", "MBC", "VARIOS"): "#0070FF",
    ("LMT", "MBL", "VARIOS"): "#00FFFF",
    ("SHL", "HFL", "-"): "#757171",
    ("SND", "QZT", "-"): "#FFFF99",
    ("TBX", "TBX", "TBX"): "#FFDD99",
    ("HBX", "HBX", "HBX"): "#FFDD99",
    ("MBX/VARIOS", "MBX", "MBX"): "#FFDD99",
    ("INTRUSIVO", "EPG", "-"): "#6600FF",
    ("INTRUSIVO", "EGT", "-"): "#6600FF",
}

# Chalco and Charcas share these colors. The two images repeat SHL/HFL/SHL_MA.
CHALCO_CHARCAS_COLORS = {
    ("INTRUSIVO", "EGT", "VARIOS"): "#7030A0",
    ("INTRUSIVO", "EPG", "VARIOS"): "#7030A0",
    **{("LMT", "GSK", code): "#BBDD55" for code in ("LMT_M", "LMT_S", "LMT_U")},
    **{("LMT", "PSK", code): "#BBDD55" for code in ("LMT_MG", "LMT_S", "LMT_U")},
    **{("LMT", "MSK", code): "#BBDD55" for code in ("LMT_MG", "LMT_M", "LMT_U")},
    **{("LMT", "ESK", code): "#BBDD55" for code in ("LMT_M", "LMT_MG", "LMT_U")},
    **{("LMT", "MBC", code): "#0070FF" for code in ("LMT_MG", "LMT_S", "LMT_M")},
    **{("LMT", "MBL", code): "#00FFFF" for code in ("LMT_MG", "LMT_S", "LMT_M")},
    ("SHL", "HFL", "SHL_MA"): "#0080FF",
    ("SND", "QZT", "-"): "#F0FAC9",
    ("DI", "DI", "DIO_1"): "#F1A983",
    ("DI", "DI", "DIO_2"): "#F1A983",
    ("DI", "DI", "DIO_P"): "#F1A983",
    ("MZM", "MZM", "MZM_1"): "#FFDDFF",
    ("MZM", "MZM", "MZM_2"): "#FFDDFF",
    ("MZH", "MZH", "MZH"): "#FF6699",
    ("MZH", "MZH", "MZH_K"): "#FF6699",
    ("MZH", "MZH", "MZH_J"): "#FF6699",
    ("MZB", "MZB", "MZB_1"): "#FFE6CE",
    ("MZB", "MZB", "MZB_2"): "#FFDD99",
    ("MZQ", "MZQ", "MZQ_1A"): "#FFFFD8",
    ("MZQ", "MZQ", "MZQ_1B"): "#DDF5D8",
    ("MZQ", "MZQ", "MZQ_2"): "#FFFF00",
    ("MZQ", "MZQ", "MZQ_3A"): "#FFBB00",
    ("MZQ", "MZQ", "MZQ_3B"): "#DAFF00",
    ("LMT", "LMT", "LMT_M"): "#BBFFFF",
    ("LMT", "LMT", "LMT_MG"): "#BBFFFF",
    ("LMT", "LMT", "LMT_S"): "#A6A6A6",
    ("LMT", "LMT", "LMT_C"): "#A6A6A6",
    ("LMT", "LMT", "LMT_U"): "#BBFFFF",
    ("TBX", "TBX", "TBX"): "#FFDD99",
    **{("HBX", "HBX", code): "#FFDD99" for code in ("HBX_MM", "HBX_MG", "HBX_MP", "HBX_MI", "HBX_MS")},
    ("HBX", "HBX", "HBX_P"): "#FFDD99",
    ("HBX/LMT", "HBX", "HBX_CM"): "#FFDD99",
    ("HBX/LMT", "HBX", "HBX_CG"): "#FFDD99",
    ("HBX/LMT", "HBX", "HBX_CP"): "#FFDD99",
    ("HBX/VARIOS", "HBX", "HBX_CI"): "#FFDD99",
    ("HBX/SHL", "HBX", "HBX_CS"): "#FFDD99",
    ("HBX", "HBX", "HBX_U"): "#FFDD99",
    ("MBX/VARIOS", "MBX", "MBX"): "#FFDD99",
}

FERROBAMBA_INTRUSIVES = frozenset({"MZB", "MBF1", "MBF2", "MZM", "MZH", "MZD", "MZQ", "AN"})
CHALCO_CHARCAS_INTRUSIVES = frozenset({"DI", "MZM", "MZH", "MZB", "MZQ"})
PLACEHOLDERS = frozenset({"-", "NR", "N/A", "NONE"})
DASHES = str.maketrans("–—−‑", "----")


def _with_compound_aliases(colors: dict[tuple[str, str, str], str]) -> dict[tuple[str, str, str], str]:
    aliases = colors.copy()
    for (first, second, third), color in colors.items():
        if "/" in first:
            for variant in first.split("/"):
                if variant != "VARIOS":
                    aliases.setdefault((variant, second, third), color)
    return aliases


_FERRO_PALETTE = (_with_compound_aliases(FERROBAMBA_COLORS), FERROBAMBA_INTRUSIVES)
_CHALCO_CHARCAS_PALETTE = (_with_compound_aliases(CHALCO_CHARCAS_COLORS), CHALCO_CHARCAS_INTRUSIVES)
_PROJECT_PALETTES = {
    "ferro": _FERRO_PALETTE,
    "ferrobamba": _FERRO_PALETTE,
    "frbb": _FERRO_PALETTE,
    "chalco": _CHALCO_CHARCAS_PALETTE,
    "chalcobamba": _CHALCO_CHARCAS_PALETTE,
    "chabb": _CHALCO_CHARCAS_PALETTE,
    "charcas": _CHALCO_CHARCAS_PALETTE,
}



def _token(value: str | None) -> str:
    return "/".join(part.strip() for part in (value or "").upper().translate(DASHES).split("/"))


def lithology_color(project: str | None, lito1: str | None, lito2: str | None, lito3: str | None) -> str | None:
    palette = _PROJECT_PALETTES.get((project or "").strip().casefold())
    first, second, third = map(_token, (lito1, lito2, lito3))
    if not palette or not all((first, second, third)):
        return None

    colors, intrusives = palette
    first_options = (first, "INTRUSIVO") if first in intrusives else (first,)
    for candidate in first_options:
        color = colors.get((candidate, second, third))
        if color:
            return color
        if third not in PLACEHOLDERS and (color := colors.get((candidate, second, "VARIOS"))):
            return color
    return None

