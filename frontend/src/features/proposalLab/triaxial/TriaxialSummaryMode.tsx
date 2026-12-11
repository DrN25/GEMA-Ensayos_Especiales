import { useMemo, useState } from 'react';
import type { RenderLaboratoryReport } from '../proposalReportData';
import { triaxialSummaryReport } from './triaxialReport';
import {
  CheckCircle2,
  CircleAlert,
  Download,
  FileSpreadsheet,
  FlaskConical,
  Plus,
  Save,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { ProposalField } from '../ProposalTable';
import { buttonClass, fieldClass, proposalNumber, sectionCardClass, sectionTitleClass } from '../proposalUtils';
import { TxMohrCirclesChart, TxSigma1Sigma3Chart } from './TriaxialCharts';
import {
  downloadCsvFile,
  downloadJsonFile,
  downloadWorkbookFile,
  emptyTxDirectSummaryRow,
  evaluateTxDirectSummary,
  EXAMPLE_TX_SUMMARY_REPORT,
  fitTxMohrCoulomb,
  guessColumnMapping,
  parseSpreadsheetFile,
  type RawTxDirectSummaryRow,
} from './triaxialMath';

export interface TxSummaryContextMeta {
  codigoMuestra: string;
  sondaje: string;
  proyecto: string;
  desde: string;
  hasta: string;
  litologia: string[];
  operador: string;
  fecha: string;
  laboratorio: string;
}

const TX_SUMMARY_IMPORT_COLS = ['probeta', 'sigma3_MPa', 'sigma1_MPa', 'incluir'] as const;

export default function TriaxialSummaryMode({ meta, renderReport }: {
  meta: TxSummaryContextMeta;
  renderReport: RenderLaboratoryReport;
}) {
  const [useExample, setUseExample] = useState(true);
  const [rows, setRows] = useState<RawTxDirectSummaryRow[]>(EXAMPLE_TX_SUMMARY_REPORT);
  const [importError, setImportError] = useState<string | null>(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [revisor, setRevisor] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  const switchMode = (example: boolean) => {
    setUseExample(example);
    setImportError(null);
    if (example) {
      setRows(EXAMPLE_TX_SUMMARY_REPORT);
    } else {
      setRows([emptyTxDirectSummaryRow(1)]);
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const map = guessColumnMapping(TX_SUMMARY_IMPORT_COLS, parsed.headers);
      const imported: RawTxDirectSummaryRow[] = parsed.rows.map((r, idx) => ({
        probeta: map.probeta ? r[map.probeta] : `TX-0${idx + 1}`,
        sigma3_MPa: map.sigma3_MPa ? r[map.sigma3_MPa] : '',
        sigma1_MPa: map.sigma1_MPa ? r[map.sigma1_MPa] : '',
        incluir: map.incluir
          ? !['false', '0', 'no', 'n'].includes(r[map.incluir].toLowerCase())
          : true,
      }));
      setUseExample(false);
      setRows(imported);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'No se pudo leer el archivo resumen.');
    }
  };

  const evalResult = useMemo(() => evaluateTxDirectSummary(rows), [rows]);
  const summaryRows = evalResult.rows;
  const fitResult = useMemo(() => fitTxMohrCoulomb(summaryRows), [summaryRows]);
  const fit = fitResult.fit;

  const warnings = useMemo(() => {
    const msgs: string[] = [];
    if (evalResult.error) msgs.push(evalResult.error);
    if (fitResult.error) msgs.push(fitResult.error);
    if (!evalResult.error && !fitResult.error && summaryRows.length > 0 && !fit) {
      msgs.push('Se requieren al menos tres confinamientos distintos y un ajuste físicamente admisible (k ≥ 1 y b ≥ 0).');
    }
    return msgs;
  }, [evalResult.error, fitResult.error, summaryRows.length, fit]);

  const paramColumns = ['c_MPa', 'phi_deg', 'k', 'b_MPa', 'r2', 'n'];
  const paramRow = fit
    ? {
        c_MPa: Number(fit.c.toFixed(6)),
        phi_deg: Number(fit.phi.toFixed(6)),
        k: Number(fit.k.toFixed(6)),
        b_MPa: Number(fit.b.toFixed(6)),
        r2: fit.r2 === null ? '' : Number(fit.r2.toFixed(6)),
        n: fit.n,
      }
    : null;

  const summaryColumns = ['probeta', 'sigma3_MPa', 'sigma1_MPa', 'q_MPa', 'incluir'];

  const exportJson = () => {
    downloadJsonFile(`Triaxial_resumen_${meta.codigoMuestra || 'simulacion'}.json`, {
      simulacion: true,
      modo: 'resumen_esfuerzos_MPa',
      demo: useExample,
      meta: { ...meta, revision: revisionNote, revisor, confirmado: confirmed },
      resumen: summaryRows,
      parametros: paramRow,
      alertas: warnings,
    });
  };

  const exportExcel = () => {
    const sheets: { name: string; columns: string[]; rows: Record<string, unknown>[] }[] = [
      {
        name: 'Resumen_TX',
        columns: summaryColumns,
        rows: summaryRows as unknown as Record<string, unknown>[],
      },
    ];
    if (paramRow) {
      sheets.push({
        name: 'Parametros_TX',
        columns: paramColumns,
        rows: [paramRow],
      });
    }
    downloadWorkbookFile(`resultados_resumen_TX_${meta.codigoMuestra || 'simulacion'}.xlsx`, sheets);
  };

  return (
    <div className="space-y-4">
      <section className={sectionCardClass}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-800/80 pb-3">
          <h5 className={sectionTitleClass}>Registro directo de esfuerzos de rotura (MPa)</h5>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={useExample}
              className={buttonClass + (useExample ? ' ring-1 ring-sky-500/40' : '')}
              onClick={() => switchMode(!useExample)}
            >
              <FlaskConical size={14} aria-hidden="true" />
              {useExample ? 'Ejemplo informe (3 probetas)' : 'Cargar ejemplo'}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() => downloadCsvFile('plantilla_resumen_TX.csv', [...TX_SUMMARY_IMPORT_COLS], [])}
            >
              <Download size={14} aria-hidden="true" /> Plantilla CSV
            </button>
            <label className={buttonClass + ' cursor-pointer'}>
              <Upload size={14} aria-hidden="true" /> Importar CSV/XLSX
              <input type="file" accept=".csv,.xlsx,.xls" className="sr-only" onChange={handleFileUpload} />
            </label>
          </div>
        </div>

        {importError && (
          <p role="alert" className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-400">
            <CircleAlert size={14} aria-hidden="true" /> {importError}
          </p>
        )}

        <div className="space-y-2">
          <div className="overflow-x-auto rounded-lg border border-navy-800 bg-navy-950">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-900 text-slate-400">
                <tr>
                  <th className="min-w-28 px-2.5 py-2">Probeta</th>
                  <th className="min-w-28 px-2 py-2">σ3 (MPa)</th>
                  <th className="min-w-28 px-2 py-2">σ1 (MPa)</th>
                  <th className="px-2.5 py-2 text-right">q = σ1 − σ3 (MPa)</th>
                  <th className="px-2 py-2 text-center">Incluir</th>
                  <th className="px-2 py-2">Acción</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  const s3 = proposalNumber(row.sigma3_MPa);
                  const s1 = proposalNumber(row.sigma1_MPa);
                  const qVal = s3 !== null && s1 !== null && s1 >= s3 ? s1 - s3 : null;
                  return (
                    <tr key={idx} className={'border-t border-navy-800 ' + (!row.incluir ? 'bg-red-500/10' : '')}>
                      <td className="px-1.5 py-1.5">
                        <input
                          aria-label={`Probeta fila ${idx + 1}`}
                          className={fieldClass + ' font-mono'}
                          value={row.probeta}
                          onChange={e => {
                            setUseExample(false);
                            setRows(prev => prev.map((it, i) => (i === idx ? { ...it, probeta: e.target.value } : it)));
                          }}
                        />
                      </td>
                      <td className="px-1.5 py-1.5">
                        <input
                          inputMode="decimal"
                          aria-label={`σ3 fila ${idx + 1}`}
                          className={fieldClass + ' text-right font-mono tabular-nums'}
                          value={row.sigma3_MPa}
                          onChange={e => {
                            const val = e.target.value.replace(',', '.');
                            setUseExample(false);
                            setRows(prev => prev.map((it, i) => (i === idx ? { ...it, sigma3_MPa: val } : it)));
                          }}
                        />
                      </td>
                      <td className="px-1.5 py-1.5">
                        <input
                          inputMode="decimal"
                          aria-label={`σ1 fila ${idx + 1}`}
                          className={fieldClass + ' text-right font-mono tabular-nums'}
                          value={row.sigma1_MPa}
                          onChange={e => {
                            const val = e.target.value.replace(',', '.');
                            setUseExample(false);
                            setRows(prev => prev.map((it, i) => (i === idx ? { ...it, sigma1_MPa: val } : it)));
                          }}
                        />
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono text-slate-300">
                        {qVal !== null ? qVal.toFixed(2) : '—'}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Incluir ${row.probeta || `fila ${idx + 1}`}`}
                          className="h-4 w-4 accent-sky-500"
                          checked={row.incluir}
                          onChange={e =>
                            setRows(prev => prev.map((it, i) => (i === idx ? { ...it, incluir: e.target.checked } : it)))
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <button
                          type="button"
                          disabled={rows.length <= 1}
                          aria-label={`Quitar probeta ${idx + 1}`}
                          className="rounded-md p-1.5 text-rose-400 hover:bg-rose-500/10 disabled:opacity-40"
                          onClick={() => {
                            setUseExample(false);
                            setRows(prev => prev.filter((_, i) => i !== idx));
                          }}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className={buttonClass}
            onClick={() => {
              setUseExample(false);
              setRows(prev => [...prev, emptyTxDirectSummaryRow(prev.length + 1)]);
            }}
          >
            <Plus size={14} aria-hidden="true" /> Agregar probeta
          </button>
        </div>
      </section>

      <section className={sectionCardClass}>
        <h5 className={sectionTitleClass}>Ajuste Mohr-Coulomb (plano σ1–σ3)</h5>
        {fit && (
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
              <dt className="text-xs text-slate-400">Cohesión aparente c</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-sky-700 dark:text-sky-300">{fit.c.toFixed(2)} MPa</dd>
            </div>
            <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
              <dt className="text-xs text-slate-400">Ángulo de fricción φ</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-sky-700 dark:text-sky-300">{fit.phi.toFixed(2)}°</dd>
            </div>
            <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
              <dt className="text-xs text-slate-400">R² ({fit.n} probetas)</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-slate-100">{fit.r2 === null ? '—' : fit.r2.toFixed(4)}</dd>
            </div>
            <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
              <dt className="text-xs text-slate-400">Recta σ1 = k·σ3 + b</dt>
              <dd className="mt-1 font-mono text-sm font-bold text-slate-100">
                k = {fit.k.toFixed(3)} · b = {fit.b.toFixed(2)} MPa
              </dd>
            </div>
          </dl>
        )}

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <TxMohrCirclesChart summaryRows={summaryRows} fit={fit} />
          <TxSigma1Sigma3Chart summaryRows={summaryRows} fit={fit} />
        </div>
      </section>

      <section className={sectionCardClass}>
        <h5 className={sectionTitleClass}>Control y exportación</h5>
        {warnings.length > 0 && (
          <ul className="space-y-1.5 text-xs">
            {warnings.map((w, i) => (
              <li
                key={i}
                className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300"
              >
                <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{w}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <ProposalField label="Observaciones y justificación de exclusiones">
            <textarea rows={2} maxLength={1000} className={fieldClass} value={revisionNote} onChange={e => setRevisionNote(e.target.value)} />
          </ProposalField>
          <ProposalField label="Responsable de revisión">
            <input maxLength={80} className={fieldClass} value={revisor} onChange={e => setRevisor(e.target.value)} />
          </ProposalField>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" className="h-4 w-4 accent-sky-500" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          He revisado esfuerzos, exclusiones y parámetros Mohr-Coulomb.
        </label>

        <div className="flex flex-wrap items-center gap-2 border-t border-navy-800 pt-3">
          <button
            type="button"
            className={buttonClass}
            disabled={summaryRows.length === 0}
            onClick={() =>
              downloadCsvFile(
                `Resumen_TX_${meta.codigoMuestra || 'simulacion'}.csv`,
                summaryColumns,
                summaryRows as unknown as Record<string, unknown>[],
              )
            }
          >
            <Download size={14} aria-hidden="true" /> Resumen CSV
          </button>
          {paramRow && (
            <button
              type="button"
              className={buttonClass}
              onClick={() =>
                downloadCsvFile(
                  `Parametros_TX_${meta.codigoMuestra || 'simulacion'}.csv`,
                  paramColumns,
                  [paramRow],
                )
              }
            >
              <Download size={14} aria-hidden="true" /> Parámetros CSV
            </button>
          )}
          <button type="button" className={buttonClass} disabled={summaryRows.length === 0} onClick={exportExcel}>
            <FileSpreadsheet size={14} aria-hidden="true" /> Excel (.xlsx)
          </button>
          <button type="button" className={buttonClass} disabled={summaryRows.length === 0} onClick={exportJson}>
            <CheckCircle2 size={14} aria-hidden="true" /> JSON
          </button>
          <button type="button" className={buttonClass} disabled>
            <Save size={14} aria-hidden="true" /> Guardar en base de datos
          </button>
        </div>
      </section>
      {renderReport(revisionNote, {
        sections: () => triaxialSummaryReport([
          ['Operador', meta.operador], ['Origen', useExample ? 'Ejemplo de informe' : 'Resumen capturado'],
          ['Error de importación', importError],
        ], rows, summaryRows, fit, warnings, [
          ['Responsable de revisión', revisor], ['Justificación', revisionNote], ['Revisión confirmada', confirmed],
        ]),
      })}
    </div>
  );
}
