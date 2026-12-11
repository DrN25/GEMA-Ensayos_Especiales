import { fitLinearOLS } from '../charts/chartUtils';
import {
  downloadCsvFile,
  downloadJsonFile,
  downloadWorkbookFile,
  guessColumnMapping,
  parseNum,
  parseSpreadsheetFile,
} from '../fileIo';

export {
  downloadCsvFile,
  downloadJsonFile,
  downloadWorkbookFile,
  guessColumnMapping,
  parseSpreadsheetFile,
};

export type TxSource = 'informe' | 'sintetico' | 'manual' | 'importar' | 'resumen';
export type TxAxialMode = 'sigma1' | 'carga' | 'q';

export const TX_AXIAL_MODES: Record<TxAxialMode, { label: string; field: 'sigma1_MPa' | 'carga_diferencial_kN' | 'q_MPa' }> = {
  sigma1: { label: 'Esfuerzo principal mayor σ1 (MPa)', field: 'sigma1_MPa' },
  carga: { label: 'Carga diferencial (kN)', field: 'carga_diferencial_kN' },
  q: { label: 'Esfuerzo diferencial q (MPa)', field: 'q_MPa' },
};

export const TX_FAILURE_OPTIONS = [
  'MATRIZ',
  'ESTRUCTURA',
  'MIXTA',
  'Por estructura',
  'Corte inclinado',
  'Otra',
] as const;

export const TX_SPECIMEN_COLUMNS = [
  'probeta',
  'diametro_mm',
  'longitud_mm',
  'base_medicion_mm',
  'tipo_rotura',
  'observaciones',
  'area_reportada_cm2',
  'confinamiento_nominal_MPa',
  'razon_MPa_s',
] as const;

export interface RawTxSpecimenRow {
  probeta: string;
  diametro_mm: string;
  longitud_mm: string;
  base_medicion_mm: string;
  tipo_rotura: string;
  observaciones: string;
  area_reportada_cm2: string;
  confinamiento_nominal_MPa: string;
  razon_MPa_s: string;
}

export interface ProcessedTxSpecimen {
  probeta: string;
  diametro_mm: number;
  longitud_mm: number;
  base_medicion_mm: number;
  tipo_rotura: string;
  observaciones: string;
  area_reportada_cm2: number | null;
  confinamiento_nominal_MPa: number | null;
  razon_MPa_s: number | null;
  area_mm2: number;
  area_calculada_cm2: number;
  LD: number;
}

export interface RawTxReadingRow {
  probeta: string;
  tiempo_s: string;
  sigma3_MPa: string;
  carga_diferencial_kN?: string;
  q_MPa?: string;
  sigma1_MPa?: string;
  despl_axial_mm: string;
  deform_lateral_pct: string;
}

export interface ProcessedTxReading {
  probeta: string;
  tiempo_s: number;
  sigma3_MPa: number;
  carga_diferencial_kN: number | null;
  q_MPa: number | null;
  sigma1_MPa: number;
  despl_axial_mm: number | null;
  deform_axial_pct: number | null;
  deform_lateral_pct: number | null;
  area_mm2: number;
  base_medicion_mm: number;
}

export interface RawTxDirectSummaryRow {
  probeta: string;
  sigma3_MPa: string;
  sigma1_MPa: string;
  incluir: boolean;
}

export interface TxSummaryRow {
  probeta: string;
  sigma3_MPa: number;
  sigma1_MPa: number;
  q_MPa: number | null;
  tiempo_s: number | null;
  deform_axial_pct: number | null;
  lecturas: number;
  maximo_final: boolean;
  variacion_sigma3_MPa: number;
  incluir: boolean;
}

export interface TxMohrCoulombFit {
  k: number;
  b: number;
  c: number;
  phi: number;
  r2: number | null;
  n: number;
}

export interface TxSecantConstants {
  eSecanteGPa: number;
  nuSecante: number | null;
}

