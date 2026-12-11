import { useMemo, useState } from 'react';
import type { RenderLaboratoryReport } from '../proposalReportData';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Download,
  Eraser,
  FileSpreadsheet,
  Layers,
  Plus,
  Save,
  Table2,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react';
import { ProposalField } from '../ProposalTable';
import {
  buttonClass,
  fieldClass,
  proposalNumber,
  sectionCardClass,
  sectionTitleClass,
} from '../proposalUtils';
import { TxCurvesDeck, TxMohrCirclesChart, TxSigma1Sigma3Chart } from './TriaxialCharts';
import TriaxialSummaryMode from './TriaxialSummaryMode';
import { triaxialReport } from './triaxialReport';
import {
  buildTxSummary,
  computeTxSecantConstants,
  downloadCsvFile,
  downloadJsonFile,
  downloadWorkbookFile,
  emptyTxReadingRow,
  emptyTxSpecimenRow,
  EXAMPLE_TX_REPORT_READINGS,
  EXAMPLE_TX_REPORT_SPECIMENS,
  EXAMPLE_TX_SYNTHETIC_READINGS,
  EXAMPLE_TX_SYNTHETIC_SPECIMENS,
  fitTxMohrCoulomb,
  guessColumnMapping,
  parseSpreadsheetFile,
  processTxReadings,
  processTxSpecimens,
  runTxDiagnostics,
  TX_AXIAL_MODES,
  TX_FAILURE_OPTIONS,
  TX_SPECIMEN_COLUMNS,
  type RawTxReadingRow,
  type RawTxSpecimenRow,
  type TxAxialMode,
} from './triaxialMath';

export interface TriaxialSharedDetails {
  operator: string;
  date: string;
  lito1: string;
  lito2: string;
  lito3: string;
}

export interface TriaxialWorkspaceProps {
  code: string;
  borehole?: string;
  project?: string;
  interval: [string, string];
  details: TriaxialSharedDetails;
  renderReport: RenderLaboratoryReport;
}

type TxTabId = 'probetas' | 'lecturas' | 'resultados' | 'exportacion';
type TxRegistroMode = 'lecturas' | 'resumen';
type TxReadingSource = 'informe' | 'manual' | 'importar' | 'sintetico';

const SOURCE_OPTIONS: { id: TxReadingSource; label: string }[] = [
  { id: 'informe', label: 'Ejemplo informe (3 probetas)' },
  { id: 'manual', label: 'Registro manual' },
  { id: 'importar', label: 'Importar archivo' },
  { id: 'sintetico', label: 'Demostración sintética (4 probetas)' },
];

const AXIAL_SHORT_LABELS: Record<TxAxialMode, string> = {
  sigma1: 'σ1 (MPa)',
  carga: 'Carga (kN)',
  q: 'q (MPa)',
};

