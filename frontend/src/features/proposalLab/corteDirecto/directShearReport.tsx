import { seriesColor } from '../charts/chartUtils';
import { reportFields, reportNote, reportTable, type ReportBlock, type ReportField, type ReportSection } from '../proposalReportData';
import { MohrCoulombChart, StageCurvesDeck, type MohrPointItem } from './DirectShearCharts';
import type {
  DiagnosticAlert, EvaluatedSummaryStage, MohrCoulombFit, ParameterComparisonRow,
  ProcessedReading, RawReadingRow, ResidualWindowSelection, StageSummaryRow,
} from './directShearMath';

function alertsTable(alerts: DiagnosticAlert[]) {
  return reportTable('Observaciones técnicas', {
    nivel: 'Nivel', etapa: 'Etapa', tiempo_s: 'Tiempo (s)', observacion: 'Observación',
  }, alerts);
}

function directShearFit(points: MohrPointItem[], peak: MohrCoulombFit | null, residual?: MohrCoulombFit | null, peakLabel = 'Pico'): ReportBlock[] {
  const rows = [
    ...(peak ? [{ condition: peakLabel, ...peak }] : []),
    ...(residual ? [{ condition: 'Residual', ...residual }] : []),
  ];
  return [
    reportTable('Parámetros de Mohr-Coulomb', {
      condition: 'Condición', c: 'Cohesión c (MPa)', phi: 'Fricción φ (°)', m: 'Pendiente',
      r2: 'R²', sse: 'SSE (MPa²)', n: 'Etapas',
    }, rows),
    ...(!points.length ? reportNote('Sin esfuerzos disponibles para graficar la envolvente.') : [{
      kind: 'charts' as const,
      content: <MohrCoulombChart points={points} peakFit={peak} residualFit={residual} peakLabel={peakLabel} />,
      legend: [
        { label: peakLabel, color: '#0284c7' },
        ...(points.some(point => point.series === 'residual') ? [{ label: 'Residual', color: '#ea580c' }] : []),
        ...(points.some(point => !point.included) ? [{ label: '✕ Excluido del ajuste', color: '#64748b' }] : []),
      ],
    }]),
  ];
}

interface DirectShearReportData {
  specimen: ReportField[];
  configuration: ReportField[];
  review: ReportField[];
  readings: ProcessedReading[];
  original: RawReadingRow[];
  error: string | null;
  loads: boolean;
  threshold: number | null;
  stages: StageSummaryRow[];
  windows: Record<number, ResidualWindowSelection>;
  peaks: MohrPointItem[];
  peakFit: MohrCoulombFit | null;
  residualFit: MohrCoulombFit | null;
  alerts: DiagnosticAlert[];
}