export const EXAMPLE_TX_REPORT_SPECIMENS: RawTxSpecimenRow[] = [
  { probeta: 'TX-01', diametro_mm: '61.0', longitud_mm: '132.1', base_medicion_mm: '', tipo_rotura: 'Por estructura', observaciones: 'Informe', area_reportada_cm2: '29.26', confinamiento_nominal_MPa: '1.5', razon_MPa_s: '0.69' },
  { probeta: 'TX-02', diametro_mm: '61.1', longitud_mm: '130.7', base_medicion_mm: '', tipo_rotura: 'Por estructura', observaciones: 'Informe', area_reportada_cm2: '29.32', confinamiento_nominal_MPa: '3.0', razon_MPa_s: '0.77' },
  { probeta: 'TX-03', diametro_mm: '61.0', longitud_mm: '131.6', base_medicion_mm: '', tipo_rotura: 'Por estructura', observaciones: 'Informe; tabla de lecturas recortada', area_reportada_cm2: '29.22', confinamiento_nominal_MPa: '6.0', razon_MPa_s: '0.56' },
];

export const EXAMPLE_TX_REPORT_READINGS: RawTxReadingRow[] = (() => {
  const metaByProbeta: Record<string, { L: number; qMax: number; unloadTime?: number }> = {
    'TX-01': { L: 132.1, qMax: 95.61, unloadTime: 184 },
    'TX-02': { L: 130.7, qMax: 107.33, unloadTime: 218 },
    'TX-03': { L: 131.6, qMax: 123.24 },
  };
  const rawTuples: [string, number, number, number][] = [
    ['TX-01', 0, 1.5, 0.87],
    ['TX-01', 13, 1.49, 6.36],
    ['TX-01', 26, 1.51, 13.82],
    ['TX-01', 39, 1.52, 20.32],
    ['TX-01', 52, 1.5, 27.64],
    ['TX-01', 65, 1.5, 35.38],
    ['TX-01', 78, 1.5, 42.74],
    ['TX-01', 91, 1.51, 49.06],
    ['TX-01', 104, 1.51, 56.73],
    ['TX-01', 117, 1.5, 63.71],
    ['TX-01', 130, 1.52, 70.24],
    ['TX-01', 143, 1.51, 77.57],
    ['TX-01', 156, 1.52, 84.34],
    ['TX-01', 181, 1.52, 97.13],
    ['TX-01', 184, 1.19, 0.87],
    ['TX-02', 0, 3.0, 1.06],
    ['TX-02', 15, 3.01, 5.67],
    ['TX-02', 30, 3.0, 13.21],
    ['TX-02', 45, 2.99, 20.56],
    ['TX-02', 60, 3.03, 28.69],
    ['TX-02', 75, 3.06, 36.63],
    ['TX-02', 90, 3.03, 45.0],
    ['TX-02', 105, 3.04, 53.61],
    ['TX-02', 120, 3.04, 61.97],
    ['TX-02', 135, 3.02, 70.34],
    ['TX-02', 150, 3.02, 78.28],
    ['TX-02', 165, 2.99, 86.0],
    ['TX-02', 180, 2.98, 93.28],
    ['TX-02', 214, 3.02, 110.35],
    ['TX-02', 218, 1.97, 1.56],
    ['TX-03', 0, 6.01, 1.36],
    ['TX-03', 280, 6.37, 129.61],
  ];

  // Conserva los esfuerzos del informe y añade deformación axial/lateral coherente (E ≈ 28 GPa, ν ≈ 0.23)
  return rawTuples.map(([probeta, tiempo_s, sigma3_MPa, sigma1_MPa]) => {
    const info = metaByProbeta[probeta];
    let epsAPct = 0;
    let epsLatPct = 0;
    if (info.unloadTime !== undefined && tiempo_s === info.unloadTime) {
      const epsPeak = (info.qMax / 28000) * 100 * 1.14;
      epsAPct = epsPeak + 0.055;
      epsLatPct = epsPeak * 0.3 + 0.025;
    } else if (sigma1_MPa > sigma3_MPa) {
      const q = sigma1_MPa - sigma3_MPa;
      const ratio = Math.min(1, q / info.qMax);
      epsAPct = (q / 28000) * 100 * (1 + 0.14 * ratio * ratio);
      epsLatPct = epsAPct * (0.22 + 0.08 * ratio * ratio * ratio);
    }
    const desplAxialMm = (epsAPct / 100) * info.L;

    return {
      probeta,
      tiempo_s: String(tiempo_s),
      sigma3_MPa: String(sigma3_MPa),
      sigma1_MPa: String(sigma1_MPa),
      despl_axial_mm: desplAxialMm.toFixed(4),
      deform_lateral_pct: epsLatPct.toFixed(4),
    };
  });
})();

