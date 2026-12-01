"""Build the fixed and per-control sheets from the same counters and evidence."""

import json
import re
from textwrap import wrap

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.cell.cell import ILLEGAL_CHARACTERS_RE
from openpyxl.chart import BarChart, Reference
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter, quote_sheetname
from openpyxl.worksheet.hyperlink import Hyperlink

from .guidance import EXPLANATIONS

DASHBOARD = "Dashboard Ejecutivo"
CATALOG = "Catálogo de errores"
DETAIL = "Detalle de Incidencias"
NAVY = "12325A"
BLUE = "105EAA"
TEXT = "173553"
WHITE = "FFFFFF"
TINT = "EAF2FC"
SEVERITY = {"Alerta": ("FBE3E4", "9C232E"), "Advertencia": ("FFF0D4", "804510")}
STATE = {
    "Con hallazgos": SEVERITY["Advertencia"], "Conforme": ("E0F5EC", "15573D"),
    "No evaluable": ("F2ECFC", "51347D"), "Evaluación parcial": ("F2ECFC", "51347D"),
    "No aplica": ("EFF3F7", "4C6077"),
}
DETAIL_HEADERS = (
    "Hallazgo", "Control", "Gravedad", "Hoja origen", "Fila Excel", "IDD", "Sondaje", "Código de muestra",
    "Tipo de ensayo", "Año", "Laboratorio", "Proyecto", "Valor observado",
    "Datos de la etapa", "Motivo", "Criterio esperado",
)
DETAIL_WIDTHS = (14, 15, 16, 22, 13, 13, 20, 30, 33, 12, 23, 18, 57, 57, 52, 66)
CATALOG_HEADERS = (
    "Control", "Categoría", "Punto de control", "Método, fórmula y datos requeridos", "Unidad", "Evaluados", "No evaluables",
    "Alertas", "Advertencias", "Total", "Estado", "Detalle",
)


def sheet_name(control):
    title = re.sub(r"[\[\]:*?/\\]", "", control["title"])
    return f'{control["id"]} {title}'[:31].rstrip().rstrip("'")


def cell(sheet, value, *, fg=TEXT, bg=None, bold=False, size=11, wrap=False, link=None):
    if isinstance(value, str):
        value = ILLEGAL_CHARACTERS_RE.sub("", value)[:32767]
    result = WriteOnlyCell(sheet, value=value)
    if isinstance(value, str):
        result.data_type = "s"
    result.font = Font(name="Calibri", color=fg, bold=bold, size=size, underline="single" if link else None)
    if bg:
        result.fill = PatternFill("solid", fgColor=bg)
    if wrap:
        result.alignment = Alignment(vertical="top", wrap_text=True)
    if link:
        result.hyperlink = Hyperlink(ref="A1", location=f"{quote_sheetname(link)}!A1", display=value)
    return result


def setup(sheet, widths, freeze=None):
    sheet.sheet_view.showGridLines = False
    sheet.freeze_panes = freeze
    for index, width in enumerate(widths, 1):
        sheet.column_dimensions[get_column_letter(index)].width = width


def band(sheet, title, columns, color=NAVY):
    sheet.append([cell(sheet, title if index == 0 else "", fg=WHITE, bg=color, bold=True, size=14)
                  for index in range(columns)])


def header(sheet, labels):
    sheet.append([cell(sheet, name, fg=WHITE, bg=BLUE, bold=True, wrap=True) for name in labels])


def filters(sheet, start, rows, width):
    sheet.auto_filter.ref = f"A{start}:{get_column_letter(width)}{start + rows}"


def dashboard(sheet, summary):
    setup(sheet, (29, 35, 25, 24, 24, 26, 26, 20))
    band(sheet, "CARGA PARA REVISIÓN · ENSAYOS ESPECIALES", 8)
    sheet.row_dimensions[1].height = 26
    sheet.append([cell(sheet, "Proyecto", bold=True), cell(sheet, summary["project_name"])])
    sheet.append([cell(sheet, "Archivo revisado", bold=True), cell(sheet, summary["filename"])])
    sheet.append([cell(sheet, "Hoja de origen", bold=True), cell(sheet, summary["source_sheet"])])
    sheet.append([cell(sheet, "Versiones", bold=True),
                  cell(sheet, f'Reglas {summary["rules_version"]} · Catálogo {summary["catalog_version"]}')])
    sheet.append([])
    header(sheet, ("Filas revisadas", "Ensayos identificados", "Filas afectadas", "Alertas", "Advertencias", "Hallazgos"))
    sheet.append([cell(sheet, summary[key], bold=True, size=18, bg=TINT)
                  for key in ("rows", "assays", "affected_rows", "alerts", "warnings", "findings")])
    sheet.append([])
    sheet.append([cell(sheet, "Abrir catálogo", fg=BLUE, bold=True, link=CATALOG),
                  cell(sheet, "Abrir detalle consolidado", fg=BLUE, bold=True, link=DETAIL)])
    sheet.append([])
    sheet.append([cell(sheet, "Filas por tipo de ensayo", bold=True)])
    header(sheet, ("Tipo de ensayo", "Filas"))
    for item in summary["by_type"]:
        sheet.append([cell(sheet, item["name"]), cell(sheet, item["rows"])])
    sheet.append([])
    sheet.append([cell(sheet, "Controles con más hallazgos", bold=True)])
    top = sorted((c for c in summary["controls"] if c["findings"]), key=lambda c: (-c["findings"], c["id"]))[:8]
    first = 16 + len(summary["by_type"])
    if not top:
        sheet.append([cell(sheet, "La revisión terminó sin alertas ni advertencias.")])
        return
    header(sheet, ("Control", "Alertas", "Advertencias"))
    for item in top:
        sheet.append([cell(sheet, item["id"] + " · " + item["title"]), cell(sheet, item["alerts"]),
                      cell(sheet, item["warnings"])])
    end = first + len(top)
    chart = BarChart()
    chart.type = "bar"
    chart.grouping = "stacked"
    chart.overlap = 100
    chart.title = "Hallazgos por control"
    chart.width = 25
    chart.height = 12
    chart.x_axis.title = "Hallazgos"
    chart.add_data(Reference(sheet, min_col=2, max_col=3, min_row=first, max_row=end), titles_from_data=True)
    chart.set_categories(Reference(sheet, min_col=1, min_row=first + 1, max_row=end))
    for series, color in zip(chart.series, ("D54856", "D68D2A")):
        series.graphicalProperties.solidFill = color
        series.graphicalProperties.line.noFill = True
    sheet.add_chart(chart, "D12")


