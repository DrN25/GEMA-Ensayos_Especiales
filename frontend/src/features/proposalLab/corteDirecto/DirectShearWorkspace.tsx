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
import {
  CD_ALTERATION_OPTIONS,
  CD_AREA_MODE_OPTIONS,
  CD_CEMENTATION_OPTIONS,
  CD_HUMIDITY_OPTIONS,
  CD_JRC_OPTIONS,
  CD_METHOD_OPTIONS,
  CD_NORMAL_CONTROL_OPTIONS,
  FILL_CATALOG_OPTIONS,
  ROUGHNESS_CATALOG_OPTIONS,
  STRUCTURE_CATALOG_OPTIONS,
} from '../catalogs';
import { ProposalField, StepperDecimalInput } from '../ProposalTable';
import {
  buttonClass,
  fieldClass,
  proposalNumber,
  sectionCardClass,
  sectionTitleClass,
} from '../proposalUtils';
import { MohrCoulombChart, StageCurvesDeck, type MohrPointItem } from './DirectShearCharts';
import DirectShearSummaryMode from './DirectShearSummaryMode';
import { directShearReport } from './directShearReport';
import {
  buildStageSummaries,
  downloadCsvFile,
  downloadJsonFile,
  downloadWorkbookFile,
  emptyReadingRow,
  EXAMPLE_READINGS_4_STAGES,
  fitMohrCoulomb,
  groupByStage,
  guessColumnMapping,
  LOAD_COLUMNS_FIXED_AREA,
  LOAD_COLUMNS_PER_ROW_AREA,
  parseSpreadsheetFile,
  processReadings,
  runReadingsDiagnostics,
  STRESS_COLUMNS,
  SYNTHETIC_DEMO_READINGS,
  type AreaTreatment,
  type DiagnosticAlert,
  type InputUnits,
  type RawReadingRow,
  type ReadingSource,
  type RegistroMode,
  type ResidualWindowSelection,
} from './directShearMath';

export interface DirectShearSharedDetails {
  operator: string;
  date: string;
  lito1: string;
  lito2: string;
  lito3: string;
}

export interface DirectShearWorkspaceProps {
  code: string;
  borehole?: string;
  project?: string;
  interval: [string, string];
  details: DirectShearSharedDetails;
  renderReport: RenderLaboratoryReport;
}

type CdTabId = 'probeta' | 'lecturas' | 'resultados' | 'exportacion';

