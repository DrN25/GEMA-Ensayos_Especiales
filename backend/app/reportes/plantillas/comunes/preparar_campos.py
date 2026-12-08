"""Prepare the common report fields using the Registro Maestro snapshot."""

from datetime import date
from decimal import Decimal, ROUND_HALF_UP


NOMBRES_PROYECTO = {
    "FRBB": "Ferro",
    "CHABB": "Chalco",
}
MESES = (
    "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
    "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
)


def _valor_maestro(corridas: list[dict], campo: str) -> str:
    valores = {}
    for corrida in corridas:
        if corrida[campo] is not None and (texto := str(corrida[campo]).strip()):
            valores.setdefault(texto.casefold(), texto)
    if len(valores) > 1:
        raise ValueError(f"Las filas del ensayo tienen distintos valores para {campo}. Revisa el Registro Maestro.")
    return next(iter(valores.values()), "")


def _decimal_finito(valor: object) -> Decimal | None:
    numero = Decimal(str(valor)) if valor is not None and str(valor).strip() else None
    return numero if numero is not None and numero.is_finite() else None


def _decimal_maestro(corridas: list[dict], campo: str) -> Decimal | None:
    return _decimal_finito(_valor_maestro(corridas, campo))


def _mediciones_etapas(corridas: list[dict], campo: str) -> list[Decimal]:
    return [valor for corrida in corridas if (valor := _decimal_finito(corrida[campo])) is not None]


def _medida(valor: Decimal | None) -> str:
    return f"{valor.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP):.2f}" if valor is not None else "—"


def preparar_campos(
    corridas: list[dict], tipo_ensayo: str, fecha_reporte: date, *, agrupa_etapas: bool = False,
) -> dict:
    proyecto = _valor_maestro(corridas, "proyecto")
    mes = _valor_maestro(corridas, "mes")
    anio = _valor_maestro(corridas, "anio")
    if mes.isdecimal() and len(mes) <= 2 and 1 <= int(mes) <= 12:
        mes = MESES[int(mes) - 1]
    fecha_ensayo = " ".join(part for part in (mes, anio) if part)

    ejes = (("Este", "este"), ("Norte", "norte"), ("Elev.", "elevacion"))
    coordenadas = "\n".join(f"{eje} {_medida(_decimal_maestro(corridas, campo))}" for eje, campo in ejes)
    litologias = (_valor_maestro(corridas, campo) for campo in ("lito1", "lito2", "lito3"))
    if agrupa_etapas:
        desde = min(_mediciones_etapas(corridas, "desde"), default=None)
        hasta = max(_mediciones_etapas(corridas, "hasta"), default=None)
        longitudes = _mediciones_etapas(corridas, "longitud_muestra")
    else:
        desde = _decimal_maestro(corridas, "desde")
        hasta = _decimal_maestro(corridas, "hasta")
        longitud = _decimal_maestro(corridas, "longitud_muestra")
        longitudes = [longitud] if longitud is not None else []

    profundidad = f"Desde {_medida(desde)} hasta {_medida(hasta)} m" if desde is not None or hasta is not None else ""
    longitud_muestra = ""
    if longitudes:
        menor, mayor = _medida(min(longitudes)), _medida(max(longitudes))
        longitud_muestra = f"{menor} m" if menor == mayor else f"{menor}–{mayor} m"

    return {
        "tipo_ensayo": tipo_ensayo,
        "datos": {
            "laboratorio": _valor_maestro(corridas, "laboratorio"),
            "proyecto": NOMBRES_PROYECTO.get(proyecto.upper(), proyecto),
            "campana": _valor_maestro(corridas, "campana"),
            "fecha_reporte": fecha_reporte.strftime("%d/%m/%Y"),
            "codigo_reporte": "",
        },
        "muestra": {
            "codigo": corridas[0]["codigo_muestra"],
            "sondaje": _valor_maestro(corridas, "sondaje"),
            "observaciones": _valor_maestro(corridas, "observacion"),
            "fecha_ensayo": fecha_ensayo,
            "coordenadas": coordenadas,
            "sector": _valor_maestro(corridas, "sectores"),
            "litologia": " / ".join(part for part in litologias if part),
            "profundidad": profundidad,
            "longitud_muestra": longitud_muestra,
        },
    }