def catalogue(sheet, controls, dynamic):
    setup(sheet, (12, 21, 29, 82, 11, 12, 14, 10, 14, 9, 20, 21), "B5")
    sheet.merged_cells.add("A3:H3")
    band(sheet, CATALOG.upper(), len(CATALOG_HEADERS))
    sheet.append([cell(sheet, "Volver al dashboard", fg=BLUE, bold=True, link=DASHBOARD)])
    sheet.append([cell(sheet, "Evaluados = conformes + alertas + advertencias. Los no evaluables se cuentan aparte.",
                       fg=TEXT, bg=TINT, wrap=True)])
    sheet.row_dimensions[3].height = 22
    sheet.row_dimensions[4].height = 31
    header(sheet, CATALOG_HEADERS)
    columns = ("id", "category", "title", "criterion", "unit", "evaluated",
               "pending", "alerts", "warnings", "findings")
    for index, control in enumerate(controls, 5):
        explanation = EXPLANATIONS[control["id"]]
        method = explanation.method + "\nDatos faltantes y excepciones. " + explanation.incomplete
        lines = sum(max(1, len(wrap(paragraph, width=74))) for paragraph in method.splitlines())
        sheet.row_dimensions[index].height = 14 * lines + 12
        status = control["status"]
        bg, fg = STATE[status]
        row = [cell(sheet, method if field == "criterion" else control[field],
                    wrap=field in ("title", "criterion"), bold=field in ("id", "findings"))
               for field in columns]
        row.append(cell(sheet, status, fg=fg, bg=bg, bold=True))
        row.append(cell(sheet, "Ver hallazgos", fg=BLUE, bold=True, link=dynamic[control["id"]]) if control["findings"] else None)
        sheet.append(row)
    filters(sheet, 4, len(controls), len(CATALOG_HEADERS))


def detail_start(sheet, title, subtitle):
    setup(sheet, DETAIL_WIDTHS, "H6")
    band(sheet, title, len(DETAIL_HEADERS))
    sheet.append([cell(sheet, "Volver al catálogo", fg=BLUE, bold=True, link=CATALOG)])
    sheet.append([cell(sheet, subtitle, bold=True)])
    sheet.append([])
    header(sheet, DETAIL_HEADERS)


def append_detail(sheet, values, criterion):
    cells = list(values)
    severity = cells[2]
    bg, fg = SEVERITY[severity]
    # Only the severity cell requires a style on the high-volume sheets.
    cells[2] = cell(sheet, severity, fg=fg, bg=bg, bold=True)
    cells.append(criterion)
    for index, value in enumerate(cells):
        if isinstance(value, str):
            # Treat workbook input as text, including values beginning with "=" or Excel error tokens.
            safe = WriteOnlyCell(sheet, value=ILLEGAL_CHARACTERS_RE.sub("", value)[:32767])
            safe.data_type = "s"
            cells[index] = safe
    sheet.append(cells)


def write_report(path, summary):
    workbook = Workbook(write_only=True)
    try:
        controls = summary["controls"]
        dynamic = {c["id"]: sheet_name(c) for c in controls if c["findings"]}
        dashboard(workbook.create_sheet(DASHBOARD), summary)
        catalogue(workbook.create_sheet(CATALOG), controls, dynamic)
        detail = workbook.create_sheet(DETAIL)
        detail_start(detail, DETAIL.upper(), "Un hallazgo por ensayo puede aparecer en varias filas de evidencia.")
        total = 0
        for control in controls:
            code = control["id"]
            if code not in dynamic:
                continue
            sheet = workbook.create_sheet(dynamic[code])
            detail_start(sheet, code + " · " + control["title"], control["criterion"])
            rows = 0
            with (path.parent / f"{code}.jsonl").open(encoding="utf-8") as stream:
                for line in stream:
                    values = json.loads(line)
                    append_detail(detail, values, control["criterion"])
                    append_detail(sheet, values, control["criterion"])
                    rows += 1
            filters(sheet, 5, rows, len(DETAIL_HEADERS))
            sheet.close()
            total += rows
        filters(detail, 5, total, len(DETAIL_HEADERS))
        workbook.save(path)
    finally:
        workbook.close()