export default function DirectShearWorkspace({
  code,
  borehole,
  project,
  interval,
  details,
  renderReport,
}: DirectShearWorkspaceProps) {
  const [registroMode, setRegistroMode] = useState<RegistroMode>('lecturas');
  const [activeTab, setActiveTab] = useState<CdTabId>('probeta');

  // Probeta
  const [modelo, setModelo] = useState('');
  const [serie, setSerie] = useState('');
  const [metodo, setMetodo] = useState<string>(CD_METHOD_OPTIONS[0]);
  const [humedad, setHumedad] = useState<string>(CD_HUMIDITY_OPTIONS[0]);
  const [controlNormal, setControlNormal] = useState<string>(CD_NORMAL_CONTROL_OPTIONS[0]);
  const [diametroMm, setDiametroMm] = useState('63.50');
  const [longitudMm, setLongitudMm] = useState('140.00');
  const [areaInicialMm2, setAreaInicialMm2] = useState('0.00');
  const [areaMode, setAreaMode] = useState<AreaTreatment>('fija');
  const [metodoArea, setMetodoArea] = useState('');

  const [estructura, setEstructura] = useState('JN');
  const [rugosidad, setRugosidad] = useState('1');
  const [jrc, setJrc] = useState('No determinado');
  const [rellenoTipo, setRellenoTipo] = useState('cwf');
  const [rellenoEspesorMm, setRellenoEspesorMm] = useState('0');
  const [cementacion, setCementacion] = useState<string>(CD_CEMENTATION_OPTIONS[0]);
  const [alteracion, setAlteracion] = useState<string>(CD_ALTERATION_OPTIONS[0]);
  const [observacionesCorte, setObservacionesCorte] = useState('');

  // Ejecución y lecturas
  const [velocidadCorte, setVelocidadCorte] = useState('0.00');
  const [metodoEnsayo, setMetodoEnsayo] = useState('ASTM D5607 / ISRM Suggested Method');
  const [readingSource, setReadingSource] = useState<ReadingSource>('ejemplo_informe');
  const [inputUnits, setInputUnits] = useState<InputUnits>('esfuerzos');
  const [manualRows, setManualRows] = useState<RawReadingRow[]>(() => [emptyReadingRow('1')]);
  const [showRawPreview, setShowRawPreview] = useState(false);

  const [importedFile, setImportedFile] = useState<{
    name: string;
    headers: string[];
    rows: Record<string, string>[];
    mapping: Record<string, string>;
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [shearThreshold, setShearThreshold] = useState('');

  // Resultados y ventana residual
  const [residualWindows, setResidualWindows] = useState<Record<number, ResidualWindowSelection>>({});
  const [includedOverrides, setIncludedOverrides] = useState<Record<number, { pico?: boolean; residual?: boolean }>>({});
  const [expandedResidualStage, setExpandedResidualStage] = useState<number | null>(null);

  // Exportación
  const [qaqcObservaciones, setQaqcObservaciones] = useState('');
  const [qaqcConfirmado, setQaqcConfirmado] = useState(false);

  const expectedImportColumns = useMemo(() => {
    if (inputUnits === 'esfuerzos') return STRESS_COLUMNS;
    return areaMode === 'por_lectura' ? LOAD_COLUMNS_PER_ROW_AREA : LOAD_COLUMNS_FIXED_AREA;
  }, [inputUnits, areaMode]);

  const effectiveUnits: 'esfuerzos' | 'cargas' =
    readingSource === 'ejemplo_informe'
      ? 'esfuerzos'
      : readingSource === 'sintetico'
        ? 'cargas'
        : inputUnits;

  const effectiveAreaTreatment: AreaTreatment =
    readingSource === 'sintetico' ? 'por_lectura' : areaMode;

  const activeRawRows: RawReadingRow[] = useMemo(() => {
    if (readingSource === 'ejemplo_informe') return EXAMPLE_READINGS_4_STAGES;
    if (readingSource === 'sintetico') return SYNTHETIC_DEMO_READINGS;
    if (readingSource === 'manual') return manualRows;
    if (!importedFile) return [];
    return importedFile.rows.map(r => {
      const out: RawReadingRow = {
        etapa: '',
        tiempo_s: '',
        despl_normal_mm: '',
        despl_cortante_mm: '',
      };
      for (const col of expectedImportColumns) {
        const mappedHeader = importedFile.mapping[col];
        if (mappedHeader) (out as unknown as Record<string, string>)[col] = r[mappedHeader] ?? '';
      }
      return out;
    });
  }, [readingSource, manualRows, importedFile, expectedImportColumns]);

  const fixedAreaNumber = proposalNumber(areaInicialMm2);

  const processedResult = useMemo(
    () => processReadings(activeRawRows, effectiveUnits, effectiveAreaTreatment, fixedAreaNumber),
    [activeRawRows, effectiveUnits, effectiveAreaTreatment, fixedAreaNumber],
  );

  const readings = processedResult.readings;
  const isDemoSource = readingSource === 'ejemplo_informe' || readingSource === 'sintetico';
  const thresholdNumber = proposalNumber(shearThreshold);

  const readingDiagnostics = useMemo(
    () => (readings.length > 0 ? runReadingsDiagnostics(readings, thresholdNumber) : []),
    [readings, thresholdNumber],
  );

  const stageSummaries = useMemo(
    () => (readings.length > 0 ? buildStageSummaries(readings, residualWindows, includedOverrides) : []),
    [readings, residualWindows, includedOverrides],
  );

  const groupedReadings = useMemo(() => groupByStage(readings), [readings]);

  const peakFit = useMemo(() => {
    const pts = stageSummaries
      .filter(s => s.incluir_pico)
      .map(s => ({ x: s.sigma_pico_MPa, y: s.tau_pico_MPa }));
    return fitMohrCoulomb(pts);
  }, [stageSummaries]);

  const residualFit = useMemo(() => {
    const pts = stageSummaries
      .filter(s => s.incluir_residual && s.sigma_residual_MPa !== null && s.tau_residual_MPa !== null)
      .map(s => ({ x: s.sigma_residual_MPa as number, y: s.tau_residual_MPa as number }));
    return fitMohrCoulomb(pts);
  }, [stageSummaries]);

  const mohrPoints: MohrPointItem[] = useMemo(() => {
    const pts: MohrPointItem[] = [];
    for (const s of stageSummaries) {
      pts.push({
        etapa: s.etapa,
        sigma: s.sigma_pico_MPa,
        tau: s.tau_pico_MPa,
        series: 'pico',
        included: s.incluir_pico,
      });
      if (s.sigma_residual_MPa !== null && s.tau_residual_MPa !== null) {
        pts.push({
          etapa: s.etapa,
          sigma: s.sigma_residual_MPa,
          tau: s.tau_residual_MPa,
          series: 'residual',
          included: s.incluir_residual,
        });
      }
    }
    return pts;
  }, [stageSummaries]);

  const technicalAlerts: DiagnosticAlert[] = useMemo(() => {
    const list: DiagnosticAlert[] = [...readingDiagnostics];
    if (readings.length > 0) {
      if (metodo.startsWith('Multietapa')) {
        list.push({ nivel: 'INFO', observacion: 'Multietapa: revisar efecto del daño acumulado entre etapas.' });
      }
      if (controlNormal.startsWith('Rigidez')) {
        list.push({ nivel: 'INFO', observacion: 'CNS: verificar ajuste al método y trayectoria de carga.' });
      }
      if (peakFit && (peakFit.c < 0 || peakFit.m < 0)) {
        list.push({ nivel: 'ALERTA', observacion: 'Ajuste pico con intercepto o pendiente negativa.' });
      }
      if (residualFit && (residualFit.c < 0 || residualFit.m < 0)) {
        list.push({ nivel: 'ALERTA', observacion: 'Ajuste residual con intercepto o pendiente negativa.' });
      }
      if (stageSummaries.some(s => s.tau_residual_MPa !== null && s.tau_residual_MPa > s.tau_pico_MPa)) {
        list.push({ nivel: 'ALERTA', observacion: 'Esfuerzo residual superior al pico en alguna etapa.' });
      }
    }
    return list;
  }, [readingDiagnostics, readings.length, metodo, controlNormal, peakFit, residualFit, stageSummaries]);

  const handleSpreadsheetImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError(null);
    try {
      const parsed = await parseSpreadsheetFile(file);
      const mapping = guessColumnMapping(expectedImportColumns, parsed.headers);
      setImportedFile({ name: file.name, ...parsed, mapping });
    } catch (err) {
      setImportedFile(null);
      setImportError(err instanceof Error ? err.message : 'No se pudo procesar el archivo importado.');
    }
  };

  const handleSourceChange = (source: ReadingSource) => {
    setReadingSource(source);
    setResidualWindows({});
    setIncludedOverrides({});
    setExpandedResidualStage(null);
    if (source === 'ejemplo_informe') setInputUnits('esfuerzos');
    else if (source === 'sintetico') setInputUnits('cargas');
  };

  const handleUnitsChange = (units: InputUnits) => {
    setInputUnits(units);
    if (importedFile) {
      const nextCols =
        units === 'esfuerzos'
          ? STRESS_COLUMNS
          : areaMode === 'por_lectura'
            ? LOAD_COLUMNS_PER_ROW_AREA
            : LOAD_COLUMNS_FIXED_AREA;
      setImportedFile(prev =>
        prev ? { ...prev, mapping: guessColumnMapping(nextCols, prev.headers) } : null,
      );
    }
  };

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

  const fullExportMeta = {
    ...summaryMeta,
    modelo,
    serie,
    metodo,
    humedad,
    control_normal: controlNormal,
    diametro_mm: diametroMm,
    longitud_mm: longitudMm,
    area_corte_inicial_mm2: areaInicialMm2,
    tratamiento_area: areaMode,
    metodo_justificacion_area: metodoArea,
    estructura,
    rugosidad_isrm: rugosidad,
    jrc,
    relleno_tipo: rellenoTipo,
    relleno_espesor_mm: rellenoEspesorMm,
    cementacion,
    alteracion,
    observaciones_orientacion_corte: observacionesCorte,
    velocidad_corte_mm_min: velocidadCorte,
    metodo_referencia_ensayo: metodoEnsayo,
    origen_lecturas: readingSource,
    unidades_entrada: effectiveUnits,
    observaciones_qaqc: qaqcObservaciones,
    confirmado_preliminar: qaqcConfirmado,
  };

  const exportJson = () => {
    downloadJsonFile(`registro_CD_${code || 'simulacion'}.json`, {
      simulacion: true,
      meta: fullExportMeta,
      lecturas_originales: activeRawRows,
      lecturas_procesadas: readings,
      etapas: stageSummaries,
      alertas: technicalAlerts,
      ajustes: { pico: peakFit, residual: residualFit },
    });
  };

  const exportExcel = () => {
    downloadWorkbookFile(`resultados_CD_${code || 'simulacion'}.xlsx`, [
      {
        name: 'Datos generales',
        rows: Object.entries(fullExportMeta).map(([campo, valor]) => ({
          Campo: campo,
          Valor: Array.isArray(valor) ? valor.join(' / ') : String(valor ?? ''),
        })),
      },
      { name: 'Lecturas', rows: readings as unknown as Record<string, unknown>[] },
      { name: 'Etapas', rows: stageSummaries as unknown as Record<string, unknown>[] },
      { name: 'QAQC', rows: technicalAlerts as unknown as Record<string, unknown>[] },
      {
        name: 'Ajustes',
        rows: [
          ...(peakFit ? [{ condicion: 'pico', ...peakFit }] : []),
          ...(residualFit ? [{ condicion: 'residual', ...residualFit }] : []),
        ],
      },
    ]);
  };

  const tabs: { id: CdTabId; label: string; icon: typeof Layers }[] = [
    { id: 'probeta', label: '3.1 Probeta', icon: Layers },
    { id: 'lecturas', label: '3.2 Ejecución y lecturas', icon: Activity },
    { id: 'resultados', label: '3.3 Resultados', icon: BarChart3 },
    { id: 'exportacion', label: '3.4 Exportación', icon: Table2 },
  ];

  return (
    <div className="space-y-4 border-t border-navy-800 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h4 className="text-sm font-bold text-slate-100">Corte Directo</h4>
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
        <DirectShearSummaryMode meta={summaryMeta} renderReport={renderReport} />
      ) : (
        <div className="space-y-4">
          <div role="tablist" aria-label="Secciones de Corte Directo" className="grid grid-cols-2 gap-1 rounded-xl border border-navy-800 bg-navy-900/60 p-1 lg:grid-cols-4">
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

          {/* ========================================================== */}
          {/* TAB 1: PROBETA                                             */}
          {/* ========================================================== */}
          {activeTab === 'probeta' && (
            <div role="tabpanel" className="space-y-4">
              <section className={sectionCardClass}>
                <h5 className={sectionTitleClass}>Equipo y método</h5>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <ProposalField label="Modelo">
                    <input className={fieldClass} maxLength={50} value={modelo} onChange={e => setModelo(e.target.value)} />
                  </ProposalField>
                  <ProposalField label="Serie / identificación">
                    <input className={fieldClass} maxLength={25} value={serie} onChange={e => setSerie(e.target.value)} />
                  </ProposalField>
                  <ProposalField label="Método">
                    <select className={fieldClass} value={metodo} onChange={e => setMetodo(e.target.value)}>
                      {CD_METHOD_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </ProposalField>
                  <ProposalField label="Humedad">
                    <select className={fieldClass} value={humedad} onChange={e => setHumedad(e.target.value)}>
                      {CD_HUMIDITY_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </ProposalField>
                  <ProposalField label="Control normal">
                    <select className={fieldClass} value={controlNormal} onChange={e => setControlNormal(e.target.value)}>
                      {CD_NORMAL_CONTROL_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </ProposalField>
                </div>
              </section>

              <section className={sectionCardClass}>
                <h5 className={sectionTitleClass}>Geometría y área de corte</h5>
                <div className="grid gap-3 sm:grid-cols-3">
                  <ProposalField label="Diámetro (mm)">
                    <StepperDecimalInput id="cd-diametro" label="Diámetro (mm)" value={diametroMm} onChange={setDiametroMm} />
                  </ProposalField>
                  <ProposalField label="Longitud (mm)">
                    <StepperDecimalInput id="cd-longitud" label="Longitud (mm)" value={longitudMm} onChange={setLongitudMm} />
                  </ProposalField>
                  <ProposalField label="Área de corte inicial (mm²)">
                    <StepperDecimalInput id="cd-area" label="Área de corte inicial (mm²)" value={areaInicialMm2} onChange={setAreaInicialMm2} />
                  </ProposalField>
                </div>

                <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold text-slate-400">Tratamiento del área</span>
                    <div className="flex flex-wrap gap-2">
                      {CD_AREA_MODE_OPTIONS.map(opt => (
                        <label
                          key={opt.value}
                          className={
                            'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ' +
                            (areaMode === opt.value
                              ? 'border-sky-500/50 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                              : 'border-navy-800 bg-navy-950 text-slate-300 hover:bg-navy-900')
                          }
                        >
                          <input
                            type="radio"
                            name="cd-area-mode"
                            value={opt.value}
                            checked={areaMode === opt.value}
                            onChange={() => setAreaMode(opt.value)}
                            className="h-3.5 w-3.5 accent-sky-500"
                          />
                          {opt.label}
                        </label>
                      ))}
                    </div>
                  </div>
                  <ProposalField label="Método / justificación de área">
                    <input
                      className={fieldClass}
                      maxLength={120}
                      value={metodoArea}
                      onChange={e => setMetodoArea(e.target.value)}
                    />
                  </ProposalField>
                </div>
              </section>

              <section className={sectionCardClass}>
                <h5 className={sectionTitleClass}>Discontinuidad y observaciones</h5>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  <ProposalField label="Estructura">
                    <select className={fieldClass} value={estructura} onChange={e => setEstructura(e.target.value)}>
                      {STRUCTURE_CATALOG_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </ProposalField>
                  <ProposalField label="Rugosidad">
                    <select className={fieldClass} value={rugosidad} onChange={e => setRugosidad(e.target.value)}>
                      {ROUGHNESS_CATALOG_OPTIONS.map(opt => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                  </ProposalField>
                  <ProposalField label="JRC">
                    <select className={fieldClass} value={jrc} onChange={e => setJrc(e.target.value)}>
                      {CD_JRC_OPTIONS.map(opt => (
                        <option key={opt} value={opt}>{opt}</option>
                      ))}
                    </select>
                  </ProposalField>
                  <div className="min-w-0 space-y-1.5 sm:col-span-2 lg:col-span-1">
                    <span className="block text-xs font-semibold text-slate-400">Relleno / espesor (mm)</span>
                    <div className="grid grid-cols-[minmax(0,1fr)_5.5rem] gap-2">
                      <select
                        aria-label="Tipo de relleno"
                        className={fieldClass}
                        value={rellenoTipo}
                        onChange={e => setRellenoTipo(e.target.value)}
                      >
                        {FILL_CATALOG_OPTIONS.map(opt => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                      <input
                        aria-label="Espesor del relleno (mm)"
                        className={fieldClass + ' text-right font-mono tabular-nums'}
                        inputMode="decimal"
                        placeholder="mm"
                        value={rellenoEspesorMm}
                        onChange={e => setRellenoEspesorMm(e.target.value.replace(',', '.'))}
                      />
                    </div>
                  </div>
                  <ProposalField label="Cementación">
                    <select className={fieldClass} value={cementacion} onChange={e => setCementacion(e.target.value)}>
                      {CD_CEMENTATION_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </ProposalField>
                  <ProposalField label="Alteración">
                    <select className={fieldClass} value={alteracion} onChange={e => setAlteracion(e.target.value)}>
                      {CD_ALTERATION_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                    </select>
                  </ProposalField>
                </div>

                <ProposalField label="Observaciones, orientación y dirección de corte">
                  <textarea
                    rows={2}
                    maxLength={1500}
                    className={fieldClass}
                    value={observacionesCorte}
                    onChange={e => setObservacionesCorte(e.target.value)}
                  />
                </ProposalField>
              </section>
            </div>
          )}

          {/* ========================================================== */}
          {/* TAB 2: EJECUCIÓN Y LECTURAS                                */}
          {/* ========================================================== */}
          {activeTab === 'lecturas' && (
            <div role="tabpanel" className="space-y-4">
              <section className={sectionCardClass}>
                <h5 className={sectionTitleClass}>Configuración de lectura</h5>
                <div className="grid gap-3 sm:grid-cols-2">
                  <ProposalField label="Velocidad de corte (mm/min)">
                    <input
                      type="text"
                      inputMode="decimal"
                      className={fieldClass + ' text-right font-mono tabular-nums'}
                      value={velocidadCorte}
                      onChange={e => setVelocidadCorte(e.target.value.replace(',', '.'))}
                    />
                  </ProposalField>
                  <ProposalField label="Método / referencia de ensayo">
                    <input
                      className={fieldClass}
                      maxLength={120}
                      value={metodoEnsayo}
                      onChange={e => setMetodoEnsayo(e.target.value)}
                    />
                  </ProposalField>
                </div>

                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold text-slate-400">Origen de lecturas</span>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          { id: 'ejemplo_informe', label: 'Ejemplo informe (4 etapas)' },
                          { id: 'manual', label: 'Registro manual' },
                          { id: 'importar', label: 'Importar archivo' },
                          { id: 'sintetico', label: 'Demostración sintética' },
                        ] as const
                      ).map(opt => (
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
                      <span className="block text-xs font-semibold text-slate-400">Unidades</span>
                      <div className="inline-flex rounded-lg border border-navy-800 bg-navy-950 p-0.5 text-xs">
                        <button
                          type="button"
                          disabled={isDemoSource}
                          aria-pressed={effectiveUnits === 'esfuerzos'}
                          className={
                            'rounded-md px-2.5 py-1.5 font-semibold disabled:opacity-50 ' +
                            (effectiveUnits === 'esfuerzos' ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'text-slate-400')
                          }
                          onClick={() => handleUnitsChange('esfuerzos')}
                        >
                          Esfuerzos (MPa)
                        </button>
                        <button
                          type="button"
                          disabled={isDemoSource}
                          aria-pressed={effectiveUnits === 'cargas'}
                          className={
                            'rounded-md px-2.5 py-1.5 font-semibold disabled:opacity-50 ' +
                            (effectiveUnits === 'cargas' ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'text-slate-400')
                          }
                          onClick={() => handleUnitsChange('cargas')}
                        >
                          Cargas (kN)
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() => downloadCsvFile('plantilla_CD.csv', expectedImportColumns, [])}
                    >
                      <Download size={13} aria-hidden="true" /> Plantilla CSV
                    </button>
                  </div>
                </div>

                {isDemoSource && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy-800 bg-navy-950 px-3 py-2 text-xs text-slate-300">
                    <span>
                      {readingSource === 'ejemplo_informe'
                        ? 'Ejemplo informe: 60 lecturas en 4 etapas (MPa).'
                        : 'Demostración sintética: 50 lecturas en 5 etapas (kN, 3000 mm²).'}
                    </span>
                    <button
                      type="button"
                      className={buttonClass}
                      onClick={() =>
                        downloadCsvFile(
                          readingSource === 'ejemplo_informe' ? 'lecturas_ejemplo_4_etapas.csv' : 'lecturas_sinteticas.csv',
                          readingSource === 'ejemplo_informe' ? STRESS_COLUMNS : LOAD_COLUMNS_PER_ROW_AREA,
                          activeRawRows as unknown as Record<string, unknown>[],
                        )
                      }
                    >
                      <Download size={13} aria-hidden="true" /> Descargar CSV
                    </button>
                  </div>
                )}

                {readingSource === 'importar' && (
                  <div className="space-y-3 rounded-lg border border-navy-800 bg-navy-950 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className={buttonClass + ' cursor-pointer'}>
                        <Upload size={14} aria-hidden="true" /> Seleccionar CSV / XLSX
                        <input type="file" accept=".csv,.xlsx,.xls" className="sr-only" onChange={handleSpreadsheetImport} />
                      </label>
                      {importedFile && (
                        <span className="text-xs text-slate-300">
                          <strong className="font-mono text-slate-100">{importedFile.name}</strong> ({importedFile.rows.length} filas)
                        </span>
                      )}
                    </div>
                    {importError && (
                      <p role="alert" className="text-xs text-red-700 dark:text-red-400">{importError}</p>
                    )}
                    {importedFile && (
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                        {expectedImportColumns.map(col => (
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
                            {expectedImportColumns.map(col => (
                              <th key={col} className="min-w-28 px-2 py-2 font-mono">{col}</th>
                            ))}
                            <th className="px-2 py-2">Acción</th>
                          </tr>
                        </thead>
                        <tbody>
                          {manualRows.map((row, idx) => (
                            <tr key={idx} className="border-t border-navy-800">
                              <td className="px-2 py-1.5 text-slate-400">{idx + 1}</td>
                              {expectedImportColumns.map(col => (
                                <td key={col} className="px-1.5 py-1.5">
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
                                </td>
                              ))}
                              <td className="px-2 py-1.5">
                                <button
                                  type="button"
                                  disabled={manualRows.length <= 1}
                                  aria-label={'Quitar lectura ' + (idx + 1)}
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
                          const lastStage = manualRows[manualRows.length - 1]?.etapa || '1';
                          setManualRows(prev => [...prev, emptyReadingRow(lastStage)]);
                        }}
                      >
                        <Plus size={13} aria-hidden="true" /> Agregar fila
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() => {
                          const maxStage = Math.max(0, ...manualRows.map(r => Number(r.etapa) || 0));
                          setManualRows(prev => [...prev, emptyReadingRow(String(maxStage + 1))]);
                        }}
                      >
                        <Plus size={13} aria-hidden="true" /> Nueva etapa
                      </button>
                      <button
                        type="button"
                        className={buttonClass}
                        onClick={() => setManualRows([emptyReadingRow('1')])}
                      >
                        <Eraser size={13} aria-hidden="true" /> Limpiar tabla
                      </button>
                    </div>
                  </div>
                )}

                {processedResult.error && (
                  <p role="alert" className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-400">
                    <CircleAlert size={14} aria-hidden="true" /> {processedResult.error}
                  </p>
                )}
              </section>

              {readings.length > 0 && (
                <>
                  <section className={sectionCardClass}>
                    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-navy-800/80 pb-2.5">
                      <h5 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                        Curvas y lecturas procesadas
                      </h5>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="flex items-center gap-2 text-xs text-slate-400">
                          <span>Umbral τ (MPa)</span>
                          <input
                            inputMode="decimal"
                            placeholder="Opcional"
                            className="w-24 rounded-lg border border-navy-800 bg-navy-950 px-2.5 py-1 text-right font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
                            value={shearThreshold}
                            onChange={e => setShearThreshold(e.target.value.replace(',', '.'))}
                          />
                        </label>
                      </div>
                    </div>

                    <div className="rounded-lg border border-navy-800 bg-navy-950">
                      <button
                        type="button"
                        aria-expanded={showRawPreview}
                        className="flex w-full items-center justify-between px-3.5 py-2 text-left text-xs font-semibold text-slate-200 hover:bg-navy-900/50"
                        onClick={() => setShowRawPreview(prev => !prev)}
                      >
                        <span className="flex items-center gap-2">
                          {showRawPreview ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                          Lecturas procesadas ({readings.length} filas · {groupedReadings.size} etapas)
                        </span>
                        <span className="font-mono text-slate-400">{showRawPreview ? 'Ocultar' : 'Mostrar'}</span>
                      </button>
                      {showRawPreview && (
                        <div className="max-h-72 overflow-auto border-t border-navy-800">
                          <table className="w-full text-right text-xs font-mono tabular-nums">
                            <thead className="sticky top-0 bg-navy-900 text-slate-400">
                              <tr>
                                <th className="px-3 py-2 text-center">Etapa</th>
                                <th className="px-3 py-2">t (s)</th>
                                <th className="px-3 py-2">σn (MPa)</th>
                                <th className="px-3 py-2">τ (MPa)</th>
                                <th className="px-3 py-2">δv (mm)</th>
                                <th className="px-3 py-2">δh (mm)</th>
                                {effectiveUnits === 'cargas' && (
                                  <>
                                    <th className="px-3 py-2">Fn (kN)</th>
                                    <th className="px-3 py-2">Ft (kN)</th>
                                    <th className="px-3 py-2">Área (mm²)</th>
                                  </>
                                )}
                              </tr>
                            </thead>
                            <tbody>
                              {readings.map((r, i) => (
                                <tr key={`${r.etapa}-${r.tiempo_s}-${i}`} className="border-t border-navy-800/70">
                                  <td className="px-3 py-1.5 text-center font-bold text-slate-100">{r.etapa}</td>
                                  <td className="px-3 py-1.5 text-slate-300">{r.tiempo_s}</td>
                                  <td className="px-3 py-1.5 text-slate-100">{r.sigma_MPa.toFixed(3)}</td>
                                  <td className="px-3 py-1.5 font-semibold text-sky-600 dark:text-sky-400">{r.tau_MPa.toFixed(3)}</td>
                                  <td className="px-3 py-1.5 text-slate-300">{r.despl_normal_mm.toFixed(3)}</td>
                                  <td className="px-3 py-1.5 text-slate-300">{r.despl_cortante_mm.toFixed(3)}</td>
                                  {effectiveUnits === 'cargas' && (
                                    <>
                                      <td className="px-3 py-1.5 text-slate-300">{r.fuerza_normal_kN?.toFixed(3)}</td>
                                      <td className="px-3 py-1.5 text-slate-300">{r.fuerza_cortante_kN?.toFixed(3)}</td>
                                      <td className="px-3 py-1.5 text-slate-300">{r.area_mm2?.toFixed(1)}</td>
                                    </>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>

                    <StageCurvesDeck readings={readings} shearThresholdMpa={thresholdNumber} />
                  </section>

                  <section className={sectionCardClass} aria-label="Alertas automáticas de lecturas">
                    <h5 className={sectionTitleClass}>
                      Alertas automáticas de lecturas ({readingDiagnostics.length})
                    </h5>
                    {readingDiagnostics.length === 0 ? (
                      <p className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 size={14} aria-hidden="true" /> Sin alertas automáticas.
                      </p>
                    ) : (
                      <div className="max-h-48 overflow-auto rounded-lg border border-navy-800 bg-navy-950">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-navy-900 text-slate-400">
                            <tr>
                              <th className="px-3 py-1.5">Etapa</th>
                              <th className="px-3 py-1.5 text-right">Tiempo (s)</th>
                              <th className="px-3 py-1.5">Observación</th>
                            </tr>
                          </thead>
                          <tbody>
                            {readingDiagnostics.map((a, idx) => (
                              <tr key={idx} className="border-t border-navy-800">
                                <td className="px-3 py-1.5 font-mono font-bold text-slate-100">{a.etapa}</td>
                                <td className="px-3 py-1.5 text-right font-mono text-slate-300">{a.tiempo_s}</td>
                                <td className="px-3 py-1.5 text-amber-800 dark:text-amber-300">{a.observacion}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                </>
              )}
            </div>
          )}

          {/* ========================================================== */}
          {/* TAB 3: RESULTADOS Y ENVOLVENTE                             */}
          {/* ========================================================== */}
          {activeTab === 'resultados' && (
            <div role="tabpanel" className="space-y-4">
              {readings.length === 0 ? (
                <section className={sectionCardClass}>
                  <p className="text-xs text-slate-400">
                    Carga lecturas válidas en la pestaña Ejecución y lecturas para calcular los resultados y la envolvente Mohr-Coulomb.
                  </p>
                </section>
              ) : (
                <>
                  <section className={sectionCardClass}>
                    <h5 className={sectionTitleClass}>Selección de ventana residual por etapa</h5>
                    <div className="space-y-2">
                      {stageSummaries.map(stage => {
                        const stageReadings = groupedReadings.get(stage.etapa) ?? [];
                        const isOpen = expandedResidualStage === stage.etapa;
                        const sel = residualWindows[stage.etapa] ?? {
                          enabled: false,
                          fromTime: Math.min(stage.tiempo_max_s, stage.tiempo_pico_s + 1),
                          toTime: stage.tiempo_max_s,
                        };
                        return (
                          <div key={stage.etapa} className="rounded-lg border border-navy-800 bg-navy-950">
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-navy-900/50"
                              onClick={() => setExpandedResidualStage(isOpen ? null : stage.etapa)}
                            >
                              <span className="flex items-center gap-2 font-bold text-slate-100">
                                {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                Etapa {stage.etapa} · t_pico = {stage.tiempo_pico_s} s · τ_pico = {stage.tau_pico_MPa.toFixed(3)} MPa
                              </span>
                              <span
                                className={
                                  'rounded-full px-2 py-0.5 text-[11px] font-semibold ' +
                                  (stage.residual_valid
                                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                    : sel.enabled
                                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                      : 'bg-navy-900 text-slate-400')
                                }
                              >
                                {stage.residual_valid
                                  ? `Residual (${stage.residual_count} pts)`
                                  : sel.enabled
                                    ? 'Incompleta'
                                    : 'Sin residual'}
                              </span>
                            </button>

                            {isOpen && (
                              <div className="space-y-3 border-t border-navy-800 p-3 text-xs">
                                <label className="flex cursor-pointer items-center gap-2 font-semibold text-slate-200">
                                  <input
                                    type="checkbox"
                                    className="h-4 w-4 accent-orange-500"
                                    checked={sel.enabled}
                                    onChange={e =>
                                      setResidualWindows(prev => ({
                                        ...prev,
                                        [stage.etapa]: {
                                          enabled: e.target.checked,
                                          fromTime:
                                            stageReadings.find(r => r.tiempo_s > stage.tiempo_pico_s)?.tiempo_s ??
                                            stage.tiempo_pico_s,
                                          toTime: stage.tiempo_max_s,
                                        },
                                      }))
                                    }
                                  />
                                  Confirmar ventana residual estable
                                </label>

                                {sel.enabled && stage.tiempo_max_s > stage.tiempo_min_s && (
                                  <div className="grid gap-3 sm:grid-cols-2">
                                    <ProposalField label={`Desde t (s) [t_pico: ${stage.tiempo_pico_s} s]`}>
                                      <select
                                        className={fieldClass}
                                        value={String(sel.fromTime)}
                                        onChange={e =>
                                          setResidualWindows(prev => ({
                                            ...prev,
                                            [stage.etapa]: { ...sel, fromTime: Number(e.target.value) },
                                          }))
                                        }
                                      >
                                        {stageReadings.map(r => (
                                          <option key={r.tiempo_s} value={r.tiempo_s}>
                                            t = {r.tiempo_s} s (τ = {r.tau_MPa.toFixed(3)} MPa)
                                          </option>
                                        ))}
                                      </select>
                                    </ProposalField>
                                    <ProposalField label={`Hasta t (s) [máx: ${stage.tiempo_max_s} s]`}>
                                      <select
                                        className={fieldClass}
                                        value={String(sel.toTime)}
                                        onChange={e =>
                                          setResidualWindows(prev => ({
                                            ...prev,
                                            [stage.etapa]: { ...sel, toTime: Number(e.target.value) },
                                          }))
                                        }
                                      >
                                        {stageReadings.map(r => (
                                          <option key={r.tiempo_s} value={r.tiempo_s}>
                                            t = {r.tiempo_s} s (τ = {r.tau_MPa.toFixed(3)} MPa)
                                          </option>
                                        ))}
                                      </select>
                                    </ProposalField>
                                  </div>
                                )}

                                {sel.enabled && stage.residual_reason && (
                                  <p className="flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                                    <TriangleAlert size={13} aria-hidden="true" /> {stage.residual_reason}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <section className={sectionCardClass} aria-label="Resumen general por etapa">
                    <h5 className={sectionTitleClass}>Resumen general por etapa</h5>
                    <div className="overflow-x-auto rounded-lg border border-navy-800 bg-navy-950">
                      <table className="w-full text-right text-xs tabular-nums">
                        <thead className="bg-navy-900 text-slate-400">
                          <tr>
                            <th className="px-3 py-2 text-center">Etapa</th>
                            <th className="px-3 py-2">σn pico (MPa)</th>
                            <th className="px-3 py-2">τ pico (MPa)</th>
                            <th className="px-3 py-2">δh pico (mm)</th>
                            <th className="px-3 py-2">t pico (s)</th>
                            <th className="px-3 py-2 text-center">Lecturas</th>
                            <th className="px-3 py-2 text-center">Máx. final</th>
                            <th className="px-3 py-2">σn res. (MPa)</th>
                            <th className="px-3 py-2">τ res. (MPa)</th>
                            <th className="px-3 py-2 text-center">Pico</th>
                            <th className="px-3 py-2 text-center">Residual</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stageSummaries.map(s => (
                            <tr key={s.etapa} className={'border-t border-navy-800 ' + (!s.incluir_pico ? 'bg-red-500/5' : '')}>
                              <td className="px-3 py-2 text-center font-bold text-slate-100">{s.etapa}</td>
                              <td className="px-3 py-2 font-mono">{s.sigma_pico_MPa.toFixed(3)}</td>
                              <td className="px-3 py-2 font-mono font-semibold text-sky-600 dark:text-sky-400">{s.tau_pico_MPa.toFixed(3)}</td>
                              <td className="px-3 py-2 font-mono">{s.despl_pico_mm.toFixed(2)}</td>
                              <td className="px-3 py-2 font-mono">{s.tiempo_pico_s}</td>
                              <td className="px-3 py-2 text-center font-mono">{s.numero_lecturas}</td>
                              <td className="px-3 py-2 text-center">{s.maximo_al_final ? 'Sí' : 'No'}</td>
                              <td className="px-3 py-2 font-mono">{s.sigma_residual_MPa !== null ? s.sigma_residual_MPa.toFixed(3) : '—'}</td>
                              <td className="px-3 py-2 font-mono">{s.tau_residual_MPa !== null ? s.tau_residual_MPa.toFixed(3) : '—'}</td>
                              <td className="px-3 py-2 text-center">
                                <input
                                  type="checkbox"
                                  aria-label={`Incluir pico etapa ${s.etapa}`}
                                  className="h-4 w-4 accent-sky-500"
                                  checked={s.incluir_pico}
                                  onChange={e =>
                                    setIncludedOverrides(prev => ({
                                      ...prev,
                                      [s.etapa]: { ...prev[s.etapa], pico: e.target.checked },
                                    }))
                                  }
                                />
                              </td>
                              <td className="px-3 py-2 text-center">
                                <input
                                  type="checkbox"
                                  disabled={!s.residual_valid}
                                  aria-label={`Incluir residual etapa ${s.etapa}`}
                                  className="h-4 w-4 accent-orange-500 disabled:opacity-40"
                                  checked={s.incluir_residual}
                                  onChange={e =>
                                    setIncludedOverrides(prev => ({
                                      ...prev,
                                      [s.etapa]: { ...prev[s.etapa], residual: e.target.checked },
                                    }))
                                  }
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>

                  <section className={sectionCardClass}>
                    <h5 className={sectionTitleClass}>Parámetros y envolvente Mohr-Coulomb</h5>
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="rounded-lg border border-navy-800 bg-navy-950 p-3.5">
                        <h6 className="text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">Parámetros Pico</h6>
                        {peakFit ? (
                          <dl className="mt-2 grid grid-cols-3 gap-2 font-mono">
                            <div><dt className="text-[11px] font-sans text-slate-400">Cohesión c</dt><dd className="text-base font-bold text-slate-100">{peakFit.c.toFixed(3)} MPa</dd></div>
                            <div><dt className="text-[11px] font-sans text-slate-400">Fricción φ</dt><dd className="text-base font-bold text-slate-100">{peakFit.phi.toFixed(2)}°</dd></div>
                            <div><dt className="text-[11px] font-sans text-slate-400">R² ({peakFit.n} pts)</dt><dd className="text-base font-bold text-slate-100">{peakFit.r2 === null ? '—' : peakFit.r2.toFixed(4)}</dd></div>
                          </dl>
                        ) : (
                          <p className="mt-2 text-xs text-slate-400">Requiere ≥ 3 esfuerzos normales distintos.</p>
                        )}
                      </div>

                      <div className="rounded-lg border border-navy-800 bg-navy-950 p-3.5">
                        <h6 className="text-xs font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400">Parámetros Residual</h6>
                        {residualFit ? (
                          <dl className="mt-2 grid grid-cols-3 gap-2 font-mono">
                            <div><dt className="text-[11px] font-sans text-slate-400">Cohesión c</dt><dd className="text-base font-bold text-slate-100">{residualFit.c.toFixed(3)} MPa</dd></div>
                            <div><dt className="text-[11px] font-sans text-slate-400">Fricción φ</dt><dd className="text-base font-bold text-slate-100">{residualFit.phi.toFixed(2)}°</dd></div>
                            <div><dt className="text-[11px] font-sans text-slate-400">R² ({residualFit.n} pts)</dt><dd className="text-base font-bold text-slate-100">{residualFit.r2 === null ? '—' : residualFit.r2.toFixed(4)}</dd></div>
                          </dl>
                        ) : (
                          <p className="mt-2 text-xs text-slate-400">Requiere ≥ 3 ventanas residuales válidas.</p>
                        )}
                      </div>
                    </div>

                    <MohrCoulombChart
                      points={mohrPoints}
                      peakFit={peakFit}
                      residualFit={residualFit}
                    />
                  </section>

                  {technicalAlerts.length > 0 && (
                    <section className={sectionCardClass} aria-label="Observaciones técnicas del ajuste">
                      <h5 className={sectionTitleClass}>Observaciones técnicas</h5>
                      <ul className="space-y-1.5 text-xs">
                        {technicalAlerts.slice(0, 10).map((a, idx) => (
                          <li
                            key={idx}
                            className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-amber-800 dark:text-amber-300"
                          >
                            <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                            <span>
                              {a.etapa ? `Etapa ${a.etapa}${a.tiempo_s !== undefined ? `, ${a.tiempo_s} s` : ''}: ` : ''}
                              {a.observacion}
                            </span>
                          </li>
                        ))}
                        {technicalAlerts.length > 10 && (
                          <li className="text-slate-400">… y {technicalAlerts.length - 10} alertas adicionales.</li>
                        )}
                      </ul>
                    </section>
                  )}
                </>
              )}
            </div>
          )}

          {/* ========================================================== */}
          {/* TAB 4: EXPORTACIÓN                                         */}
          {/* ========================================================== */}
          {activeTab === 'exportacion' && (
            <div role="tabpanel" className="space-y-4">
              <section className={sectionCardClass}>
                <h5 className={sectionTitleClass}>Resumen del ensayo</h5>
                <div className="grid gap-3 md:grid-cols-3">
                  <div className="rounded-lg border border-navy-800 bg-navy-950 p-3.5 text-xs space-y-2">
                    <h6 className="font-bold uppercase tracking-wider text-slate-400 text-[11px]">Muestra y cabecera</h6>
                    <dl className="space-y-1">
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Código:</dt><dd className="font-mono font-bold text-slate-100">{code || '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Intervalo:</dt><dd className="font-mono text-slate-100">{interval[0] || '—'} – {interval[1] || '—'} m</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Litología:</dt><dd className="font-mono text-slate-100">{[details.lito1, details.lito2, details.lito3].filter(Boolean).join(' / ') || '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Fecha:</dt><dd className="font-mono text-slate-100">{details.date || '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Operador:</dt><dd className="font-mono text-slate-100">{details.operator || '—'}</dd></div>
                    </dl>
                  </div>

                  <div className="rounded-lg border border-navy-800 bg-navy-950 p-3.5 text-xs space-y-2">
                    <h6 className="font-bold uppercase tracking-wider text-slate-400 text-[11px]">Probeta y discontinuidad</h6>
                    <dl className="space-y-1">
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Modelo / Serie:</dt><dd className="text-slate-100">{modelo || '—'} / {serie || '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Dimensiones:</dt><dd className="font-mono text-slate-100">{diametroMm} × {longitudMm} mm</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">Estructura / Rug.:</dt><dd className="text-slate-100">{estructura} / {rugosidad}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="text-slate-400">JRC / Relleno:</dt><dd className="text-slate-100">{jrc} / {rellenoTipo} ({rellenoEspesorMm} mm)</dd></div>
                    </dl>
                  </div>

                  <div className="rounded-lg border border-navy-800 bg-navy-950 p-3.5 text-xs space-y-2">
                    <h6 className="font-bold uppercase tracking-wider text-slate-400 text-[11px]">Resultados Mohr-Coulomb</h6>
                    <dl className="space-y-1 font-mono">
                      <div className="flex justify-between gap-2"><dt className="font-sans text-slate-400">Lecturas:</dt><dd className="text-slate-100">{readings.length} ({stageSummaries.length} etapas)</dd></div>
                      <div className="flex justify-between gap-2"><dt className="font-sans text-slate-400">Pico c / φ:</dt><dd className="text-slate-100">{peakFit ? `${peakFit.c.toFixed(3)} MPa / ${peakFit.phi.toFixed(2)}°` : '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="font-sans text-slate-400">Residual c / φ:</dt><dd className="text-slate-100">{residualFit ? `${residualFit.c.toFixed(3)} MPa / ${residualFit.phi.toFixed(2)}°` : '—'}</dd></div>
                      <div className="flex justify-between gap-2"><dt className="font-sans text-slate-400">Origen:</dt><dd className="font-sans text-slate-100">{isDemoSource ? 'Ejemplo / Demo' : readingSource}</dd></div>
                    </dl>
                  </div>
                </div>
              </section>

              <section className={sectionCardClass}>
                <h5 className={sectionTitleClass}>Revisión y respaldo</h5>
                <ProposalField label="Observaciones QA/QC y justificación de etapas excluidas">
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
                  He revisado las unidades, área, curvas, etapas y resultados preliminares.
                </label>

                <div className="flex flex-wrap items-center gap-2 border-t border-navy-800 pt-3">
                  <button type="button" className={buttonClass} disabled={readings.length === 0} onClick={exportJson}>
                    <Download size={14} aria-hidden="true" /> Exportar JSON
                  </button>
                  <button type="button" className={buttonClass} disabled={readings.length === 0} onClick={exportExcel}>
                    <FileSpreadsheet size={14} aria-hidden="true" /> Exportar Excel (.xlsx)
                  </button>
                  <button type="button" className={buttonClass} disabled>
                    <Save size={14} aria-hidden="true" /> Guardar en base de datos
                  </button>
                  <span className="text-xs text-slate-400">Guardado en BD deshabilitado (simulación).</span>
                </div>
              </section>
            </div>
          )}
        </div>
      )}
      {registroMode === 'lecturas' && renderReport(observacionesCorte, {
        sections: () => directShearReport({
          specimen: [
            ['Operador', details.operator], ['Modelo', modelo], ['Serie / identificación', serie],
            ['Método', metodo], ['Humedad', humedad], ['Control normal', controlNormal],
            ['Diámetro (mm)', diametroMm], ['Longitud (mm)', longitudMm], ['Área de corte inicial (mm²)', areaInicialMm2],
            ['Tratamiento de área', areaMode === 'fija' ? 'Área fija' : 'Área por lectura'],
            ['Método / justificación de área', metodoArea], ['Estructura', estructura],
            ['Rugosidad', rugosidad], ['JRC', jrc], ['Tipo de relleno', rellenoTipo],
            ['Espesor del relleno (mm)', rellenoEspesorMm], ['Cementación', cementacion], ['Alteración', alteracion],
            ['Observaciones, orientación y dirección de corte', observacionesCorte],
          ],
          configuration: [
            ['Velocidad de corte (mm/min)', velocidadCorte], ['Método / referencia de ensayo', metodoEnsayo],
            ['Origen', { ejemplo_informe: 'Ejemplo de informe', manual: 'Registro manual',
              importar: 'Archivo importado', sintetico: 'Demostración sintética' }[readingSource]],
            ['Unidades de entrada', effectiveUnits === 'esfuerzos' ? 'Esfuerzos (MPa)' : 'Cargas (kN)'],
            ['Tratamiento de área en lecturas', effectiveAreaTreatment === 'fija' ? 'Área fija' : 'Área por lectura'],
            ['Archivo', readingSource === 'importar' ? importedFile?.name : null],
            ['Umbral de corte (MPa)', thresholdNumber],
          ],
          review: [
            ['Observaciones QA/QC y exclusiones', qaqcObservaciones], ['Revisión preliminar confirmada', qaqcConfirmado],
            ['Lecturas procesadas', readings.length], ['Etapas', stageSummaries.length],
          ],
          readings, original: activeRawRows, error: importError || processedResult.error,
          loads: effectiveUnits === 'cargas', threshold: thresholdNumber, stages: stageSummaries,
          windows: residualWindows, peaks: mohrPoints, peakFit, residualFit, alerts: technicalAlerts,
        }),
      })}
    </div>
  );
}