export default function TriaxialWorkspace({
  code,
  borehole,
  project,
  interval,
  details,
  renderReport,
}: TriaxialWorkspaceProps) {
  const [registroMode, setRegistroMode] = useState<TxRegistroMode>('lecturas');
  const [activeTab, setActiveTab] = useState<TxTabId>('probetas');
  const [readingSource, setReadingSource] = useState<TxReadingSource>('informe');
  const [axialMode, setAxialMode] = useState<TxAxialMode>('sigma1');

  // Condición y observaciones
  const [textura, setTextura] = useState('');
  const [observacionesGenerales, setObservacionesGenerales] = useState('');

  // 3.1 Probetas
  const [specimensRaw, setSpecimensRaw] = useState<RawTxSpecimenRow[]>(() => EXAMPLE_TX_REPORT_SPECIMENS);
  const [specimenImportError, setSpecimenImportError] = useState<string | null>(null);

  // 3.2 Lecturas
  const [manualRows, setManualRows] = useState<RawTxReadingRow[]>(() => [emptyTxReadingRow('TX-01')]);
  const [importedFile, setImportedFile] = useState<{
    name: string;
    headers: string[];
    rows: Record<string, string>[];
    mapping: Record<string, string>;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [showProcessedPreview, setShowProcessedPreview] = useState(true);

  // 3.3 Resultados y constantes elásticas
  const [includeOverrides, setIncludeOverrides] = useState<Record<string, boolean>>({});
  const [sigma1Threshold, setSigma1Threshold] = useState('');
  const [maxSigma3Var, setMaxSigma3Var] = useState('0.10');
  const [secantProbeta, setSecantProbeta] = useState('');
  const [secantT0, setSecantT0] = useState<number | null>(null);
  const [secantT1, setSecantT1] = useState<number | null>(null);
  const [includeElasticInExport, setIncludeElasticInExport] = useState(false);

  // 3.4 Exportación
  const [qaqcObservaciones, setQaqcObservaciones] = useState('');
  const [qaqcConfirmado, setQaqcConfirmado] = useState(false);

  const isDemoSource = readingSource === 'informe' || readingSource === 'sintetico';
  const effectiveAxialMode: TxAxialMode =
    readingSource === 'informe' ? 'sigma1' : readingSource === 'sintetico' ? 'carga' : axialMode;

  const expectedReadingColumns = useMemo(
    () => [
      'probeta',
      'tiempo_s',
      'sigma3_MPa',
      TX_AXIAL_MODES[effectiveAxialMode].field,
      'despl_axial_mm',
      'deform_lateral_pct',
    ],
    [effectiveAxialMode],
  );

  const processedSpecimens = useMemo(() => processTxSpecimens(specimensRaw), [specimensRaw]);
  const specimens = processedSpecimens.specimens;

  const activeRawReadings: RawTxReadingRow[] = useMemo(() => {
    if (readingSource === 'informe') return EXAMPLE_TX_REPORT_READINGS;
    if (readingSource === 'sintetico') return EXAMPLE_TX_SYNTHETIC_READINGS;
    if (readingSource === 'manual') return manualRows;
    if (readingSource === 'importar' && importedFile) {
      return importedFile.rows.map(r => {
        const out: RawTxReadingRow = {
          probeta: '',
          tiempo_s: '',
          sigma3_MPa: '',
          sigma1_MPa: '',
          carga_diferencial_kN: '',
          q_MPa: '',
          despl_axial_mm: '',
          deform_lateral_pct: '',
        };
        for (const col of expectedReadingColumns) {
          const mapped = importedFile.mapping[col];
          if (mapped) (out as unknown as Record<string, string>)[col] = r[mapped] ?? '';
        }
        return out;
      });
    }
    return [];
  }, [readingSource, manualRows, importedFile, expectedReadingColumns]);

  const processedReadings = useMemo(
    () => processTxReadings(specimens, activeRawReadings, effectiveAxialMode),
    [specimens, activeRawReadings, effectiveAxialMode],
  );

  const readings = processedReadings.readings;

  const summaryRows = useMemo(
    () => (readings.length > 0 ? buildTxSummary(readings, includeOverrides) : []),
    [readings, includeOverrides],
  );

  const specimenMap = useMemo(() => new Map(specimens.map(s => [s.probeta, s])), [specimens]);
  const fitResult = useMemo(() => fitTxMohrCoulomb(summaryRows), [summaryRows]);
  const fit = fitResult.fit;

  const sigma1ThresholdNum = proposalNumber(sigma1Threshold);
  const maxSigma3VarNum = proposalNumber(maxSigma3Var) ?? 0.1;

  const qaWarnings = useMemo(() => {
    if (summaryRows.length === 0) return [];
    return runTxDiagnostics(specimens, readings, summaryRows, sigma1ThresholdNum, maxSigma3VarNum);
  }, [specimens, readings, summaryRows, sigma1ThresholdNum, maxSigma3VarNum]);

  const elasticCandidates = useMemo(() => {
    const byProb = new Map<string, typeof readings>();
    for (const r of readings) {
      if (r.deform_axial_pct !== null && r.q_MPa !== null) {
        const list = byProb.get(r.probeta);
        if (list) list.push(r);
        else byProb.set(r.probeta, [r]);
      }
    }
    for (const [k, v] of byProb.entries()) {
      if (v.length < 2) byProb.delete(k);
    }
    return byProb;
  }, [readings]);

  const activeSecantProbeta = useMemo(() => {
    if (elasticCandidates.size === 0) return '';
    if (secantProbeta && elasticCandidates.has(secantProbeta)) return secantProbeta;
    return Array.from(elasticCandidates.keys())[0];
  }, [elasticCandidates, secantProbeta]);

  const secantReadings = useMemo(
    () => (activeSecantProbeta ? elasticCandidates.get(activeSecantProbeta) ?? [] : []),
    [elasticCandidates, activeSecantProbeta],
  );

  const resolvedT0 = useMemo(() => {
    if (secantReadings.length < 2) return null;
    if (secantT0 !== null && secantReadings.some(r => r.tiempo_s === secantT0)) return secantT0;
    return secantReadings[0].tiempo_s;
  }, [secantReadings, secantT0]);

  const resolvedT1 = useMemo(() => {
    if (secantReadings.length < 2) return null;
    if (secantT1 !== null && secantReadings.some(r => r.tiempo_s === secantT1)) return secantT1;
    return secantReadings[secantReadings.length - 1].tiempo_s;
  }, [secantReadings, secantT1]);

  const secantResult = useMemo(() => {
    if (resolvedT0 === null || resolvedT1 === null || secantReadings.length < 2) {
      return { constants: null, error: null };
    }
    const lo = secantReadings.find(r => r.tiempo_s === resolvedT0);
    const hi = secantReadings.find(r => r.tiempo_s === resolvedT1);
    if (!lo || !hi) return { constants: null, error: null };
    return computeTxSecantConstants(lo, hi);
  }, [secantReadings, resolvedT0, resolvedT1]);

  const handleSourceChange = (nextSource: TxReadingSource) => {
    setReadingSource(nextSource);
    setIncludeOverrides({});
    setImportError(null);
    if (nextSource === 'informe') {
      setSpecimensRaw(EXAMPLE_TX_REPORT_SPECIMENS);
      setAxialMode('sigma1');
    } else if (nextSource === 'sintetico') {
      setSpecimensRaw(EXAMPLE_TX_SYNTHETIC_SPECIMENS);
      setAxialMode('carga');
    }
  };

  const loadPresetIntoManual = (preset: 'informe' | 'sintetico') => {
    if (preset === 'informe') {
      setSpecimensRaw(EXAMPLE_TX_REPORT_SPECIMENS);
      setAxialMode('sigma1');
      setManualRows(EXAMPLE_TX_REPORT_READINGS.map(r => ({ ...r })));
    } else {
      setSpecimensRaw(EXAMPLE_TX_SYNTHETIC_SPECIMENS);
      setAxialMode('carga');
      setManualRows(EXAMPLE_TX_SYNTHETIC_READINGS.map(r => ({ ...r })));
    }
    setIncludeOverrides({});
    setReadingSource('manual');
  };

  const handleSpecimensImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setSpecimenImportError(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const mapping = guessColumnMapping(TX_SPECIMEN_COLUMNS, parsed.headers);
      if (!mapping.probeta) {
        setSpecimenImportError('No se identificó la columna "probeta" en el archivo.');
        return;
      }
      const nextRows: RawTxSpecimenRow[] = parsed.rows.map(r => ({
        probeta: r[mapping.probeta] ?? '',
        diametro_mm: r[mapping.diametro_mm] ?? '63.5',
        longitud_mm: r[mapping.longitud_mm] ?? '140.0',
        base_medicion_mm: r[mapping.base_medicion_mm] ?? r[mapping.longitud_mm] ?? '140.0',
        tipo_rotura: r[mapping.tipo_rotura] ?? 'ESTRUCTURA',
        observaciones: r[mapping.observaciones] ?? '',
        area_reportada_cm2: r[mapping.area_reportada_cm2] ?? '',
        confinamiento_nominal_MPa: r[mapping.confinamiento_nominal_MPa] ?? '',
        razon_MPa_s: r[mapping.razon_MPa_s] ?? '',
      }));
      if (nextRows.length === 0) {
        setSpecimenImportError('El archivo no contiene filas de probetas.');
        return;
      }
      setSpecimensRaw(nextRows);
    } catch (err) {
      setSpecimenImportError(err instanceof Error ? err.message : 'No se pudieron importar las probetas.');
    }
  };

  const handleReadingsImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const mapping = guessColumnMapping(expectedReadingColumns, parsed.headers);
      setImportedFile({ name: file.name, ...parsed, mapping });
    } catch (err) {
      setImportedFile(null);
      setImportError(err instanceof Error ? err.message : 'No se pudo procesar el archivo de lecturas.');
    }
  };

  const handleAxialModeChange = (mode: TxAxialMode) => {
    setAxialMode(mode);
    if (importedFile) {
      const cols = ['probeta', 'tiempo_s', 'sigma3_MPa', TX_AXIAL_MODES[mode].field, 'despl_axial_mm', 'deform_lateral_pct'];
      setImportedFile(prev => (prev ? { ...prev, mapping: guessColumnMapping(cols, prev.headers) } : null));
    }
  };

  const mergedExportSummary = useMemo(
    () =>
      summaryRows.map(r => {
        const s = specimenMap.get(r.probeta);
        return {
          ...r,
          diametro_mm: s?.diametro_mm ?? null,
          longitud_mm: s?.longitud_mm ?? null,
          LD: s?.LD ?? null,
          area_calculada_cm2: s?.area_calculada_cm2 ?? null,
          area_reportada_cm2: s?.area_reportada_cm2 ?? null,
          confinamiento_nominal_MPa: s?.confinamiento_nominal_MPa ?? null,
          razon_MPa_s: s?.razon_MPa_s ?? null,
          tipo_rotura: s?.tipo_rotura ?? '',
          observaciones: s?.observaciones ?? '',
        };
      }),
    [summaryRows, specimenMap],
  );

  const hasValidResults = !processedSpecimens.error && !processedReadings.error && summaryRows.length > 0;

  const summaryMeta = {
    codigoMuestra: code,
    sondaje: borehole ?? '',
    proyecto: project ?? '',
    desde: interval[0],
    hasta: interval[1],
    litologia: [details.lito1, details.lito2, details.lito3].filter(Boolean),
    operador: details.operator,
    fecha: details.date,
    laboratorio: 'CONTROLS',
  };

  const summaryColumns = [
    'probeta',
    'sigma3_MPa',
    'sigma1_MPa',
    'q_MPa',
    'tiempo_s',
    'deform_axial_pct',
    'lecturas',
    'maximo_final',
    'variacion_sigma3_MPa',
    'incluir',
    'diametro_mm',
    'longitud_mm',
    'LD',
    'area_calculada_cm2',
    'area_reportada_cm2',
    'confinamiento_nominal_MPa',
    'razon_MPa_s',
    'tipo_rotura',
    'observaciones',
  ];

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

  const readingExportColumns = [
    'probeta',
    'tiempo_s',
    'sigma3_MPa',
    'carga_diferencial_kN',
    'q_MPa',
    'sigma1_MPa',
    'despl_axial_mm',
    'deform_axial_pct',
    'deform_lateral_pct',
    'area_mm2',
    'base_medicion_mm',
  ];

  const exportJson = () => {
    downloadJsonFile(`Triaxial_${code || 'simulacion'}.json`, {
      simulacion: true,
      meta: {
        ...summaryMeta,
        origen: SOURCE_OPTIONS.find(o => o.id === readingSource)?.label ?? readingSource,
        variable_axial: TX_AXIAL_MODES[effectiveAxialMode].field,
        textura,
        observaciones_generales: observacionesGenerales,
        observaciones_qaqc: qaqcObservaciones,
        confirmado: qaqcConfirmado,
      },
      probetas: specimens,
      lecturas: readings,
      resumen: mergedExportSummary,
      parametros: paramRow,
      constantes_elasticas:
        includeElasticInExport && secantResult.constants
          ? {
              probeta: activeSecantProbeta,
              t_inicial_s: resolvedT0,
              t_final_s: resolvedT1,
              e_secante_GPa: secantResult.constants.eSecanteGPa,
              nu_secante: secantResult.constants.nuSecante,
            }
          : null,
      alertas: qaWarnings,
    });
  };

  const exportExcel = () => {
    const sheets: { name: string; columns: string[]; rows: Record<string, unknown>[] }[] = [
      {
        name: 'Probetas',
        columns: [...TX_SPECIMEN_COLUMNS, 'area_calculada_cm2', 'LD'],
        rows: specimens as unknown as Record<string, unknown>[],
      },
    ];
    if (readings.length > 0) {
      sheets.push({
        name: 'Lecturas',
        columns: readingExportColumns,
        rows: readings as unknown as Record<string, unknown>[],
      });
    }
    sheets.push({
      name: 'Resumen_TX',
      columns: summaryColumns,
      rows: mergedExportSummary as unknown as Record<string, unknown>[],
    });
    if (paramRow) {
      sheets.push({
        name: 'Parametros_TX',
        columns: paramColumns,
        rows: [paramRow],
      });
    }
    downloadWorkbookFile(`resultados_TX_${code || 'simulacion'}.xlsx`, sheets);
  };

  const tabs: { id: TxTabId; label: string; icon: typeof Layers }[] = [
    { id: 'probetas', label: '3.1 Probetas', icon: Layers },
    { id: 'lecturas', label: '3.2 Ejecución y lecturas', icon: Activity },
    { id: 'resultados', label: '3.3 Resultados', icon: BarChart3 },
    { id: 'exportacion', label: '3.4 Exportación', icon: Table2 },
  ];

  return (
    <div className="space-y-4 border-t border-navy-800 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-sm font-bold text-slate-100">Compresión Triaxial</h4>
        <div role="group" aria-label="Modo de registro" className="inline-flex rounded-lg border border-navy-800 bg-navy-900/60 p-1 text-xs">
          <button
            type="button"
            aria-pressed={registroMode === 'lecturas'}
            className={
              'rounded-md px-3 py-1.5 font-semibold transition-colors ' +
              (registroMode === 'lecturas' ? 'bg-navy-950 text-sky-700 shadow-sm dark:text-sky-300' : 'text-slate-400 hover:text-slate-100')
            }
            onClick={() => setRegistroMode('lecturas')}
          >
            Lecturas del equipo
          </button>
          <button
            type="button"
            aria-pressed={registroMode === 'resumen'}
            className={
              'rounded-md px-3 py-1.5 font-semibold transition-colors ' +
              (registroMode === 'resumen' ? 'bg-navy-950 text-sky-700 shadow-sm dark:text-sky-300' : 'text-slate-400 hover:text-slate-100')
            }
            onClick={() => setRegistroMode('resumen')}
          >
            Resumen de esfuerzos (MPa)
          </button>
        </div>
      </div>

      {registroMode === 'resumen' ? (
        <TriaxialSummaryMode meta={summaryMeta} renderReport={renderReport} />
      ) : (
        <div className="space-y-4">
          <div role="tablist" aria-label="Secciones de Compresión Triaxial" className="grid grid-cols-2 gap-1 rounded-xl border border-navy-800 bg-navy-900/60 p-1 lg:grid-cols-4">
            {tabs.map(tab => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  className={
                    'flex min-h-10 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-center text-xs font-bold leading-tight transition-colors ' +
                    (selected
                      ? 'bg-navy-950 text-sky-700 shadow-sm ring-1 ring-sky-500/35 dark:text-sky-300'
                      : 'text-slate-400 hover:bg-navy-950/60 hover:text-slate-100')
                  }
                >
                  <Icon size={15} className="shrink-0" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* ============================================================== */}
          {/* TAB 1: 3.1 PROBETAS                                            */}
          {/* ============================================================== */}
          {activeTab === 'probetas' && (
            <div role="tabpanel" className="space-y-4">
              <section className={sectionCardClass}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h5 className={sectionTitleClass}>Geometría y rotura por probeta</h5>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className={buttonClass + ' cursor-pointer'}>
                      <Upload size={13} aria-hidden="true" /> Importar CSV / XLSX
                      <input type="file" accept=".csv,.xlsx,.xls" className="sr-only" onChange={handleSpecimensImport} />
                    </label>
                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() =>
                        downloadCsvFile(
                          'plantilla_probetas_TX.csv',
                          [...TX_SPECIMEN_COLUMNS],
                          specimensRaw as unknown as Record<string, unknown>[],
                        )
                      }
                    >
                      <Download size={13} aria-hidden="true" /> Plantilla CSV
                    </button>
                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() => setSpecimensRaw(prev => [...prev, emptyTxSpecimenRow(prev.length + 1)])}
                    >
                      <Plus size={13} aria-hidden="true" /> Agregar probeta
                    </button>
                  </div>
                </div>

                {specimenImportError && (
                  <p role="alert" className="text-xs text-red-700 dark:text-red-400">{specimenImportError}</p>
                )}
                {processedSpecimens.error && (
                  <p role="alert" className="flex items-center gap-1.5 text-xs text-red-700 dark:text-red-400">
                    <CircleAlert size={14} className="shrink-0" aria-hidden="true" />
                    <span>{processedSpecimens.error}</span>
                  </p>
                )}

                <div className="overflow-x-auto rounded-lg border border-navy-800 bg-navy-950">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-navy-900 text-slate-400">
                      <tr>
                        <th className="min-w-24 px-2 py-2">Probeta</th>
                        <th className="min-w-24 px-2 py-2">D (mm)</th>
                        <th className="min-w-24 px-2 py-2">L (mm)</th>
                        <th className="min-w-24 px-2 py-2">Base (mm)</th>
                        <th className="min-w-36 px-2 py-2">Tipo de rotura</th>
                        <th className="min-w-24 px-2 py-2">Área rep. (cm²)</th>
                        <th className="min-w-24 px-2 py-2">σ3 nom. (MPa)</th>
                        <th className="min-w-24 px-2 py-2">Razón (MPa/s)</th>
                        <th className="min-w-40 px-2 py-2">Observaciones</th>
                        <th className="px-2 py-2">Acción</th>
                      </tr>
                    </thead>
                    <tbody>
                      {specimensRaw.map((row, idx) => {
                        const failureOpts = TX_FAILURE_OPTIONS.includes(row.tipo_rotura as (typeof TX_FAILURE_OPTIONS)[number])
                          ? TX_FAILURE_OPTIONS
                          : [row.tipo_rotura, ...TX_FAILURE_OPTIONS].filter(Boolean);
                        return (
                          <tr key={idx} className="border-t border-navy-800">
                            <td className="px-1.5 py-1.5">
                              <input
                                aria-label={`Probeta ${idx + 1}`}
                                className={fieldClass + ' font-mono'}
                                value={row.probeta}
                                onChange={e =>
                                  setSpecimensRaw(prev => prev.map((it, i) => (i === idx ? { ...it, probeta: e.target.value } : it)))
                                }
                              />
                            </td>
                            {(['diametro_mm', 'longitud_mm', 'base_medicion_mm'] as const).map(col => (
                              <td key={col} className="px-1.5 py-1.5">
                                <input
                                  inputMode="decimal"
                                  aria-label={`${col} probeta ${idx + 1}`}
                                  className={fieldClass + ' text-right font-mono tabular-nums'}
                                  value={row[col]}
                                  onChange={e => {
                                    const val = e.target.value.replace(',', '.');
                                    setSpecimensRaw(prev => prev.map((it, i) => (i === idx ? { ...it, [col]: val } : it)));
                                  }}
                                />
                              </td>
                            ))}
                            <td className="px-1.5 py-1.5">
                              <select
                                aria-label={`Tipo de rotura probeta ${idx + 1}`}
                                className={fieldClass}
                                value={row.tipo_rotura}
                                onChange={e =>
                                  setSpecimensRaw(prev => prev.map((it, i) => (i === idx ? { ...it, tipo_rotura: e.target.value } : it)))
                                }
                              >
                                {failureOpts.map(opt => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </select>
                            </td>
                            {(['area_reportada_cm2', 'confinamiento_nominal_MPa', 'razon_MPa_s'] as const).map(col => (
                              <td key={col} className="px-1.5 py-1.5">
                                <input
                                  inputMode="decimal"
                                  aria-label={`${col} probeta ${idx + 1}`}
                                  className={fieldClass + ' text-right font-mono tabular-nums'}
                                  value={row[col]}
                                  onChange={e => {
                                    const val = e.target.value.replace(',', '.');
                                    setSpecimensRaw(prev => prev.map((it, i) => (i === idx ? { ...it, [col]: val } : it)));
                                  }}
                                />
                              </td>
                            ))}
                            <td className="px-1.5 py-1.5">
                              <input
                                aria-label={`Observaciones probeta ${idx + 1}`}
                                className={fieldClass}
                                value={row.observaciones}
                                onChange={e =>
                                  setSpecimensRaw(prev => prev.map((it, i) => (i === idx ? { ...it, observaciones: e.target.value } : it)))
                                }
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <button
                                type="button"
                                disabled={specimensRaw.length <= 1}
                                aria-label={`Quitar probeta ${idx + 1}`}
                                className="rounded-md p-1.5 text-rose-400 hover:bg-rose-500/10 disabled:opacity-40"
                                onClick={() => setSpecimensRaw(prev => prev.filter((_, i) => i !== idx))}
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

                {specimens.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1 text-xs font-mono">
                    {specimens.map(s => (
                      <span
                        key={s.probeta}
                        className={
                          'rounded-lg border px-2.5 py-1 ' +
                          (s.LD < 2 || s.LD > 3
                            ? 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                            : 'border-navy-800 bg-navy-950 text-slate-300')
                        }
                      >
                        <strong>{s.probeta}</strong>: Área {s.area_calculada_cm2.toFixed(2)} cm² · L/D {s.LD.toFixed(2)}
                      </span>
                    ))}
                  </div>
                )}
              </section>

              <section className={sectionCardClass}>
                <h5 className={sectionTitleClass}>Condición y observaciones</h5>
                <div className="grid gap-3 md:grid-cols-2">
                  <ProposalField label="Textura / alteración / anisotropía">
                    <input
                      className={fieldClass}
                      maxLength={120}
                      value={textura}
                      onChange={e => setTextura(e.target.value)}
                    />
                  </ProposalField>
                  <ProposalField label="Observaciones de preparación, orientación, velocidad, calibración y criterio de rotura">
                    <textarea
                      rows={2}
                      maxLength={500}
                      className={fieldClass}
                      value={observacionesGenerales}
                      onChange={e => setObservacionesGenerales(e.target.value)}
                    />
                  </ProposalField>
                </div>
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 2: 3.2 EJECUCIÓN Y LECTURAS                                */}
          {/* ============================================================== */}
          {activeTab === 'lecturas' && (
            <div role="tabpanel" className="space-y-4">
              <section className={sectionCardClass}>
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold text-slate-400">Origen de lecturas</span>
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Origen de lecturas triaxiales">
                      {SOURCE_OPTIONS.map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={readingSource === opt.id}
                          onClick={() => handleSourceChange(opt.id)}
                          className={
                            'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ' +
                            (readingSource === opt.id
                              ? 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : 'border-navy-800 bg-navy-950 text-slate-300 hover:bg-navy-900')
                          }
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold text-slate-400">Variable axial</span>
                      <div className="inline-flex rounded-lg border border-navy-800 bg-navy-950 p-0.5 text-xs">
                        {(Object.keys(TX_AXIAL_MODES) as TxAxialMode[]).map(mode => (
                          <button
                            key={mode}
                            type="button"
                            disabled={isDemoSource}
                            aria-pressed={effectiveAxialMode === mode}
                            title={TX_AXIAL_MODES[mode].label}
                            className={
                              'rounded-md px-2.5 py-1.5 font-semibold disabled:opacity-50 ' +
                              (effectiveAxialMode === mode ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'text-slate-400')
                            }
                            onClick={() => handleAxialModeChange(mode)}
                          >
                            {AXIAL_SHORT_LABELS[mode]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() => downloadCsvFile('plantilla_TX.csv', expectedReadingColumns, [])}
                    >
                      <Download size={13} aria-hidden="true" /> Plantilla CSV
                    </button>
                  </div>
                </div>

                {isDemoSource && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy-800 bg-navy-950 px-3 py-2 text-xs text-slate-300">
                    <span>
                      {readingSource === 'informe'
                        ? `Ejemplo informe: ${readings.length} lecturas en ${specimens.length} probetas (${AXIAL_SHORT_LABELS[effectiveAxialMode]}).`
                        : `Demostración sintética: ${readings.length} lecturas en ${specimens.length} probetas (${AXIAL_SHORT_LABELS[effectiveAxialMode]}).`}
                    </span>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() => loadPresetIntoManual(readingSource)}
                      >
                        Editar en tabla manual
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() =>
                          downloadCsvFile(
                            readingSource === 'informe' ? 'Lecturas_informe_TX.csv' : 'Lecturas_sintetico_TX.csv',
                            expectedReadingColumns,
                            activeRawReadings as unknown as Record<string, unknown>[],
                          )
                        }
                      >
                        <Download size={13} aria-hidden="true" /> Descargar CSV
                      </button>
                    </div>
                  </div>
                )}

                {readingSource === 'importar' && (
                  <div className="space-y-3 rounded-lg border border-navy-800 bg-navy-950 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className={buttonClass + ' cursor-pointer'}>
                        <Upload size={14} aria-hidden="true" /> Seleccionar CSV / XLSX
                        <input type="file" accept=".csv,.xlsx,.xls" className="sr-only" onChange={handleReadingsImport} />
                      </label>
                      {importedFile && (
                        <span className="text-xs text-slate-300">
                          <strong className="font-mono text-slate-100">{importedFile.name}</strong> ({importedFile.rows.length} filas)
                        </span>
                      )}
                    </div>
                    {importError && <p role="alert" className="text-xs text-red-700 dark:text-red-400">{importError}</p>}
                    {importedFile && (
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {expectedReadingColumns.map(col => (
                          <ProposalField key={col} label={col}>
                            <select
                              className={fieldClass}
                              value={importedFile.mapping[col] ?? ''}
                              onChange={e =>
                                setImportedFile(prev =>
                                  prev ? { ...prev, mapping: { ...prev.mapping, [col]: e.target.value } } : null,
                                )
                              }
                            >
                              <option value="">— Sin asignar —</option>
                              {importedFile.headers.map(h => <option key={h} value={h}>{h}</option>)}
                            </select>
                          </ProposalField>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {readingSource === 'manual' && (
                  <div className="space-y-2">
                    <div className="overflow-x-auto rounded-lg border border-navy-800 bg-navy-950">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-navy-900 text-slate-400">
                          <tr>
                            <th className="px-2 py-2">#</th>
                            {expectedReadingColumns.map(col => (
                              <th key={col} className="min-w-28 px-2 py-2 font-mono">{col}</th>
                            ))}
                            <th className="px-2 py-2">Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {manualRows.map((row, idx) => (
                            <tr key={idx} className="border-t border-navy-800">
                              <td className="px-2 py-1.5 text-slate-400">{idx + 1}</td>
                              {expectedReadingColumns.map(col => (
                                <td key={col} className="px-1.5 py-1.5">
                                  {col === 'probeta' ? (
                                    <select
                                      aria-label={`probeta fila ${idx + 1}`}
                                      className={fieldClass + ' font-mono'}
                                      value={row.probeta}
                                      onChange={e =>
                                        setManualRows(prev => prev.map((it, i) => (i === idx ? { ...it, probeta: e.target.value } : it)))
                                      }
                                    >
                                      {specimens.map(s => (
                                        <option key={s.probeta} value={s.probeta}>{s.probeta}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <input
                                      inputMode="decimal"
                                      aria-label={`${col} fila ${idx + 1}`}
                                      className={fieldClass + ' text-right font-mono tabular-nums'}
                                      value={(row as unknown as Record<string, string>)[col] ?? ''}
                                      onChange={e => {
                                        const val = e.target.value.replace(',', '.');
                                        setManualRows(prev => prev.map((it, i) => (i === idx ? { ...it, [col]: val } : it)));
                                      }}
                                    />
                                  )}
                                </td>
                              ))}
                              <td className="px-2 py-1.5">
                                <button
                                  type="button"
                                  disabled={manualRows.length <= 1}
                                  aria-label={`Quitar lectura ${idx + 1}`}
                                  className="rounded-md p-1.5 text-rose-400 hover:bg-rose-500/10 disabled:opacity-40"
                                  onClick={() => setManualRows(prev => prev.filter((_, i) => i !== idx))}
                                >
                                  <Trash2 size={14} aria-hidden="true" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() => {
                          const lastProbeta = manualRows[manualRows.length - 1]?.probeta || specimens[0]?.probeta || 'TX-01';
                          setManualRows(prev => [...prev, emptyTxReadingRow(lastProbeta)]);
                        }}
                      >
                        <Plus size={13} aria-hidden="true" /> Agregar fila
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() => loadPresetIntoManual('informe')}
                      >
                        Cargar ejemplo informe
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() => loadPresetIntoManual('sintetico')}
                      >
                        Cargar ejemplo sintético
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() => setManualRows([emptyTxReadingRow(specimens[0]?.probeta || 'TX-01')])}
                      >
                        <Eraser size={13} aria-hidden="true" /> Limpiar tabla
                      </button>
                    </div>
                  </div>
                )}

                {processedReadings.error && (
                  <p role="alert" className="flex items-center gap-1.5 text-xs text-red-700 dark:text-red-400">
                    <CircleAlert size={14} className="shrink-0" aria-hidden="true" />
                    <span>{processedReadings.error}</span>
                  </p>
                )}

                {readings.length > 0 && (
                  <div className="pt-1">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
                      onClick={() => setShowProcessedPreview(prev => !prev)}
                    >
                      {showProcessedPreview ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      Vista de lecturas procesadas ({readings.length})
                    </button>
                    {showProcessedPreview && (
                      <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-navy-800 bg-navy-950">
                        <table className="w-full text-right font-mono text-xs tabular-nums">
                          <thead className="sticky top-0 bg-navy-900 text-slate-400">
                            <tr>
                              <th className="px-2 py-1.5 text-left">Probeta</th>
                              <th className="px-2 py-1.5">t (s)</th>
                              <th className="px-2 py-1.5">σ3 (MPa)</th>
                              <th className="px-2 py-1.5">σ1 (MPa)</th>
                              <th className="px-2 py-1.5">q (MPa)</th>
                              <th className="px-2 py-1.5">δa (mm)</th>
                              <th className="px-2 py-1.5">εa (%)</th>
                              <th className="px-2 py-1.5">εlat (%)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {readings.map((r, idx) => (
                              <tr key={`${r.probeta}-${r.tiempo_s}-${idx}`} className="border-t border-navy-800 text-slate-300">
                                <td className="px-2 py-1 text-left font-bold text-slate-100">{r.probeta}</td>
                                <td className="px-2 py-1">{r.tiempo_s.toFixed(1)}</td>
                                <td className="px-2 py-1">{r.sigma3_MPa.toFixed(2)}</td>
                                <td className="px-2 py-1">{r.sigma1_MPa.toFixed(2)}</td>
                                <td className="px-2 py-1">{r.q_MPa === null ? '—' : r.q_MPa.toFixed(2)}</td>
                                <td className="px-2 py-1">{r.despl_axial_mm === null ? '—' : r.despl_axial_mm.toFixed(3)}</td>
                                <td className="px-2 py-1">{r.deform_axial_pct === null ? '—' : r.deform_axial_pct.toFixed(3)}</td>
                                <td className="px-2 py-1">{r.deform_lateral_pct === null ? '—' : r.deform_lateral_pct.toFixed(3)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 3: 3.3 RESULTADOS Y GRÁFICOS                               */}
          {/* ============================================================== */}
          {activeTab === 'resultados' && (
            <div role="tabpanel" className="space-y-4">
              {!hasValidResults ? (
                <section className={sectionCardClass}>
                  <p className="text-xs text-slate-300">
                    {processedSpecimens.error ||
                      processedReadings.error ||
                      'Completa los datos en 3.1 Probetas y 3.2 Ejecución y lecturas para visualizar los resultados triaxiales.'}
                  </p>
                </section>
              ) : (
                <>
                  <section className={sectionCardClass}>
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-navy-800/80 pb-3">
                      <h5 className={sectionTitleClass + ' pt-1'}>Parámetros Mohr-Coulomb (c, φ en plano σ1–σ3)</h5>
                      <div className="grid grid-cols-2 gap-2">
                        <ProposalField label="Umbral σ1 (MPa)">
                          <input
                            inputMode="decimal"
                            className={fieldClass + ' text-right font-mono'}
                            value={sigma1Threshold}
                            onChange={e => setSigma1Threshold(e.target.value.replace(',', '.'))}
                          />
                        </ProposalField>
                        <ProposalField label="Variación máx. σ3 (MPa)">
                          <input
                            inputMode="decimal"
                            className={fieldClass + ' text-right font-mono'}
                            value={maxSigma3Var}
                            onChange={e => setMaxSigma3Var(e.target.value.replace(',', '.'))}
                          />
                        </ProposalField>
                      </div>
                    </div>

                    {fit ? (
                      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Cohesión aparente c</span>
                          <p className="mt-1 font-mono text-lg font-bold text-sky-700 dark:text-sky-300">
                            {fit.c.toFixed(2)} MPa
                          </p>
                        </div>
                        <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Ángulo de fricción φ</span>
                          <p className="mt-1 font-mono text-lg font-bold text-sky-700 dark:text-sky-300">
                            {fit.phi.toFixed(2)}°
                          </p>
                        </div>
                        <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">R² ({fit.n} probetas)</span>
                          <p className="mt-1 font-mono text-lg font-bold text-slate-100">
                            {fit.r2 === null ? '—' : fit.r2.toFixed(4)}
                          </p>
                        </div>
                        <div className="rounded-lg border border-navy-800 bg-navy-950 p-3">
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Recta σ1 = k·σ3 + b</span>
                          <p className="mt-1 font-mono text-sm font-bold text-slate-100">
                            k = {fit.k.toFixed(3)} · b = {fit.b.toFixed(2)} MPa
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400">
                        {fitResult.error ?? 'Requiere al menos 3 confinamientos distintos válidos (k ≥ 1 y b ≥ 0).'}
                      </p>
                    )}

                    <div className="overflow-x-auto rounded-lg border border-navy-800 bg-navy-950">
                      <table className="w-full text-right font-mono text-xs tabular-nums">
                        <thead className="bg-navy-900 text-slate-400">
                          <tr>
                            <th className="px-2 py-2 text-center font-sans">Incluir</th>
                            <th className="px-2 py-2 text-left font-sans">Probeta</th>
                            <th className="px-2 py-2">σ3 (MPa)</th>
                            <th className="px-2 py-2">σ1 (MPa)</th>
                            <th className="px-2 py-2">q (MPa)</th>
                            <th className="px-2 py-2">t (s)</th>
                            <th className="px-2 py-2">εa (%)</th>
                            <th className="px-2 py-2">Lecturas</th>
                            <th className="px-2 py-2">Δσ3 (MPa)</th>
                            <th className="px-2 py-2 text-left font-sans">Tipo de rotura</th>
                            <th className="px-2 py-2">L/D</th>
                          </tr>
                        </thead>
                        <tbody>
                          {mergedExportSummary.map(row => (
                            <tr key={row.probeta} className="border-t border-navy-800 text-slate-200">
                              <td className="px-2 py-1.5 text-center">
                                <input
                                  type="checkbox"
                                  className="h-4 w-4 accent-sky-500"
                                  checked={row.incluir}
                                  aria-label={`Incluir ${row.probeta} en ajuste Mohr-Coulomb`}
                                  onChange={e => setIncludeOverrides(prev => ({ ...prev, [row.probeta]: e.target.checked }))}
                                />
                              </td>
                              <td className="px-2 py-1.5 text-left font-bold text-slate-100">{row.probeta}</td>
                              <td className="px-2 py-1.5">{row.sigma3_MPa.toFixed(2)}</td>
                              <td className="px-2 py-1.5 font-bold text-sky-700 dark:text-sky-300">{row.sigma1_MPa.toFixed(2)}</td>
                              <td className="px-2 py-1.5">{row.q_MPa === null ? '—' : row.q_MPa.toFixed(2)}</td>
                              <td className="px-2 py-1.5">{row.tiempo_s === null ? '—' : row.tiempo_s.toFixed(1)}</td>
                              <td className="px-2 py-1.5">{row.deform_axial_pct === null ? '—' : row.deform_axial_pct.toFixed(3)}</td>
                              <td className="px-2 py-1.5">{row.lecturas}</td>
                              <td className="px-2 py-1.5">{row.variacion_sigma3_MPa.toFixed(3)}</td>
                              <td className="px-2 py-1.5 text-left font-sans">{row.tipo_rotura || '—'}</td>
                              <td className="px-2 py-1.5">{row.LD !== null ? row.LD.toFixed(2) : '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className={sectionCardClass}>
                    <h5 className={sectionTitleClass}>Envolventes y círculos de Mohr</h5>
                    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                      <TxMohrCirclesChart summaryRows={summaryRows} fit={fit} />
                      <TxSigma1Sigma3Chart summaryRows={summaryRows} fit={fit} />
                    </div>
                  </section>

                  {readings.length > 0 && (
                    <section className={sectionCardClass}>
                      <h5 className={sectionTitleClass}>Curvas esfuerzo–tiempo y deformación</h5>
                      <TxCurvesDeck readings={readings} sigma1ThresholdMpa={sigma1ThresholdNum} />
                    </section>
                  )}

                  {elasticCandidates.size > 0 && (
                    <section className={sectionCardClass}>
                      <h5 className={sectionTitleClass}>Constantes elásticas (secante E y ν)</h5>
                      <div className="grid gap-3 sm:grid-cols-3">
                        <ProposalField label="Probeta">
                          <select
                            className={fieldClass}
                            value={activeSecantProbeta}
                            onChange={e => {
                              setSecantProbeta(e.target.value);
                              setSecantT0(null);
                              setSecantT1(null);
                            }}
                          >
                            {Array.from(elasticCandidates.keys()).map(p => (
                              <option key={p} value={p}>{p}</option>
                            ))}
                          </select>
                        </ProposalField>
                        <ProposalField label="t inicial (s)">
                          <select
                            className={fieldClass + ' font-mono'}
                            value={resolvedT0 ?? ''}
                            onChange={e => setSecantT0(Number(e.target.value))}
                          >
                            {secantReadings.map(r => (
                              <option key={r.tiempo_s} value={r.tiempo_s}>{r.tiempo_s}</option>
                            ))}
                          </select>
                        </ProposalField>
                        <ProposalField label="t final (s)">
                          <select
                            className={fieldClass + ' font-mono'}
                            value={resolvedT1 ?? ''}
                            onChange={e => setSecantT1(Number(e.target.value))}
                          >
                            {secantReadings.map(r => (
                              <option key={r.tiempo_s} value={r.tiempo_s}>{r.tiempo_s}</option>
                            ))}
                          </select>
                        </ProposalField>
                      </div>

                      {secantResult.constants ? (
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-navy-800 bg-navy-950 p-3 text-xs">
                          <div className="flex flex-wrap gap-6 font-mono">
                            <span>
                              <strong className="text-slate-400">E secante: </strong>
                              <strong className="text-sky-700 dark:text-sky-300">
                                {secantResult.constants.eSecanteGPa.toFixed(2)} GPa
                              </strong>
                            </span>
                            {secantResult.constants.nuSecante !== null && (
                              <span>
                                <strong className="text-slate-400">ν secante: </strong>
                                <strong className="text-sky-700 dark:text-sky-300">
                                  {secantResult.constants.nuSecante.toFixed(3)}
                                </strong>
                              </span>
                            )}
                          </div>
                          <label className="flex cursor-pointer items-center gap-2 text-slate-300">
                            <input
                              type="checkbox"
                              className="h-4 w-4 accent-sky-500"
                              checked={includeElasticInExport}
                              onChange={e => setIncludeElasticInExport(e.target.checked)}
                            />
                            Incluir en JSON
                          </label>
                        </div>
                      ) : (
                        secantResult.error && (
                          <p className="text-xs text-amber-800 dark:text-amber-300">{secantResult.error}</p>
                        )
                      )}
                    </section>
                  )}

                  {qaWarnings.length > 0 && (
                    <section className={sectionCardClass} aria-label="Observaciones técnicas del ensayo triaxial">
                      <h5 className={sectionTitleClass}>Observaciones técnicas</h5>
                      <ul className="space-y-1.5 text-xs">
                        {qaWarnings.map((w, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300"
                          >
                            <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                            <span>{w}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* ============================================================== */}
          {/* TAB 4: 3.4 EXPORTACIÓN                                         */}
          {/* ============================================================== */}
          {activeTab === 'exportacion' && (
            <div role="tabpanel" className="space-y-4">
              <section className={sectionCardClass}>
                <h5 className={sectionTitleClass}>Resumen del ensayo</h5>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="space-y-2 rounded-lg border border-navy-800 bg-navy-950 p-3.5 text-xs">
                    <h6 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Muestra y cabecera</h6>
                    <dl className="space-y-1">
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Código:</dt><dd className="font-mono font-bold text-slate-100">{code || '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Intervalo:</dt><dd className="font-mono text-slate-100">{interval[0] || '—'} – {interval[1] || '—'} m</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Litología:</dt><dd className="font-mono text-slate-100">{[details.lito1, details.lito2, details.lito3].filter(Boolean).join(' / ') || '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Fecha:</dt><dd className="font-mono text-slate-100">{details.date || '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Operador:</dt><dd className="font-mono text-slate-100">{details.operator || '—'}</dd></div>
                    </dl>
                  </div>

                  <div className="space-y-2 rounded-lg border border-navy-800 bg-navy-950 p-3.5 text-xs">
                    <h6 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Probetas y condición</h6>
                    <dl className="space-y-1">
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Probetas:</dt><dd className="font-mono text-slate-100">{specimens.length}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Origen:</dt><dd className="text-slate-100">{SOURCE_OPTIONS.find(o => o.id === readingSource)?.label}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Textura / alt.:</dt><dd className="text-slate-100">{textura || '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Lecturas:</dt><dd className="font-mono text-slate-100">{readings.length}</dd></div>
                    </dl>
                  </div>

                  <div className="space-y-2 rounded-lg border border-navy-800 bg-navy-950 p-3.5 text-xs">
                    <h6 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Mohr-Coulomb (σ1–σ3)</h6>
                    <dl className="space-y-1 font-mono">
                      <div className="flex justify-between gap-2"><dt className="font-sans text-slate-400">Cohesión c:</dt><dd className="text-slate-100">{fit ? `${fit.c.toFixed(2)} MPa` : '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="font-sans text-slate-400">Fricción φ:</dt><dd className="text-slate-100">{fit ? `${fit.phi.toFixed(2)}°` : '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="font-sans text-slate-400">k / b:</dt><dd className="text-slate-100">{fit ? `${fit.k.toFixed(3)} / ${fit.b.toFixed(2)}` : '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="font-sans text-slate-400">R²:</dt><dd className="text-slate-100">{fit && fit.r2 !== null ? fit.r2.toFixed(4) : '—'}</dd></div>
                    </dl>
                  </div>
                </div>
              </section>

              <section className={sectionCardClass}>
                <h5 className={sectionTitleClass}>Revisión y descarga de archivos</h5>
                <ProposalField label="Observaciones QA/QC y respaldo">
                  <textarea
                    rows={3}
                    maxLength={2000}
                    className={fieldClass}
                    value={qaqcObservaciones}
                    onChange={e => setQaqcObservaciones(e.target.value)}
                  />
                </ProposalField>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-sky-500"
                    checked={qaqcConfirmado}
                    onChange={e => setQaqcConfirmado(e.target.checked)}
                  />
                  He revisado geometría, esfuerzos, exclusiones y ajuste Mohr-Coulomb.
                </label>

                <div className="flex flex-wrap items-center gap-2 border-t border-navy-800 pt-3">
                  <button
                    type="button"
                    className={buttonClass}
                    disabled={!hasValidResults}
                    onClick={() =>
                      downloadCsvFile(
                        `Resumen_TX_${code || 'simulacion'}.csv`,
                        summaryColumns,
                        mergedExportSummary as unknown as Record<string, unknown>[],
                      )
                    }
                  >
                    <Download size={14} aria-hidden="true" /> Resumen CSV
                  </button>
                  {readings.length > 0 && (
                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() =>
                        downloadCsvFile(
                          `Lecturas_procesadas_TX_${code || 'simulacion'}.csv`,
                          readingExportColumns,
                          readings as unknown as Record<string, unknown>[],
                        )
                      }
                    >
                      <Download size={14} aria-hidden="true" /> Lecturas CSV
                    </button>
                  )}
                  {paramRow && (
                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() =>
                        downloadCsvFile(
                          `Parametros_TX_${code || 'simulacion'}.csv`,
                          paramColumns,
                          [paramRow],
                        )
                      }
                    >
                      <Download size={14} aria-hidden="true" /> Parámetros CSV
                    </button>
                  )}
                  <button type="button" className={buttonClass} disabled={!hasValidResults} onClick={exportExcel}>
                    <FileSpreadsheet size={14} aria-hidden="true" /> Excel (.xlsx)
                  </button>
                  <button type="button" className={buttonClass} disabled={!hasValidResults} onClick={exportJson}>
                    <CheckCircle2 size={14} aria-hidden="true" /> JSON
                  </button>
                  <button type="button" className={buttonClass} disabled>
                    <Save size={14} aria-hidden="true" /> Guardar en base de datos
                  </button>
                </div>
              </section>
            </div>
          )}
        </div>
      )}
      {registroMode === 'lecturas' && renderReport(observacionesGenerales, {
        sections: () => triaxialReport({
          specimenFields: [
            ['Operador', details.operator], ['Textura / alteración / anisotropía', textura],
            ['Observaciones de preparación y ejecución', observacionesGenerales],
          ],
          readingFields: [
            ['Origen', SOURCE_OPTIONS.find(option => option.id === readingSource)?.label],
            ['Variable axial', TX_AXIAL_MODES[effectiveAxialMode].label],
            ['Archivo', readingSource === 'importar' ? importedFile?.name : null],
            ['Umbral σ1 (MPa)', sigma1ThresholdNum], ['Variación máxima σ3 (MPa)', maxSigma3VarNum],
          ],
          review: [
            ['Observaciones QA/QC y respaldo', qaqcObservaciones], ['Revisión preliminar confirmada', qaqcConfirmado],
            ['Lecturas procesadas', readings.length], ['Probetas', specimensRaw.length],
          ],
          specimens: specimensRaw, geometry: specimens, rawReadings: activeRawReadings, readings, results: summaryRows,
          specimenError: specimenImportError || processedSpecimens.error, readingError: importError || processedReadings.error,
          fit, fitError: fitResult.error, threshold: sigma1ThresholdNum,
          elasticFields: secantResult.constants ? [
            ['Probeta', activeSecantProbeta], ['Tiempo inicial (s)', resolvedT0], ['Tiempo final (s)', resolvedT1],
            ['E secante (GPa)', secantResult.constants.eSecanteGPa], ['ν secante', secantResult.constants.nuSecante],
            ['Incluir en JSON', includeElasticInExport],
          ] : [],
          elasticError: secantResult.error, warnings: qaWarnings,
        }),
      })}
    </div>
  );
}
