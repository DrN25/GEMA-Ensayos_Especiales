"""Assay identity shared by summaries, reviews, verification, and reports."""

from sqlalchemy import case, func, literal_column
from sqlalchemy.orm import Session


ASSAY_SERIES = {
    "determinación de constantes elásticas": "CE",
    "constantes elásticas": "CE",
    "ce": "CE",
    "compresión uniaxial": "UCS",
    "ucs": "UCS",
    "compresión triaxial": "TX",
    "tx": "TX",
    "corte directo": "CD",
    "cd": "CD",
    "tracción indirecta": "TI",
    "ti": "TI",
    "tr": "TI",
    "propiedades físicas": "PF",
    "propiedades fisicas": "PF",
    "pf": "PF",
}

# This sample has two distinct assays. The final 1 identifies a row of A or B.
TRIAXIAL_SAMPLE_EXCEPTIONS = {
    "FEGT21-006-TX-M3A": "FEGT21-006-TX-M3A",
    "FEGT21-006-TX-M3A1": "FEGT21-006-TX-M3A",
    "FEGT21-006-TX-M3B": "FEGT21-006-TX-M3B",
    "FEGT21-006-TX-M3B1": "FEGT21-006-TX-M3B",
}


def nonblank_text(column):
    return func.nullif(func.ltrim(func.rtrim(column)), literal_column("''"))


def classified_assay_type(kind):
    label = func.lower(kind)
    return case(ASSAY_SERIES, value=label, else_=label)


def assay_sample_key(db: Session, code, kind):
    trimmed = func.rtrim(code)
    if db.get_bind().dialect.name == "mssql":
        length = func.len(trimmed)
        reversed_code = func.reverse(func.coalesce(trimmed, ""))
        after_letter = func.substring(reversed_code, 2, func.len(reversed_code)).collate("Latin1_General_100_BIN2")
        first_non_digit = func.patindex("%[^0-9]%", after_letter)
        # The reversed sample number must be followed immediately by the reversed TX/TRX marker.
        marker_start = func.upper(func.substring(after_letter, first_non_digit, 5))
        long_marker = func.upper(func.substring(after_letter, first_non_digit, 6))
        final_ascii = func.unicode(func.substring(reversed_code, 1, 1))
        has_stage = (
            (final_ascii.between(65, 90) | final_ascii.between(97, 122))
            & (first_non_digit > 1)
            & ((marker_start == "M-XT-") | (long_marker == "M-XRT-"))
        )
        base = func.substring(trimmed, 1, case((length > 0, length - 1), else_=0))
    else:
        has_stage = trimmed.regexp_match(r"(?i:-(?:TX|TRX)-M)[0-9]+[A-Za-z]\Z")
        base = func.substr(trimmed, 1, func.length(trimmed) - 1)

    triaxial_types = tuple(name for name, series in ASSAY_SERIES.items() if series == "TX")
    triaxial_key = case(
        TRIAXIAL_SAMPLE_EXCEPTIONS,
        value=func.upper(func.ltrim(trimmed)),
        else_=case((has_stage, base), else_=code),
    )
    return case((func.lower(kind).in_(triaxial_types), triaxial_key), else_=code)
