"""Read the base workbook independently of the import and formula-template flows."""

import re
from xml.etree.ElementTree import ParseError
from zipfile import BadZipFile, ZipFile

from openpyxl import load_workbook
from openpyxl.utils.exceptions import InvalidFileException

from app.config.columns_config import COLUMNS_CONFIG

from .rules import cleaned, folded

MAX_FILE_BYTES = 25 * 1024**2
MAX_ROWS = 25_000
MAX_SCAN_ROWS = 100_000
MAX_COLUMNS = 80
MAX_SHEETS = 24
MAX_EXPANDED_BYTES = 160 * 1024**2
MAX_MEMBER_BYTES = {"xl/sharedStrings.xml": 8 * 1024**2, "xl/styles.xml": 4 * 1024**2}
REQUIRED = {
    "sondaje", "codigo_muestra", "laboratorio", "anio", "proyecto", "desde",
    "hasta", "longitud_muestra", "lito1", "lito2", "lito3", "tipo_ensayo",
}
ALIASES = {
    "id": "idd", "roturaucs": "ucs_rotura", "roturaux": "ucs_rotura", "roturatx": "triaxial_rotura",
    "cdcohesionmpa": "corte_cohesion_mpa", "cdangfriccion": "corte_angulo_friccion",
    "cdangulofriccion": "corte_angulo_friccion", "txcohesionmpa": "triaxial_cohesion_mpa",
    "txangfriccion": "triaxial_angulo_friccion", "txangulofriccion": "triaxial_angulo_friccion",
}


class InputError(ValueError):
    pass


def heading(value):
    return re.sub(r"[^a-z0-9]", "", folded(value))


FIELDS = {col["db_name"]: col for col in COLUMNS_CONFIG}
NAMED = {**{heading(key): key for key in FIELDS}, **ALIASES}
LABELS = {}
for field, definition in FIELDS.items():
    LABELS.setdefault(heading(definition["excel_name"]), []).append(field)


def inspect_archive(path):
    with ZipFile(path) as archive:
        members = archive.infolist()
        names = [member.filename for member in members]
        if len(members) > 1000 or len(names) != len(set(names)):
            raise InputError("El Excel contiene demasiados componentes o tiene una estructura duplicada.")
        if sum(member.file_size for member in members) > MAX_EXPANDED_BYTES:
            raise InputError("El contenido descomprimido del Excel supera el límite de revisión.")
        if any(member.file_size > MAX_MEMBER_BYTES.get(member.filename, MAX_EXPANDED_BYTES) for member in members):
            raise InputError("La tabla de textos o de estilos del Excel supera el límite de revisión.")


def header_mapping(values):
    mapped, duplicate, previous_module = {}, set(), None
    for index, value in enumerate(values):
        label = heading(value)
        candidates = [NAMED[label]] if label in NAMED else LABELS.get(label, [])
        field = candidates[0] if len(candidates) == 1 else next(
            (key for key in candidates if FIELDS[key]["module"] == previous_module), None
        )
        if field is None:
            continue
        previous_module = FIELDS[field]["module"]
        if field in mapped:
            duplicate.add(field)
        else:
            mapped[field] = index
    return mapped, duplicate


def locate_data(workbook):
    matches, best = [], {}
    if len(workbook.worksheets) > MAX_SHEETS:
        raise InputError(f"El archivo supera el límite de {MAX_SHEETS} hojas.")
    for sheet in workbook.worksheets:
        sheet.reset_dimensions()
        for row, values in enumerate(sheet.iter_rows(max_row=15, max_col=MAX_COLUMNS, values_only=True), 1):
            fields, duplicate = header_mapping(values)
            if len(fields.keys() & REQUIRED) > len(best.keys() & REQUIRED):
                best = fields
            if REQUIRED <= fields.keys():
                if duplicate:
                    names = ", ".join(FIELDS[key]["excel_name"] for key in sorted(duplicate))
                    raise InputError(f"La hoja «{sheet.title}» tiene encabezados duplicados: {names}.")
                matches.append((sheet, row, fields))
                break
    if len(matches) != 1:
        if matches:
            raise InputError("Se encontró más de una hoja con el formato base. Deja una sola hoja de datos.")
        missing = ", ".join(FIELDS[key]["excel_name"] for key in sorted(REQUIRED - best.keys()))
        raise InputError(f"No se encontró una cabecera válida de Ensayos Especiales. Faltan: {missing}.")
    return matches[0]


def read_records(path):
    """Yield source coordinates and cached values. Never evaluate workbook formulas."""
    try:
        inspect_archive(path)
        with path.open("rb") as stream:
            workbook = load_workbook(stream, read_only=True, data_only=True, keep_links=False)
            try:
                sheet, header, mapping = locate_data(workbook)
                count = 0
                width = max(mapping.values()) + 1
                for index, values in enumerate(sheet.iter_rows(min_row=header + 1, max_col=width, values_only=True), header + 1):
                    if index > MAX_SCAN_ROWS:
                        raise InputError(f"La hoja supera el límite de {MAX_SCAN_ROWS:,} filas de origen.")
                    record = {key: values[col] for key, col in mapping.items()}
                    if not any(cleaned(value) for value in record.values()):
                        continue
                    count += 1
                    if count > MAX_ROWS:
                        raise InputError(f"El archivo supera el límite de {MAX_ROWS:,} registros.")
                    yield sheet.title, index, record
                if count == 0:
                    raise InputError("El Excel contiene la cabecera, pero no tiene registros.")
            finally:
                workbook.close()
    except InputError:
        raise
    except (BadZipFile, InvalidFileException, ParseError, KeyError, IndexError, ValueError, OSError) as error:
        raise InputError("No se pudo leer un libro .xlsx válido. Verifica el archivo y su formato.") from error
