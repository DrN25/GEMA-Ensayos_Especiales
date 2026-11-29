"""Type conversion for original measurements imported from Excel."""
import math
import re

from fastapi import HTTPException
from sqlalchemy import Float, Integer, String

from app.core.rules import calculate_derived_fields
from app.models import RegistroMaestro

_DECIMAL = re.compile(r"[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?", re.IGNORECASE)
_MIN_INT, _MAX_INT = -2147483648, 2147483647


def excel_value(raw, column_type):
    if raw is None or isinstance(raw, str) and not raw.strip():
        return None
    if isinstance(column_type, String) and type(raw) in (str, int, float):
        value = str(raw).strip()
        if column_type.length is not None and len(value) > column_type.length:
            raise ValueError(f"el texto supera el máximo de {column_type.length} caracteres")
        return value
    if isinstance(column_type, (Float, Integer)):
        if isinstance(raw, str):
            raw = raw.strip()
            if raw in ("-", "--"):
                return None
            if _DECIMAL.fullmatch(raw):
                raw = float(raw.replace(",", "."))
        if type(raw) not in (int, float) or not math.isfinite(raw):
            raise ValueError("se esperaba un número válido")
        if isinstance(column_type, Integer):
            if not _MIN_INT <= raw <= _MAX_INT or raw != int(raw):
                raise ValueError("se esperaba un entero dentro del rango de SQL Server")
            return int(raw)
        return float(raw)
    raise ValueError("el tipo del valor no corresponde a la columna")


def imported_measurements(payload):
    values = {}
    field = "idd"
    try:
        for column in RegistroMaestro.__table__.columns:
            field = column.name
            if field in payload:
                values[field] = excel_value(payload[field], column.type)
        field = "idd"
        if not values.get(field) or values[field] <= 0:
            raise ValueError("se esperaba un IDD positivo")
        if values.get("ucs_resistencia_calculada") is None:
            diameter, load = values.get("ucs_diametro"), values.get("ucs_carga_rotura")
            if diameter is not None and load is not None and diameter > 0 and load > 0:
                field = "ucs_resistencia_calculada"
                ucs = calculate_derived_fields({"ucs_diametro": diameter, "ucs_carga_rotura": load})
                calculated = ucs.get(field)
                if calculated is not None and math.isfinite(calculated):
                    values[field] = calculated
    except (ValueError, OverflowError, ZeroDivisionError) as error:
        row = payload.get("_excelRowNumber")
        location = f"Fila {row}" if type(row) is int and row > 0 else "Importación de Excel"
        raise HTTPException(422, f"{location}, campo {field}: {error}.") from error
    return values


def same_import_identity(existing, incoming):
    def pair(values):
        return tuple((values.get(field) or "").strip().upper() for field in ("sondaje", "codigo_muestra"))

    return pair(incoming) == pair({"sondaje": existing.sondaje, "codigo_muestra": existing.codigo_muestra})
