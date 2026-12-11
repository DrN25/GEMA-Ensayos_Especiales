import { seriesColor } from '../charts/chartUtils';
import { reportFields, reportNote, reportTable, type ReportBlock, type ReportField, type ReportSection } from '../proposalReportData';
import { TxCurvesDeck, TxMohrCirclesChart, TxSigma1Sigma3Chart } from './TriaxialCharts';
import type {
  ProcessedTxReading, ProcessedTxSpecimen, RawTxDirectSummaryRow, RawTxReadingRow, RawTxSpecimenRow,
  TxMohrCoulombFit, TxSummaryRow,
} from './triaxialMath';

function triaxialFit(rows: TxSummaryRow[], fit: TxMohrCoulombFit | null): ReportBlock[] {
  const legend = rows.map((row, index) => ({
    label: row.probeta + (row.incluir ? '' : ' (excluida)'), color: row.incluir ? seriesColor(index + 1) : '#64748b',
  }));
  return [
    reportTable('Parámetros de Mohr-Coulomb', {
      c: 'Cohesión c (MPa)', phi: 'Fricción φ (°)', k: 'Pendiente k', b: 'Intercepto (MPa)', r2: 'R²', n: 'Probetas',
    }, fit ? [fit] : []),
    ...(rows.length ? [{
      kind: 'charts' as const,
      content: <><TxMohrCirclesChart summaryRows={rows} fit={fit} /><TxSigma1Sigma3Chart summaryRows={rows} fit={fit} /></>,
      legend,
    }] : reportNote('Sin esfuerzos válidos para graficar los círculos y la envolvente.')),
  ];
}

interface TriaxialReportData {
  specimenFields: ReportField[];
  readingFields: ReportField[];
  review: ReportField[];
  specimens: RawTxSpecimenRow[];
  geometry: ProcessedTxSpecimen[];
  rawReadings: RawTxReadingRow[];
  readings: ProcessedTxReading[];
  results: TxSummaryRow[];
  specimenError: string | null;
  readingError: string | null;
  fitError: string | null;
  fit: TxMohrCoulombFit | null;
  threshold: number | null;
  elasticFields: ReportField[];
  elasticError: string | null;
  warnings: string[];
}

export function triaxialReport(data: TriaxialReportData): ReportSection[] {
  const labels = Array.from(new Set(data.readings.map(row => row.probeta)));
  return [
    {
      title: '3.1 Probetas',
      blocks: [
        reportFields('Condición y observaciones', data.specimenFields),
        ...reportNote(data.specimenError),
        reportTable('Geometría y condición de cada probeta', {
          probeta: 'Probeta', diametro_mm: 'D (mm)', longitud_mm: 'L (mm)', base_medicion_mm: 'Base (mm)',
          area_reportada_cm2: 'Área reportada (cm²)', confinamiento_nominal_MPa: 'σ3 nom. (MPa)',
          razon_MPa_s: 'Razón (MPa/s)', tipo_rotura: 'Tipo de rotura', observaciones: 'Observaciones',
        }, data.specimens),
        ...(data.geometry.length ? [reportTable('Geometría calculada', {
          probeta: 'Probeta', LD: 'L/D', area_calculada_cm2: 'Área circular (cm²)',
        }, data.geometry)] : []),
      ],
    },
    {
      title: '3.2 Ejecución y lecturas',
      blocks: [
        reportFields('Configuración de lectura', data.readingFields),
        ...reportNote(data.readingError),
        reportTable('Lecturas procesadas', {
          probeta: 'Probeta', tiempo_s: 'Tiempo (s)', sigma3_MPa: 'σ3 (MPa)', sigma1_MPa: 'σ1 (MPa)',
          q_MPa: 'q (MPa)', carga_diferencial_kN: 'Carga (kN)', despl_axial_mm: 'δa (mm)', deform_axial_pct: 'εa (%)',
          deform_lateral_pct: 'εlat (%)', area_mm2: 'Área (mm²)', base_medicion_mm: 'Base (mm)',
        }, data.readings),
        ...(data.readingError ? [reportTable('Datos ingresados', {
          probeta: 'Probeta', tiempo_s: 'Tiempo (s)', sigma3_MPa: 'σ3 (MPa)', sigma1_MPa: 'σ1 (MPa)',
          carga_diferencial_kN: 'Carga (kN)', q_MPa: 'q (MPa)', despl_axial_mm: 'δa (mm)',
          deform_lateral_pct: 'εlat (%)',
        }, data.rawReadings)] : []),
      ],
    },
    {
      title: '3.3 Resultados',
      blocks: [
        reportTable('Resumen por probeta', {
          probeta: 'Probeta', sigma3_MPa: 'σ3 (MPa)', sigma1_MPa: 'σ1 (MPa)', q_MPa: 'q (MPa)', tiempo_s: 'Tiempo (s)',
          deform_axial_pct: 'εa (%)', lecturas: 'Lecturas', maximo_final: 'Máx. final', variacion_sigma3_MPa: 'Δσ3 (MPa)', incluir: 'Incluir',
        }, data.results),
        ...reportNote(data.fitError),
        ...triaxialFit(data.results, data.fit),
        ...(data.readings.length ? [{
          kind: 'charts' as const,
          content: <TxCurvesDeck readings={data.readings} sigma1ThresholdMpa={data.threshold} />,
          legend: labels.map((label, index) => ({ label, color: seriesColor(index + 1) })),
        }] : []),
        ...(data.elasticFields.length ? [reportFields('Constantes elásticas secantes', data.elasticFields)] : []),
        ...reportNote(data.elasticError),
      ],
    },
    {
      title: '3.4 Exportación y revisión',
      blocks: [
        reportFields('Revisión y respaldo', data.review),
        ...data.warnings.flatMap(reportNote),
      ],
    },
  ];
}

export function triaxialSummaryReport(
  fields: ReportField[], rawRows: RawTxDirectSummaryRow[], rows: TxSummaryRow[], fit: TxMohrCoulombFit | null, notes: string[], review: ReportField[],
): ReportSection[] {
  return [
    { title: '3.1 Datos del resumen', blocks: [reportFields('Configuración', fields)] },
    { title: '3.2 Lecturas resumidas', blocks: [reportTable('Esfuerzos ingresados', {
      probeta: 'Probeta', sigma3_MPa: 'σ3 (MPa)', sigma1_MPa: 'σ1 (MPa)', incluir: 'Incluir',
    }, rawRows)] },
    {
      title: '3.3 Resultados',
      blocks: [
        reportTable('Resumen por probeta', { probeta: 'Probeta', sigma3_MPa: 'σ3 (MPa)', sigma1_MPa: 'σ1 (MPa)',
          q_MPa: 'q (MPa)', incluir: 'Incluir' }, rows),
        ...triaxialFit(rows, fit),
      ],
    },
    { title: '3.4 Exportación y revisión', blocks: [reportFields('Revisión', review), ...notes.flatMap(reportNote)] },
  ];
}