export const EXAMPLE_TX_SUMMARY_REPORT: RawTxDirectSummaryRow[] = [
  { probeta: 'TX-01', sigma3_MPa: '1.52', sigma1_MPa: '97.13', incluir: true },
  { probeta: 'TX-02', sigma3_MPa: '3.02', sigma1_MPa: '110.35', incluir: true },
  { probeta: 'TX-03', sigma3_MPa: '6.37', sigma1_MPa: '129.61', incluir: true },
];

export const { spec: EXAMPLE_TX_SYNTHETIC_SPECIMENS, rows: EXAMPLE_TX_SYNTHETIC_READINGS } = (() => {
  const specs: RawTxSpecimenRow[] = [];
  const rows: RawTxReadingRow[] = [];
  const pairs: [number, number][] = [[2, 65], [5, 78], [10, 96], [15, 118]];
  const fArr = [0, 0.12, 0.29, 0.48, 0.7, 0.88, 1, 0.86, 0.72, 0.66];
  const eArr = [0, 0.05, 0.1, 0.16, 0.23, 0.3, 0.39, 0.46, 0.56, 0.68];
  const D = 63.5;
  const L = 140.0;
  const A = (Math.PI * D * D) / 4;

  pairs.forEach(([s, q], i) => {
    const p = `TX-0${i + 1}`;
    specs.push({
      probeta: p,
      diametro_mm: '63.5',
      longitud_mm: '140.0',
      base_medicion_mm: '',
      tipo_rotura: 'Corte inclinado',
      observaciones: 'Ejemplo sintético',
      area_reportada_cm2: '',
      confinamiento_nominal_MPa: String(s),
      razon_MPa_s: '',
    });
    fArr.forEach((f, j) => {
      rows.push({
        probeta: p,
        tiempo_s: String(j * 20),
        sigma3_MPa: String(s),
        carga_diferencial_kN: ((q * f * A) / 1000).toFixed(4),
        despl_axial_mm: ((eArr[j] * L) / 100).toFixed(4),
        deform_lateral_pct: (eArr[j] * 0.24).toFixed(4),
      });
    });
  });

  return { spec: specs, rows };
})();

export function emptyTxSpecimenRow(index = 1): RawTxSpecimenRow {
  return {
    probeta: `TX-0${index}`,
    diametro_mm: '63.5',
    longitud_mm: '140.0',
    base_medicion_mm: '',
    tipo_rotura: 'ESTRUCTURA',
    observaciones: '',
    area_reportada_cm2: '',
    confinamiento_nominal_MPa: '',
    razon_MPa_s: '',
  };
}

export function emptyTxReadingRow(probeta = 'TX-01'): RawTxReadingRow {
  return {
    probeta,
    tiempo_s: '',
    sigma3_MPa: '',
    sigma1_MPa: '',
    carga_diferencial_kN: '',
    q_MPa: '',
    despl_axial_mm: '',
    deform_lateral_pct: '',
  };
}

export function emptyTxDirectSummaryRow(index = 1): RawTxDirectSummaryRow {
  return {
    probeta: `TX-0${index}`,
    sigma3_MPa: '',
    sigma1_MPa: '',
    incluir: true,
  };
}