export function directShearReport(data: DirectShearReportData): ReportSection[] {
  const {
    specimen, configuration, review, readings, original, error, loads, threshold, stages, windows,
    peaks, peakFit, residualFit, alerts,
  } = data;
  const stageKeys = Array.from(new Set(readings.map(row => row.etapa)));
  return [
    { title: '3.1 Probeta', blocks: [reportFields('Equipo, geometría y discontinuidad', specimen)] },
    {
      title: '3.2 Ejecución y lecturas',
      blocks: [
        reportFields('Configuración de lectura', configuration),
        ...reportNote(error),
        reportTable('Lecturas procesadas', {
          etapa: 'Etapa', tiempo_s: 'Tiempo (s)', sigma_MPa: 'σn (MPa)', tau_MPa: 'τ (MPa)',
          despl_normal_mm: 'δv (mm)', despl_cortante_mm: 'δh (mm)',
          ...(loads ? { fuerza_normal_kN: 'Fn (kN)', fuerza_cortante_kN: 'Ft (kN)', area_mm2: 'Área (mm²)' } : {}),
        }, readings),
        ...(error ? [reportTable('Datos ingresados', {
          etapa: 'Etapa', tiempo_s: 'Tiempo (s)',
          ...(loads ? { fuerza_normal_kN: 'Fn (kN)', fuerza_cortante_kN: 'Ft (kN)', area_mm2: 'Área (mm²)' }
            : { sigma_MPa: 'σn (MPa)', tau_MPa: 'τ (MPa)' }),
          despl_normal_mm: 'δv (mm)', despl_cortante_mm: 'δh (mm)',
        }, original)] : []),
        ...(readings.length ? [{
          kind: 'charts' as const, content: <StageCurvesDeck readings={readings} shearThresholdMpa={threshold} />,
          legend: stageKeys.sort((a, b) => a - b).map(stage => ({ label: 'Etapa ' + stage, color: seriesColor(stage) })),
        }] : []),
      ],
    },
    {
      title: '3.3 Resultados',
      blocks: [
        reportTable('Picos por etapa', {
          etapa: 'Etapa', sigma_pico_MPa: 'σn pico (MPa)', tau_pico_MPa: 'τ pico (MPa)',
          despl_pico_mm: 'δh pico (mm)', tiempo_pico_s: 'Tiempo pico (s)', numero_lecturas: 'Lecturas',
          maximo_al_final: 'Máx. final', incluir_pico: 'Incluir pico',
        }, stages),
        reportTable('Condición y ventana residual', {
          etapa: 'Etapa', inicio: 'Inicio (s)', fin: 'Fin (s)', sigma_residual_MPa: 'σn res. (MPa)', tau_residual_MPa: 'τ res. (MPa)',
          residual_count: 'Lecturas', incluir_residual: 'Incluir residual', residual_reason: 'Observación',
        }, stages.map(stage => ({
          ...stage, inicio: windows[stage.etapa]?.enabled ? windows[stage.etapa].fromTime : null,
          fin: windows[stage.etapa]?.enabled ? windows[stage.etapa].toTime : null,
        }))),
        ...directShearFit(peaks, peakFit, residualFit),
      ],
    },
    {
      title: '3.4 Exportación y revisión',
      blocks: [reportFields('Revisión y respaldo', review), alertsTable(alerts)],
    },
  ];
}

export function directShearSummaryReport(
  context: { condition: string; fields: ReportField[]; review: ReportField[] },
  data: { rows: EvaluatedSummaryStage[]; fit: MohrCoulombFit | null; comparison: ParameterComparisonRow[]; alerts: DiagnosticAlert[] },
  points: MohrPointItem[],
): ReportSection[] {
  return [
    { title: '3.1 Datos del resumen', blocks: [reportFields('Configuración', context.fields)] },
    {
      title: '3.2 Etapas resumidas',
      blocks: [reportTable('Mediciones ingresadas', {
        etapa: 'Etapa', diametro_cm: 'D (cm)', altura_cm: 'L (cm)', area_cm2: 'Área (cm²)',
        velocidad_mm_min: 'Velocidad (mm/min)', sigma_MPa: 'σn (MPa)', tau_MPa: 'τ (MPa)', incluir: 'Incluir',
      }, data.rows)],
    },
    {
      title: '3.3 Resultados',
      blocks: [
        reportTable('Comprobaciones por etapa', {
          etapa: 'Etapa', L_D: 'L/D', area_transversal_cm2: 'Área transversal (cm²)',
          diferencia_area_pct: 'Diferencia área (%)', tau_ajuste_MPa: 'τ ajustado (MPa)', error_MPa: 'Error (MPa)',
        }, data.rows),
        ...directShearFit(points, data.fit, undefined, context.condition === 'Residual' ? 'Residual' : 'Etapas'),
        ...(data.comparison.length ? [reportTable('Comparación con valores reportados', {
          parametro: 'Parámetro', calculado: 'Calculado', reportado: 'Reportado', diferencia: 'Diferencia',
          tolerancia: 'Tolerancia', estado: 'Estado',
        }, data.comparison)] : []),
      ],
    },
    { title: '3.4 Exportación y revisión', blocks: [reportFields('Revisión', context.review), alertsTable(data.alerts)] },
  ];
}
