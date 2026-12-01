"""Turn a base workbook into one review summary and one temporary export."""

import json
from collections import Counter, defaultdict
from contextlib import ExitStack, closing
from pathlib import Path

from . import catalog, rules
from .export import write_report
from .workbook import InputError, read_records


def label(value):
    return rules.cleaned(value)[:200]


def evidence(sheet, physical_row, record):
    return (sheet, physical_row, *map(label, (record.get(key) for key in (
        "idd", "sondaje", "codigo_muestra", "tipo_ensayo", "anio", "laboratorio", "proyecto",
    ))))


def stage_context(stage):
    values = {"Esfuerzo 1 (MPa)": stage.x, "Esfuerzo 2 (MPa)": stage.y}
    if stage.ref[5] and rules.kind_of(stage.ref[5]) == "CD":
        values = dict(zip(("σn (MPa)", "τ (MPa)", "Área (cm²)", "c (MPa)", "φ (°)"), (stage.x, stage.y, *stage.params)))
    elif stage.ref[5]:
        values = dict(zip(("σ3 (MPa)", "σ1 (MPa)", "Resistencia (MPa)", "mi", "c (MPa)", "φ (°)"),
                          (stage.x, stage.y, *stage.params)))
    return rules.describe(**values)


class Review:
    def __init__(self, workspace: Path, files: ExitStack):
        self.workspace = workspace
        self.files = files
        self.streams = {}
        self.counts = defaultdict(Counter)
        self.findings = 0
        self.detail_rows = 0
        self.affected = set()
        self.by_type = Counter()
        self.essays = set()
        self.groups = defaultdict(list)
        self.unidentified = Counter()

    def observe(self, check, reference=None, stages=None):
        self.counts[check.code][check.outcome] += 1
        if check.outcome not in ("Alerta", "Advertencia"):
            return

        self.findings += 1
        if check.code not in self.streams:
            self.streams[check.code] = self.files.enter_context(
                (self.workspace / f"{check.code}.jsonl").open("w", encoding="utf-8")
            )
        rows = ((stage.ref, stage_context(stage)) for stage in stages) if stages is not None else ((reference, ""),)
        for ref, context in rows:
            self.affected.add(ref[1])
            self.detail_rows += 1
            self.streams[check.code].write(json.dumps([
                self.findings, check.code, check.outcome, *ref, check.seen[:2000], context, check.note,
            ], ensure_ascii=False, separators=(",", ":")) + "\n")

    def row(self, project, sheet, index, record):
        kind = rules.kind_of(record.get("tipo_ensayo"))
        ident = rules.assay_identity(rules.normal_code(record.get("sondaje")), rules.normal_code(record.get("codigo_muestra")), kind)
        ref = evidence(sheet, index, record)
        self.by_type[rules.TYPE_NAMES.get(kind, "Sin tipo reconocido")] += 1
        for check in rules.row_checks(record, project, kind, ident):
            self.observe(check, reference=ref)
        lab = rules.folded(record.get("laboratorio"))
        year = rules.essay_year(record.get("anio"))
        if ident and lab and len(lab) <= 120 and year:
            # A canonical code already contains its normalized borehole. Keep the two UCS families distinct.
            key = (kind, year, lab, ident[0])
            self.essays.add(key)
            if kind in ("CD", "TX"):
                self.groups[key].append(rules.stage_for(record, ref, kind, ident[1]))
        elif kind in ("CD", "TX"):
            self.unidentified[kind] += 1

    def finish(self):
        for kind, codes in (("CD", rules.CD_GROUP), ("TX", rules.TX_GROUP)):
            for code in codes:
                self.counts[code]["pending"] += self.unidentified[kind]
        for (kind, _, _, _), stages in self.groups.items():
            checks = rules.direct_shear(stages) if kind == "CD" else rules.triaxial(stages)
            for check in checks:
                self.observe(check, stages=stages)
        self.groups.clear()

    def summary(self, project, filename, sheet, rows):
        controls = []
        for code, control in rules.CONTROLS.items():
            counts = self.counts[code]
            alerts, warnings = counts["Alerta"], counts["Advertencia"]
            evaluated = counts["ok"] + alerts + warnings
            if alerts or warnings:
                status = "Con hallazgos"
            elif counts["pending"]:
                status = "No evaluable" if not evaluated else "Evaluación parcial"
            else:
                status = "Conforme" if evaluated else "No aplica"
            controls.append({
                "id": code, "category": rules.GROUPS[code.split("-")[0]], "title": control.title,
                "criterion": control.criterion, "unit": control.unit, "evaluated": evaluated,
                "pending": counts["pending"], "alerts": alerts, "warnings": warnings,
                "findings": alerts + warnings, "status": status,
            })
        return {
            "project": project, "project_name": catalog.PROJECT_NAMES[project], "filename": filename[:255], "source_sheet": sheet,
            "rules_version": rules.VERSION, "catalog_version": catalog.VERSION,
            "rows": rows, "affected_rows": len(self.affected), "assays": len(self.essays),
            "findings": self.findings, "alerts": sum(item["alerts"] for item in controls),
            "warnings": sum(item["warnings"] for item in controls), "detail_rows": self.detail_rows,
            "by_type": [{"name": name, "rows": total} for name, total in self.by_type.most_common()],
            "controls": controls,
        }


def review_workbook(source, output, project, filename, update):
    rows, invalid_count, confirmed = 0, 0, 0
    examples = []
    with ExitStack() as files:
        review = Review(output.parent, files)
        update("validando", 0)
        with closing(read_records(source)) as records:
            for sheet, index, record in records:
                rows += 1
                value = rules.cleaned(record.get("proyecto"))
                recognized = catalog.PROJECT_ALIASES.get(value.upper())
                if value and recognized != project:
                    invalid_count += 1
                    if len(examples) < 8:
                        examples.append(f"{index} ({value[:60]})")
                else:
                    confirmed += recognized == project
                    review.row(project, sheet, index, record)
                if rows % 500 == 0:
                    update("validando", rows)
        if invalid_count:
            raise InputError(
                f"Se encontraron {invalid_count} filas de proyecto incompatible o no reconocido en «{sheet}». "
                f"Proyecto seleccionado: {catalog.PROJECT_NAMES[project]}. Filas: {', '.join(examples)}."
            )
        if not confirmed:
            raise InputError(f"La columna Proyecto de «{sheet}» está vacía. Completa el proyecto antes de revisar.")
        update("agrupando", rows)
        review.finish()
        summary = review.summary(project, filename, sheet, rows)

    update("generando", rows)
    write_report(output, summary)
    return summary