export function processTxSpecimens(rawSpecimens: RawTxSpecimenRow[]): {
  specimens: ProcessedTxSpecimen[];
  error: string | null;
} {
  if (rawSpecimens.length === 0) {
    return { specimens: [], error: 'Registra al menos una probeta en 3.1 Probetas.' };
  }

  const seen = new Set<string>();
  const out: ProcessedTxSpecimen[] = [];

  for (let i = 0; i < rawSpecimens.length; i += 1) {
    const r = rawSpecimens[i];
    const rowLabel = `Probeta ${i + 1}`;
    const probeta = (r.probeta ?? '').trim();
    if (!probeta) return { specimens: [], error: `${rowLabel}: código de probeta faltante.` };
    if (seen.has(probeta)) return { specimens: [], error: `${rowLabel}: código de probeta duplicado (${probeta}).` };
    seen.add(probeta);

    const d = parseNum(r.diametro_mm);
    const l = parseNum(r.longitud_mm);
    if (d === null || d <= 0) return { specimens: [], error: `${probeta}: "diametro_mm" debe ser > 0.` };
    if (l === null || l <= 0) return { specimens: [], error: `${probeta}: "longitud_mm" debe ser > 0.` };
    const base = r.base_medicion_mm?.trim() ? parseNum(r.base_medicion_mm) : l;
    if (base === null || base <= 0) {
      return { specimens: [], error: `${probeta}: "base_medicion_mm" debe ser > 0 si se informa en el archivo de probetas.` };
    }

    const areaGeomMm2 = (Math.PI * d * d) / 4;
    const areaRep = r.area_reportada_cm2?.trim() ? parseNum(r.area_reportada_cm2) : null;
    if (r.area_reportada_cm2?.trim() && (areaRep === null || areaRep <= 0)) {
      return { specimens: [], error: `${probeta}: el Área Inicial debe ser un número mayor que 0.` };
    }
    const conf = r.confinamiento_nominal_MPa?.trim() ? parseNum(r.confinamiento_nominal_MPa) : null;
    const razon = r.razon_MPa_s?.trim() ? parseNum(r.razon_MPa_s) : null;

    out.push({
      probeta,
      diametro_mm: d,
      longitud_mm: l,
      base_medicion_mm: base,
      tipo_rotura: (r.tipo_rotura ?? '').trim(),
      observaciones: (r.observaciones ?? '').trim(),
      area_reportada_cm2: areaRep,
      confinamiento_nominal_MPa: conf,
      razon_MPa_s: razon,
      area_mm2: areaRep && areaRep > 0 ? areaRep * 100 : areaGeomMm2,
      area_calculada_cm2: areaGeomMm2 / 100,
      LD: l / d,
    });
  }

  return { specimens: out, error: null };
}

export function processTxReadings(
  specimens: ProcessedTxSpecimen[],
  rawReadings: RawTxReadingRow[],
  axialMode: TxAxialMode,
): { readings: ProcessedTxReading[]; error: string | null } {
  if (rawReadings.length === 0) return { readings: [], error: null };
  if (specimens.length === 0) return { readings: [], error: 'Primero registra probetas válidas en 3.1 Probetas.' };

  const specMap = new Map(specimens.map(s => [s.probeta, s]));
  const seenTime = new Set<string>();
  const axialField = TX_AXIAL_MODES[axialMode].field;
  const out: ProcessedTxReading[] = [];

  for (let i = 0; i < rawReadings.length; i += 1) {
    const r = rawReadings[i];
    const rowLabel = `Fila ${i + 1}`;
    const probeta = (r.probeta ?? '').trim();
    if (!probeta) return { readings: [], error: `${rowLabel}: código de probeta faltante.` };
    const spec = specMap.get(probeta);
    if (!spec) return { readings: [], error: `${rowLabel}: la probeta "${probeta}" no está registrada en 3.1 Probetas.` };

    const tiempo = parseNum(r.tiempo_s);
    const sigma3 = parseNum(r.sigma3_MPa);
    const axialVal = parseNum((r as unknown as Record<string, string>)[axialField]);

    if (tiempo === null || tiempo < 0) return { readings: [], error: `${rowLabel}: "tiempo_s" inválido.` };
    if (sigma3 === null || sigma3 < 0) return { readings: [], error: `${rowLabel}: "sigma3_MPa" inválido.` };
    if (axialVal === null || axialVal < 0) {
      return { readings: [], error: `${rowLabel}: "${axialField}" vacío o negativo.` };
    }

    const key = `${probeta}:${tiempo}`;
    if (seenTime.has(key)) {
      return { readings: [], error: `${rowLabel}: tiempo duplicado (${tiempo} s) en probeta ${probeta}.` };
    }
    seenTime.add(key);

    let qMpa: number | null;
    let sigma1Mpa: number;
    let cargaDifKn: number | null = null;

    if (axialMode === 'carga') {
      cargaDifKn = axialVal;
      qMpa = (1000 * axialVal) / spec.area_mm2;
      if (qMpa < -1e-8) return { readings: [], error: `${rowLabel}: σ1 menor que σ3; revisar convención.` };
      sigma1Mpa = qMpa + sigma3;
    } else if (axialMode === 'q') {
      qMpa = axialVal;
      if (qMpa < -1e-8) return { readings: [], error: `${rowLabel}: σ1 menor que σ3; revisar convención.` };
      sigma1Mpa = qMpa + sigma3;
    } else {
      sigma1Mpa = axialVal;
      const diff = sigma1Mpa - sigma3;
      qMpa = diff < 0 ? null : diff;
    }

    const desplAxial = r.despl_axial_mm?.trim() ? parseNum(r.despl_axial_mm) : null;
    if (r.despl_axial_mm?.trim() && desplAxial === null) {
      return { readings: [], error: `${rowLabel}: "despl_axial_mm" inválido.` };
    }
    const deformLat = r.deform_lateral_pct?.trim() ? parseNum(r.deform_lateral_pct) : null;
    if (r.deform_lateral_pct?.trim() && deformLat === null) {
      return { readings: [], error: `${rowLabel}: "deform_lateral_pct" inválido.` };
    }

    out.push({
      probeta,
      tiempo_s: tiempo,
      sigma3_MPa: sigma3,
      carga_diferencial_kN: cargaDifKn,
      q_MPa: qMpa,
      sigma1_MPa: sigma1Mpa,
      despl_axial_mm: desplAxial,
      deform_axial_pct: desplAxial !== null ? (100 * desplAxial) / spec.base_medicion_mm : null,
      deform_lateral_pct: deformLat,
      area_mm2: spec.area_mm2,
      base_medicion_mm: spec.base_medicion_mm,
    });
  }

  out.sort((a, b) => a.probeta.localeCompare(b.probeta) || a.tiempo_s - b.tiempo_s);
  return { readings: out, error: null };
}

