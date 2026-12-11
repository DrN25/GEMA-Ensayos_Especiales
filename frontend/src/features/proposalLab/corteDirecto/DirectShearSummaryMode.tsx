import { useMemo, useState } from 'react';
import type { RenderLaboratoryReport } from '../proposalReportData';
import { directShearSummaryReport } from './directShearReport';
import { CircleAlert, Download, FileSpreadsheet, FlaskConical, Plus, Trash2, Upload } from 'lucide-react';
import { CD_STRENGTH_CONDITION_OPTIONS } from '../catalogs';
import { ProposalField } from '../ProposalTable';
import { buttonClass, fieldClass, sectionCardClass, sectionTitleClass } from '../proposalUtils';
import { MohrCoulombChart, type MohrPointItem } from './DirectShearCharts';
import {
  downloadCsvFile,
  downloadJsonFile,
  downloadWorkbookFile,
  emptySummaryRow,
  evaluateSummaryStages,
  EXAMPLE_SUMMARY_REPORT,
  guessColumnMapping,
  parseSpreadsheetFile,
  SUMMARY_COLUMNS,
  type RawSummaryStageRow,
} from './directShearMath';

export interface SummaryContextMeta {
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

export default function DirectShearSummaryMode({ meta, renderReport }: {
  meta: SummaryContextMeta;
  renderReport: RenderLaboratoryReport;
}) {
  const [useExample, setUseExample] = useState(true);
  const [rows, setRows] = useState<RawSummaryStageRow[]>(EXAMPLE_SUMMARY_REPORT);
  const [condition, setCondition] = useState<string>('No identificada');
  const [refC, setRefC] = useState('0.3');
  const [refPhi, setRefPhi] = useState('29.4');
  const [tolC, setTolC] = useState('0.05');
  const [tolPhi, setTolPhi] = useState('1.0');
  const [importError, setImportError] = useState<string | null>(null);
  const [revisionNote, setRevisionNote] = useState('');
  const [revisor, setRevisor] = useState('');
  const [confirmed, setConfirmed] = useState(false);

  const switchMode = (example: boolean) => {
    setUseExample(example);
    setImportError(null);
    if (example) {
      setRows(EXAMPLE_SUMMARY_REPORT);
      setCondition('No identificada');
      setRefC('0.3');
      setRefPhi('29.4');
    } else {
      setRows([emptySummaryRow('1')]);
      setRefC('');
      setRefPhi('');
    }
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const map = guessColumnMapping(SUMMARY_COLUMNS, parsed.headers);
      const imported: RawSummaryStageRow[] = parsed.rows.map((r, idx) => ({
        etapa: map.etapa ? r[map.etapa] : String(idx + 1),
        diametro_cm: map.diametro_cm ? r[map.diametro_cm] : '',
        altura_cm: map.altura_cm ? r[map.altura_cm] : '',
        area_cm2: map.area_cm2 ? r[map.area_cm2] : '',
        velocidad_mm_min: map.velocidad_mm_min ? r[map.velocidad_mm_min] : '',
        sigma_MPa: map.sigma_MPa ? r[map.sigma_MPa] : '',
        tau_MPa: map.tau_MPa ? r[map.tau_MPa] : '',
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

  const evalResult = useMemo(
    () => evaluateSummaryStages(rows, condition, refC, refPhi, tolC, tolPhi, useExample),
    [rows, condition, refC, refPhi, tolC, tolPhi, useExample],
  );

  const mohrPoints: MohrPointItem[] = useMemo(
    () =>
      evalResult.rows
        .filter(r => r.sigma_MPa !== null && r.tau_MPa !== null)
        .map(r => ({
          etapa: r.etapa ?? '?',
          sigma: r.sigma_MPa as number,
          tau: r.tau_MPa as number,
          series: 'pico' as const,
          included: r.incluir,
        })),
    [evalResult.rows],
  );

  const payload = {
    modo: 'resumen_esfuerzos_MPa',
    demo: useExample,
    meta: { ...meta, revision: revisionNote, revisor, confirmado: confirmed },
    condicion: condition,
    etapas: evalResult.rows,
    ajuste: evalResult.fit,
    alertas: evalResult.alerts,
    comparacion: evalResult.comparison,
  };

  return (
    <div className="space-y-4">
      <section className={sectionCardClass}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-800/80 pb-3">
          <h5 className="text-xs font-bold uppercase tracking-wider text-slate-300">
            Registro directo de esfuerzos (MPa)
          </h5>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={useExample}
              className={buttonClass + (useExample ? ' ring-1 ring-sky-500/40' : '')}
              onClick={() => switchMode(!useExample)}
            >
              <FlaskConical size={14} aria-hidden="true" />
              {useExample ? 'Ejemplo FEGT21-004-CD-M1' : 'Cargar ejemplo'}
            </button>
            <button
              type="button"
              className={buttonClass}
              onClick={() => downloadCsvFile('plantilla_resumen_CD.csv', SUMMARY_COLUMNS, [])}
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

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <ProposalField label="Condición de resistencia">
            <select className={fieldClass} value={condition} onChange={e => setCondition(e.target.value)}>
              {CD_STRENGTH_CONDITION_OPTIONS.map(opt => (
                <option key={opt} value={opt}>{opt}</option>
              ))}
            </select>
          </ProposalField>
          <ProposalField label="Cohesión reportada (MPa)">
            <input className={fieldClass + ' text-right tabular-nums'} inputMode="decimal" value={refC} onChange={e => setRefC(e.target.value.replace(',', '.'))} />
          </ProposalField>
          <ProposalField label="Fricción reportada (°)">
            <input className={fieldClass + ' text-right tabular-nums'} inputMode="decimal" value={refPhi} onChange={e => setRefPhi(e.target.value.replace(',', '.'))} />
          </ProposalField>
          <ProposalField label="Tolerancia c (MPa)">
            <input className={fieldClass + ' text-right tabular-nums'} inputMode="decimal" value={tolC} onChange={e => setTolC(e.target.value.replace(',', '.'))} />
          </ProposalField>
          <ProposalField label="Tolerancia φ (°)">
            <input className={fieldClass + ' text-right tabular-nums'} inputMode="decimal" value={tolPhi} onChange={e => setTolPhi(e.target.value.replace(',', '.'))} />
          </ProposalField>
        </div>

        <div className="space-y-2">
          <div className="overflow-x-auto rounded-lg border border-navy-800 bg-navy-950">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-900 text-slate-400">
                <tr>
                  <th className="px-2.5 py-2">Etapa</th>
                  <th className="min-w-24 px-2 py-2">Diám. (cm)</th>
                  <th className="min-w-24 px-2 py-2">Alt. (cm)</th>
                  <th className="min-w-24 px-2 py-2">Área (cm²)</th>
                  <th className="min-w-24 px-2 py-2">Vel. (mm/min)</th>
                  <th className="min-w-24 px-2 py-2">σn (MPa)</th>
                  <th className="min-w-24 px-2 py-2">τ (MPa)</th>
                  <th className="px-2 py-2 text-center">Incluir</th>
                  <th className="px-2 py-2 text-right">L/D</th>
                  <th className="px-2 py-2 text-right">Dif. área (%)</th>
                  <th className="px-2 py-2">Acción</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => {
                  const ev = evalResult.rows[idx];
                  return (
                    <tr key={idx} className={'border-t border-navy-800 ' + (!row.incluir ? 'bg-red-500/10' : '')}>
                      {(['etapa', 'diametro_cm', 'altura_cm', 'area_cm2', 'velocidad_mm_min', 'sigma_MPa', 'tau_MPa'] as const).map(key => (
                        <td key={key} className="px-1.5 py-1.5">
                          <input
                            inputMode="decimal"
                            aria-label={`${key} fila ${idx + 1}`}
                            className={fieldClass + ' text-right tabular-nums'}
                            value={row[key]}
                            onChange={e => {
                              const val = e.target.value.replace(',', '.');
                              setUseExample(false);
                              setRows(prev => prev.map((it, i) => (i === idx ? { ...it, [key]: val } : it)));
                            }}
                          />
                        </td>
                      ))}
                      <td className="px-2 py-1.5 text-center">
                        <input
                          type="checkbox"
                          aria-label={`Incluir etapa ${row.etapa || idx + 1}`}
                          className="h-4 w-4 accent-sky-500"
                          checked={row.incluir}
                          onChange={e => setRows(prev => prev.map((it, i) => (i === idx ? { ...it, incluir: e.target.checked } : it)))}
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono text-slate-300">{ev?.L_D !== null && ev?.L_D !== undefined ? ev.L_D.toFixed(2) : '—'}</td>
                      <td className="px-2 py-1.5 text-right font-mono text-slate-300">{ev?.diferencia_area_pct !== null && ev?.diferencia_area_pct !== undefined ? ev.diferencia_area_pct.toFixed(2) + '%' : '—'}</td>
                      <td className="px-2 py-1.5">
                        <button
                          type="button"
                          disabled={rows.length <= 1}
                          aria-label={'Quitar etapa ' + (idx + 1)}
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
              setRows(prev => [...prev, emptySummaryRow(String(prev.length + 1))]);
            }}
          >
            <Plus size={14} aria-hidden="true" /> Agregar etapa
          </button>
        </div>
      </section>

      <section className={sectionCardClass}>
        <h5 className={sectionTitleClass}>Ajuste y envolvente Mohr-Coulomb</h5>
        {evalResult.fit && (
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
              <dt className="text-xs text-slate-400">Cohesión c</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-slate-100">{evalResult.fit.c.toFixed(4)} MPa</dd>
            </div>
            <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
              <dt className="text-xs text-slate-400">Ángulo de fricción φ</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-slate-100">{evalResult.fit.phi.toFixed(3)}°</dd>
            </div>
            <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
              <dt className="text-xs text-slate-400">Coeficiente R²</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-slate-100">{evalResult.fit.r2 === null ? '—' : evalResult.fit.r2.toFixed(4)}</dd>
            </div>
            <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
              <dt className="text-xs text-slate-400">SSE</dt>
              <dd className="mt-1 font-mono text-lg font-bold text-slate-100">{evalResult.fit.sse.toFixed(6)} MPa²</dd>
            </div>
          </dl>
        )}

        <MohrCoulombChart
          title="Envolvente de Mohr-Coulomb"
          points={mohrPoints}
          peakFit={evalResult.fit}
          peakLabel={condition === 'Residual' ? 'Residual' : 'Etapas'}
        />

        {evalResult.comparison.length > 0 && (
          <div className="overflow-x-auto rounded-lg border border-navy-800 bg-navy-950">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-900 text-slate-400">
                <tr>
                  <th className="px-3 py-2">Parámetro</th>
                  <th className="px-3 py-2 text-right">Calculado</th>
                  <th className="px-3 py-2 text-right">Reportado</th>
                  <th className="px-3 py-2 text-right">Diferencia</th>
                  <th className="px-3 py-2 text-right">Tolerancia</th>
                  <th className="px-3 py-2">Estado</th>
                </tr>
              </thead>
              <tbody>
                {evalResult.comparison.map(c => (
                  <tr key={c.parametro} className="border-t border-navy-800">
                    <td className="px-3 py-2 font-semibold text-slate-100">{c.parametro}</td>
                    <td className="px-3 py-2 text-right font-mono">{c.calculado.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right font-mono">{c.reportado.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right font-mono">{c.diferencia.toFixed(4)}</td>
                    <td className="px-3 py-2 text-right font-mono">±{c.tolerancia.toFixed(3)}</td>
                    <td className="px-3 py-2">
                      <span className={'rounded px-2 py-0.5 font-semibold ' + (c.estado === 'Dentro de tolerancia' ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/15 text-amber-800 dark:text-amber-300')}>
                        {c.estado}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className={sectionCardClass}>
        <h5 className={sectionTitleClass}>Control y exportación</h5>
        {evalResult.alerts.length > 0 && (
          <ul className="space-y-1 text-xs">
            {evalResult.alerts.map((a, i) => (
              <li
                key={i}
                className={
                  'rounded-md border px-2.5 py-1.5 ' +
                  (a.nivel === 'ERROR'
                    ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-400'
                    : a.nivel === 'ALERTA'
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                      : 'border-sky-500/30 bg-sky-500/10 text-sky-800 dark:text-sky-300')
                }
              >
                <strong>{a.nivel}:</strong> {a.observacion}
              </li>
            ))}
          </ul>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <ProposalField label="Justificación de observaciones y exclusiones">
            <textarea rows={2} maxLength={1000} className={fieldClass} value={revisionNote} onChange={e => setRevisionNote(e.target.value)} />
          </ProposalField>
          <ProposalField label="Responsable de revisión">
            <input maxLength={80} className={fieldClass} value={revisor} onChange={e => setRevisor(e.target.value)} />
          </ProposalField>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
          <input type="checkbox" className="h-4 w-4 accent-sky-500" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} />
          He revisado fuente, unidades, áreas y etapas.
        </label>

        <div className="flex flex-wrap items-center gap-2 border-t border-navy-800 pt-3">
          <button
            type="button"
            className={buttonClass}
            onClick={() => downloadJsonFile('CD_resumen.json', payload)}
          >
            <Download size={14} aria-hidden="true" /> Exportar JSON
          </button>
          <button
            type="button"
            className={buttonClass}
            onClick={() =>
              downloadWorkbookFile('CD_validacion.xlsx', [
                { name: 'Registros', rows: evalResult.rows as unknown as Record<string, unknown>[] },
                { name: 'Ajuste', rows: evalResult.fit ? [evalResult.fit as unknown as Record<string, unknown>] : [] },
                { name: 'QAQC', rows: evalResult.alerts as unknown as Record<string, unknown>[] },
                { name: 'Comparacion', rows: evalResult.comparison as unknown as Record<string, unknown>[] },
              ])
            }
          >
            <FileSpreadsheet size={14} aria-hidden="true" /> Exportar Excel (.xlsx)
          </button>
        </div>
      </section>
      {renderReport(revisionNote, {
        sections: () => directShearSummaryReport({
          condition,
          fields: [
            ['Operador', meta.operador], ['Origen', useExample ? 'Ejemplo de informe' : 'Resumen capturado'],
            ['Condición de resistencia', condition], ['Cohesión reportada (MPa)', refC], ['Fricción reportada (°)', refPhi],
            ['Tolerancia c (MPa)', tolC], ['Tolerancia φ (°)', tolPhi], ['Error de importación', importError],
          ],
          review: [['Responsable de revisión', revisor], ['Justificación', revisionNote], ['Revisión confirmada', confirmed]],
        }, evalResult, mohrPoints),
      })}
    </div>
  );
}