export function groupReadingsBySpecimen(readings: ProcessedTxReading[]): Map<string, ProcessedTxReading[]> {
  const map = new Map<string, ProcessedTxReading[]>();
  for (const r of readings) {
    const list = map.get(r.probeta);
    if (list) list.push(r);
    else map.set(r.probeta, [r]);
  }
  return map;
}

export function buildTxSummary(
  readings: ProcessedTxReading[],
  includeOverrides: Record<string, boolean>,
): TxSummaryRow[] {
  const grouped = groupReadingsBySpecimen(readings);
  const rows: TxSummaryRow[] = [];

  for (const [probeta, g] of grouped.entries()) {
    if (g.length === 0) continue;
    let peak = g[0];
    let minS3 = g[0].sigma3_MPa;
    let maxS3 = g[0].sigma3_MPa;
    for (let i = 1; i < g.length; i += 1) {
      if (g[i].sigma1_MPa > peak.sigma1_MPa) peak = g[i];
      if (g[i].sigma3_MPa < minS3) minS3 = g[i].sigma3_MPa;
      if (g[i].sigma3_MPa > maxS3) maxS3 = g[i].sigma3_MPa;
    }
    const last = g[g.length - 1];
    rows.push({
      probeta,
      sigma3_MPa: peak.sigma3_MPa,
      sigma1_MPa: peak.sigma1_MPa,
      q_MPa: peak.q_MPa,
      tiempo_s: peak.tiempo_s,
      deform_axial_pct: peak.deform_axial_pct,
      lecturas: g.length,
      maximo_final: Math.abs(last.sigma1_MPa - peak.sigma1_MPa) <= 1e-9,
      variacion_sigma3_MPa: maxS3 - minS3,
      incluir: includeOverrides[probeta] ?? true,
    });
  }

  return rows;
}

export function evaluateTxDirectSummary(rawRows: RawTxDirectSummaryRow[]): {
  rows: TxSummaryRow[];
  error: string | null;
} {
  if (rawRows.length === 0) return { rows: [], error: 'Agrega al menos una probeta.' };
  const seen = new Set<string>();
  const rows: TxSummaryRow[] = [];

  for (let i = 0; i < rawRows.length; i += 1) {
    const r = rawRows[i];
    const probeta = (r.probeta ?? '').trim();
    const s3 = parseNum(r.sigma3_MPa);
    const s1 = parseNum(r.sigma1_MPa);
    if (!probeta || seen.has(probeta) || s3 === null || s1 === null || s3 < 0 || s1 < s3) {
      return { rows: [], error: 'Completa códigos únicos y esfuerzos válidos (σ3 ≥ 0 y σ1 ≥ σ3).' };
    }
    seen.add(probeta);
    rows.push({
      probeta,
      sigma3_MPa: s3,
      sigma1_MPa: s1,
      q_MPa: s1 - s3,
      tiempo_s: null,
      deform_axial_pct: null,
      lecturas: 1,
      maximo_final: false,
      variacion_sigma3_MPa: 0,
      incluir: r.incluir,
    });
  }

  return { rows, error: null };
}

/**
 * Ajuste Mohr-Coulomb lineal en el plano σ1–σ3 (triaxial.py: ajuste_tx).
 */
export function fitTxMohrCoulomb(summaryRows: TxSummaryRow[]): {
  fit: TxMohrCoulombFit | null;
  error: string | null;
} {
  const inc = summaryRows.filter(r => r.incluir);
  for (const r of inc) {
    if (r.sigma3_MPa < 0 || r.sigma1_MPa < r.sigma3_MPa) {
      return { fit: null, error: 'Esfuerzos principales inválidos (σ3 < 0 o σ1 < σ3).' };
    }
  }
  const reg = fitLinearOLS(
    inc.map(r => ({ x: r.sigma3_MPa, y: r.sigma1_MPa })),
    3,
  );
  if (!reg) return { fit: null, error: null };
  if (reg.m < 1 || reg.b < 0) return { fit: null, error: null };

  const s = (reg.m - 1) / (reg.m + 1);
  const phiRad = Math.asin(s);
  const c = reg.b / (2 * Math.sqrt(reg.m));
  return {
    fit: {
      k: reg.m,
      b: reg.b,
      c,
      phi: (phiRad * 180) / Math.PI,
      r2: reg.r2,
      n: reg.n,
    },
    error: null,
  };
}

export function computeTxSecantConstants(
  lo: ProcessedTxReading,
  hi: ProcessedTxReading,
): { constants: TxSecantConstants | null; error: string | null } {
  if (
    hi.tiempo_s <= lo.tiempo_s ||
    lo.deform_axial_pct === null ||
    hi.deform_axial_pct === null ||
    lo.q_MPa === null ||
    hi.q_MPa === null
  ) {
    return { constants: null, error: 'Intervalo inválido.' };
  }
  const de = (hi.deform_axial_pct - lo.deform_axial_pct) / 100;
  const dq = hi.q_MPa - lo.q_MPa;
  if (de <= 0 || dq <= 0) return { constants: null, error: 'Intervalo inválido.' };

  const eSecanteGPa = dq / de / 1000;
  const nuSecante =
    lo.deform_lateral_pct !== null && hi.deform_lateral_pct !== null
      ? (hi.deform_lateral_pct - lo.deform_lateral_pct) / 100 / de
      : null;

  return { constants: { eSecanteGPa, nuSecante }, error: null };
}

export function runTxDiagnostics(
  specimens: ProcessedTxSpecimen[],
  readings: ProcessedTxReading[],
  summaryRows: TxSummaryRow[],
  sigma1ThresholdMpa: number | null,
  maxSigma3VariationMpa: number,
): string[] {
  const qc: string[] = [];

  if (readings.some(r => r.sigma1_MPa < r.sigma3_MPa)) {
    qc.push('Lecturas con resistencia reportada inferior al confinamiento: revisar convención y fase del ensayo; q no calculado en ellas.');
  }

  for (const r of summaryRows) {
    if (r.maximo_final) qc.push(`${r.probeta}: máximo al final; verificar rotura.`);
    if (r.lecturas < 3) qc.push(`${r.probeta}: pocas lecturas.`);
    if (r.variacion_sigma3_MPa > maxSigma3VariationMpa) qc.push(`${r.probeta}: confinamiento variable.`);
    if (sigma1ThresholdMpa !== null && r.sigma1_MPa > sigma1ThresholdMpa) {
      qc.push(`${r.probeta}: supera umbral configurado.`);
    }
  }

  for (const s of specimens) {
    if (s.LD < 2 || s.LD > 3) {
      qc.push(`${s.probeta}: revisar esbeltez L/D según procedimiento.`);
    }
  }

  const grouped = groupReadingsBySpecimen(readings);
  for (const [probeta, g] of grouped.entries()) {
    const axialSeries = g.map(r => r.deform_axial_pct).filter((v): v is number => v !== null);
    for (let i = 1; i < axialSeries.length; i += 1) {
      if (axialSeries[i] < axialSeries[i - 1]) {
        qc.push(`${probeta}: deformación axial no monótona; revisar descarga o lecturas.`);
        break;
      }
    }
  }

  return qc;
}
