import * as XLSX from 'xlsx';

export type InputUnits = 'esfuerzos' | 'cargas';
export type AreaTreatment = 'fija' | 'por_lectura';
export type ReadingSource = 'ejemplo_informe' | 'manual' | 'importar' | 'sintetico';
export type RegistroMode = 'lecturas' | 'resumen';

export interface RawReadingRow {
  etapa: string;
  tiempo_s: string;
  sigma_MPa?: string;
  tau_MPa?: string;
  fuerza_normal_kN?: string;
  fuerza_cortante_kN?: string;
  despl_normal_mm: string;
  despl_cortante_mm: string;
  area_mm2?: string;
}

export interface ProcessedReading {
  etapa: number;
  tiempo_s: number;
  despl_normal_mm: number;
  despl_cortante_mm: number;
  area_mm2?: number;
  fuerza_normal_kN?: number;
  fuerza_cortante_kN?: number;
  sigma_MPa: number;
  tau_MPa: number;
}

export interface ResidualWindowSelection {
  enabled: boolean;
  fromTime: number;
  toTime: number;
}

export interface StageSummaryRow {
  etapa: number;
  sigma_pico_MPa: number;
  tau_pico_MPa: number;
  despl_pico_mm: number;
  tiempo_pico_s: number;
  tiempo_min_s: number;
  tiempo_max_s: number;
  numero_lecturas: number;
  maximo_al_final: boolean;
  sigma_residual_MPa: number | null;
  tau_residual_MPa: number | null;
  residual_count: number;
  residual_valid: boolean;
  residual_reason?: string;
  incluir_pico: boolean;
  incluir_residual: boolean;
}

export interface MohrCoulombFit {
  c: number;
  phi: number;
  m: number;
  r2: number | null;
  sse: number;
  n: number;
}

export interface DiagnosticAlert {
  nivel: 'ERROR' | 'ALERTA' | 'INFO';
  etapa?: number;
  tiempo_s?: number;
  observacion: string;
}

export interface RawSummaryStageRow {
  etapa: string;
  diametro_cm: string;
  altura_cm: string;
  area_cm2: string;
  velocidad_mm_min: string;
  sigma_MPa: string;
  tau_MPa: string;
  incluir: boolean;
}

export interface EvaluatedSummaryStage {
  etapa: number | null;
  diametro_cm: number | null;
  altura_cm: number | null;
  area_cm2: number | null;
  velocidad_mm_min: number | null;
  sigma_MPa: number | null;
  tau_MPa: number | null;
  incluir: boolean;
  L_D: number | null;
  area_transversal_cm2: number | null;
  diferencia_area_pct: number | null;
  tau_ajuste_MPa: number | null;
  error_MPa: number | null;
}

export interface ParameterComparisonRow {
  parametro: string;
  calculado: number;
  reportado: number;
  diferencia: number;
  tolerancia: number;
  estado: 'Dentro de tolerancia' | 'Revisar';
}

export const STRESS_COLUMNS = [
  'etapa',
  'tiempo_s',
  'sigma_MPa',
  'tau_MPa',
  'despl_normal_mm',
  'despl_cortante_mm',
] as const;

export const LOAD_COLUMNS_FIXED_AREA = [
  'etapa',
  'tiempo_s',
  'fuerza_normal_kN',
  'fuerza_cortante_kN',
  'despl_normal_mm',
  'despl_cortante_mm',
] as const;

export const LOAD_COLUMNS_PER_ROW_AREA = [
  ...LOAD_COLUMNS_FIXED_AREA,
  'area_mm2',
] as const;

export const SUMMARY_COLUMNS = [
  'etapa',
  'diametro_cm',
  'altura_cm',
  'area_cm2',
  'velocidad_mm_min',
  'sigma_MPa',
  'tau_MPa',
  'incluir',
] as const;

function parseNum(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(',', '.');
  if (!trimmed) return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/**
 * 60 lecturas reales del ejemplo de informe (4 etapas x 15 puntos), transcrito de lecturas_v4.py.
 */
export const EXAMPLE_READINGS_4_STAGES: RawReadingRow[] = (() => {
  const blocks: [number[], number[], number[], number[], number[]][] = [
    [
      [0, 69, 138, 207, 276, 345, 414, 483, 521, 621, 690, 759, 828, 897, 966],
      [0.33, 0.31, 0.33, 0.32, 0.32, 0.32, 0.32, 0.34, 0.33, 0.32, 0.33, 0.32, 0.32, 0.32, 0.32],
      [0, 0.28, 0.22, 0.39, 0.38, 0.37, 0.45, 0.49, 0.53, 0.44, 0.51, 0.49, 0.43, 0.48, 0.47],
      [0, 1.02, 3.08, 2.25, 2.16, 2.28, 1.78, 1.4, 1.14, 0.74, 0.31, -0.36, -1.24, -2.09, -2.89],
      [0, 1.34, 3.51, 4.45, 5.67, 6.74, 7.39, 8.28, 8.88, 10.38, 11.17, 12.41, 13.61, 14.98, 16.08],
    ],
    [
      [0, 62, 124, 186, 248, 310, 372, 434, 496, 558, 620, 682, 744, 828, 879],
      [0.64, 0.65, 0.65, 0.65, 0.63, 0.66, 0.63, 0.64, 0.64, 0.64, 0.64, 0.65, 0.66, 0.66, 0.68],
      [0, 0.5, 0.51, 0.6, 0.56, 0.57, 0.59, 0.61, 0.55, 0.55, 0.57, 0.64, 0.7, 0.73, 0.64],
      [0, -1.83, -2.41, -3.16, -4.25, -5.35, -5.57, -5.57, -5.57, -5.57, -5.57, -5.57, -5.57, -5.57, -5.57],
      [0, 0.38, 1.26, 2.66, 4.19, 5.53, 6.16, 6.97, 7.98, 9.34, 10.35, 11.43, 12.73, 14.48, 16.01],
    ],
    [
      [0, 113, 226, 339, 452, 565, 678, 791, 904, 1017, 1130, 1243, 1356, 1542, 1585],
      [1.01, 1, 1.02, 1.02, 1.01, 1.04, 1.03, 1.02, 1, 1, 1, 1.03, 1.01, 1.03, 1.01],
      [0, 0.55, 0.6, 0.66, 0.61, 0.65, 0.66, 0.68, 0.67, 0.68, 0.68, 0.69, 0.81, 0.89, 0.84],
      [0, -1.59, -2.01, -2.3, -2.72, -2.98, -3.44, -4.04, -4.62, -4.95, -4.95, -4.95, -4.95, -4.95, -4.95],
      [0, 0.69, 1.5, 2.46, 3.43, 4.26, 5.29, 6.37, 7.35, 8.22, 9.14, 10.4, 12.28, 15.12, 16.1],
    ],
    [
      [0, 87, 174, 261, 348, 435, 522, 609, 696, 783, 870, 957, 1044, 1216, 1229],
      [1.35, 1.35, 1.35, 1.33, 1.36, 1.33, 1.36, 1.33, 1.36, 1.35, 1.33, 1.34, 1.35, 1.36, 1.36],
      [0, 0.79, 0.86, 0.86, 0.91, 0.84, 0.91, 0.91, 0.93, 1, 1.01, 1.02, 1.08, 1.12, 1.12],
      [0, -0.67, -1.2, -1.56, -1.94, -2.77, -3.34, -3.8, -4.35, -4.89, -5.37, -5.92, -6.55, -7.35, -7.37],
      [0, 0.41, 1.33, 2.16, 3.13, 4.43, 5.69, 6.75, 7.98, 9.07, 9.96, 11.03, 12.91, 15.84, 16.11],
    ],
  ];

  const rows: RawReadingRow[] = [];
  blocks.forEach(([times, sigmas, taus, dn, dh], idx) => {
    const stage = String(idx + 1);
    for (let i = 0; i < times.length; i += 1) {
      rows.push({
        etapa: stage,
        tiempo_s: String(times[i]),
        sigma_MPa: String(sigmas[i]),
        tau_MPa: String(taus[i]),
        despl_normal_mm: String(dn[i]),
        despl_cortante_mm: String(dh[i]),
      });
    }
  });
  return rows;
})();

/**
 * 50 lecturas sintéticas (5 etapas x 10 puntos) en cargas (kN) y área 3000 mm², de motor.py.
 */
export const SYNTHETIC_DEMO_READINGS: RawReadingRow[] = (() => {
  const normals = [0.25, 0.5, 1, 1.5, 2];
  const shape = [0, 0.2, 0.55, 0.85, 1, 0.85, 0.72, 0.65, 0.65, 0.65];
  const rows: RawReadingRow[] = [];
  normals.forEach((n, idx) => {
    const stage = String(idx + 1);
    shape.forEach((t, j) => {
      rows.push({
        etapa: stage,
        tiempo_s: String(j * 10),
        fuerza_normal_kN: (n * 3).toFixed(4),
        fuerza_cortante_kN: (t * (0.15 + 0.7 * n) * 3).toFixed(4),
        despl_normal_mm: (j * 0.015).toFixed(4),
        despl_cortante_mm: (j * 0.35).toFixed(4),
        area_mm2: '3000',
      });
    });
  });
  return rows;
})();

/**
 * Ejemplo resumen de informe FEGT21-004-CD-M1, de validacion.py.
 */
export const EXAMPLE_SUMMARY_REPORT: RawSummaryStageRow[] = [
  { etapa: '1', diametro_cm: '6.33', altura_cm: '9.93', area_cm2: '31.45', velocidad_mm_min: '0.15', sigma_MPa: '0.33', tau_MPa: '0.53', incluir: true },
  { etapa: '2', diametro_cm: '6.33', altura_cm: '9.93', area_cm2: '30.92', velocidad_mm_min: '0.15', sigma_MPa: '0.66', tau_MPa: '0.73', incluir: true },
  { etapa: '3', diametro_cm: '6.33', altura_cm: '9.93', area_cm2: '29.81', velocidad_mm_min: '0.14', sigma_MPa: '1.03', tau_MPa: '0.89', incluir: true },
  { etapa: '4', diametro_cm: '6.33', altura_cm: '9.93', area_cm2: '29.53', velocidad_mm_min: '0.14', sigma_MPa: '1.36', tau_MPa: '1.12', incluir: true },
];

export function emptyReadingRow(stage = '1'): RawReadingRow {
  return {
    etapa: stage,
    tiempo_s: '',
    sigma_MPa: '',
    tau_MPa: '',
    fuerza_normal_kN: '',
    fuerza_cortante_kN: '',
    despl_normal_mm: '',
    despl_cortante_mm: '',
    area_mm2: '',
  };
}

export function emptySummaryRow(stage = '1'): RawSummaryStageRow {
  return {
    etapa: stage,
    diametro_cm: '',
    altura_cm: '',
    area_cm2: '',
    velocidad_mm_min: '',
    sigma_MPa: '',
    tau_MPa: '',
    incluir: true,
  };
}

export function processReadings(
  rawRows: RawReadingRow[],
  mode: 'esfuerzos' | 'cargas',
  areaTreatment: AreaTreatment,
  fixedAreaMm2: number | null,
): { readings: ProcessedReading[]; error: string | null } {
  if (rawRows.length === 0) {
    return { readings: [], error: null };
  }

  const processed: ProcessedReading[] = [];
  const seenStageTime = new Set<string>();

  for (let i = 0; i < rawRows.length; i += 1) {
    const row = rawRows[i];
    const rowLabel = `Fila ${i + 1}`;
    const etapa = parseNum(row.etapa);
    const tiempo = parseNum(row.tiempo_s);
    const dn = parseNum(row.despl_normal_mm);
    const dh = parseNum(row.despl_cortante_mm);

    if (etapa === null || etapa < 1 || !Number.isInteger(etapa)) {
      return { readings: [], error: `${rowLabel}: "etapa" debe ser un entero ≥ 1.` };
    }
    if (tiempo === null || tiempo < 0) {
      return { readings: [], error: `${rowLabel}: "tiempo_s" debe ser numérico ≥ 0.` };
    }
    if (dn === null || dh === null) {
      return { readings: [], error: `${rowLabel}: desplazamientos incompletos o inválidos.` };
    }

    const key = `${etapa}:${tiempo}`;
    if (seenStageTime.has(key)) {
      return { readings: [], error: `${rowLabel}: tiempo duplicado (${tiempo} s) dentro de la etapa ${etapa}.` };
    }
    seenStageTime.add(key);

    if (mode === 'esfuerzos') {
      const sigma = parseNum(row.sigma_MPa);
      const tau = parseNum(row.tau_MPa);
      if (sigma === null || tau === null) {
        return { readings: [], error: `${rowLabel}: completa "sigma_MPa" y "tau_MPa".` };
      }
      if (sigma < 0 || tau < 0) {
        return { readings: [], error: `${rowLabel}: esfuerzos negativos — revisar convención de signos.` };
      }
      processed.push({
        etapa,
        tiempo_s: tiempo,
        despl_normal_mm: dn,
        despl_cortante_mm: dh,
        sigma_MPa: sigma,
        tau_MPa: tau,
      });
    } else {
      const fn = parseNum(row.fuerza_normal_kN);
      const ft = parseNum(row.fuerza_cortante_kN);
      if (fn === null || ft === null) {
        return { readings: [], error: `${rowLabel}: completa "fuerza_normal_kN" y "fuerza_cortante_kN".` };
      }
      if (fn < 0 || ft < 0) {
        return { readings: [], error: `${rowLabel}: cargas negativas — verificar convención de signos.` };
      }
      const rowArea = areaTreatment === 'por_lectura' ? parseNum(row.area_mm2) : fixedAreaMm2;
      if (rowArea === null || rowArea <= 0) {
        return {
          readings: [],
          error: areaTreatment === 'por_lectura'
            ? `${rowLabel}: "area_mm2" debe ser > 0.`
            : 'Ingresa un "Área de corte inicial (mm²)" > 0 en la pestaña 3.1 Probeta para convertir kN a MPa.',
        };
      }
      processed.push({
        etapa,
        tiempo_s: tiempo,
        despl_normal_mm: dn,
        despl_cortante_mm: dh,
        area_mm2: rowArea,
        fuerza_normal_kN: fn,
        fuerza_cortante_kN: ft,
        sigma_MPa: (1000 * fn) / rowArea,
        tau_MPa: (1000 * ft) / rowArea,
      });
    }
  }

  processed.sort((a, b) => (a.etapa - b.etapa) || (a.tiempo_s - b.tiempo_s));
  return { readings: processed, error: null };
}

export function groupByStage(readings: ProcessedReading[]): Map<number, ProcessedReading[]> {
  const map = new Map<number, ProcessedReading[]>();
  for (const r of readings) {
    const bucket = map.get(r.etapa);
    if (bucket) bucket.push(r);
    else map.set(r.etapa, [r]);
  }
  return map;
}

export function runReadingsDiagnostics(readings: ProcessedReading[], shearLimitMpa: number | null): DiagnosticAlert[] {
  const alerts: DiagnosticAlert[] = [];
  const grouped = groupByStage(readings);

  for (const [etapa, g] of grouped.entries()) {
    if (g.length === 0) continue;
    let peak = g[0];
    let peakIdx = 0;
    for (let i = 1; i < g.length; i += 1) {
      if (g[i].tau_MPa > peak.tau_MPa) {
        peak = g[i];
        peakIdx = i;
      }
    }

    const last = g[g.length - 1];
    if (peakIdx === g.length - 1 || Math.abs(last.tau_MPa - peak.tau_MPa) <= 1e-9) {
      alerts.push({
        nivel: 'ALERTA',
        etapa,
        tiempo_s: peak.tiempo_s,
        observacion: 'Máximo al final o igual al último: pico no confirmado',
      });
    }
    if (g.length < 5) {
      alerts.push({
        nivel: 'ALERTA',
        etapa,
        tiempo_s: peak.tiempo_s,
        observacion: 'Pocas lecturas; revisar resolución del pico',
      });
    }
    if (shearLimitMpa !== null) {
      for (const r of g) {
        if (r.tau_MPa > shearLimitMpa) {
          alerts.push({
            nivel: 'ALERTA',
            etapa,
            tiempo_s: r.tiempo_s,
            observacion: 'Esfuerzo supera umbral de revisión configurado',
          });
        }
      }
    }
    for (let i = 1; i < g.length - 1; i += 1) {
      const ref = Math.max(g[i - 1].tau_MPa, g[i + 1].tau_MPa);
      if (ref > 0 && g[i].tau_MPa > 1.5 * ref) {
        alerts.push({
          nivel: 'ALERTA',
          etapa,
          tiempo_s: g[i].tiempo_s,
          observacion: 'Salto aislado >50% respecto a vecinos; revisar lectura',
        });
      }
    }
    for (let i = 3; i < g.length; i += 1) {
      const v = g[i].despl_normal_mm;
      const sameRun =
        Math.abs(g[i - 3].despl_normal_mm - v) <= 1e-9 &&
        Math.abs(g[i - 2].despl_normal_mm - v) <= 1e-9 &&
        Math.abs(g[i - 1].despl_normal_mm - v) <= 1e-9;
      const runStartedHere = i === 3 || Math.abs(g[i - 4].despl_normal_mm - v) > 1e-9;
      if (sameRun && runStartedHere) {
        alerts.push({
          nivel: 'ALERTA',
          etapa,
          tiempo_s: g[i].tiempo_s,
          observacion: 'Cuatro lecturas verticales idénticas: revisar sensor o resolución',
        });
      }
    }
    for (let i = 1; i < g.length; i += 1) {
      if (g[i].despl_cortante_mm - g[i - 1].despl_cortante_mm < 0) {
        alerts.push({
          nivel: 'ALERTA',
          etapa,
          tiempo_s: peak.tiempo_s,
          observacion: 'Desplazamiento horizontal decreciente: revisar secuencia',
        });
        break;
      }
    }
  }

  return alerts;
}

export function buildStageSummaries(
  readings: ProcessedReading[],
  residualSelections: Record<number, ResidualWindowSelection>,
  includedOverrides: Record<number, { pico?: boolean; residual?: boolean }>,
): StageSummaryRow[] {
  const grouped = groupByStage(readings);
  const out: StageSummaryRow[] = [];

  for (const [etapa, g] of grouped.entries()) {
    let peak = g[0];
    for (let i = 1; i < g.length; i += 1) {
      if (g[i].tau_MPa > peak.tau_MPa) peak = g[i];
    }
    const tMin = g[0].tiempo_s;
    const tMax = g[g.length - 1].tiempo_s;
    const maximoAlFinal = Math.abs(g[g.length - 1].tau_MPa - peak.tau_MPa) <= 1e-9;

    const sel = residualSelections[etapa];
    let sigmaRes: number | null = null;
    let tauRes: number | null = null;
    let residualCount = 0;
    let residualValid = false;
    let residualReason: string | undefined;

    if (sel?.enabled) {
      const lo = Math.min(sel.fromTime, sel.toTime);
      const hi = Math.max(sel.fromTime, sel.toTime);
      const inWindow = g.filter(r => r.tiempo_s >= lo - 1e-9 && r.tiempo_s <= hi + 1e-9);
      residualCount = inWindow.length;
      if (inWindow.length >= 3 && lo > peak.tiempo_s) {
        sigmaRes = inWindow.reduce((sum, r) => sum + r.sigma_MPa, 0) / inWindow.length;
        tauRes = inWindow.reduce((sum, r) => sum + r.tau_MPa, 0) / inWindow.length;
        residualValid = true;
      } else {
        residualReason = 'Selecciona al menos tres lecturas posteriores al pico.';
      }
    }

    const override = includedOverrides[etapa];
    out.push({
      etapa,
      sigma_pico_MPa: peak.sigma_MPa,
      tau_pico_MPa: peak.tau_MPa,
      despl_pico_mm: peak.despl_cortante_mm,
      tiempo_pico_s: peak.tiempo_s,
      tiempo_min_s: tMin,
      tiempo_max_s: tMax,
      numero_lecturas: g.length,
      maximo_al_final: maximoAlFinal,
      sigma_residual_MPa: sigmaRes,
      tau_residual_MPa: tauRes,
      residual_count: residualCount,
      residual_valid: residualValid,
      residual_reason: residualReason,
      incluir_pico: override?.pico ?? true,
      incluir_residual: residualValid ? (override?.residual ?? true) : false,
    });
  }

  return out;
}

export function fitMohrCoulomb(points: { x: number; y: number }[]): MohrCoulombFit | null {
  const valid = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (valid.length < 3) return null;
  const distinctX = new Set(valid.map(p => p.x));
  if (distinctX.size < 3) return null;

  const n = valid.length;
  const meanX = valid.reduce((s, p) => s + p.x, 0) / n;
  const meanY = valid.reduce((s, p) => s + p.y, 0) / n;

  let sxx = 0;
  let sxy = 0;
  let sst = 0;
  for (const p of valid) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    sst += dy * dy;
  }
  if (sxx <= 1e-15) return null;

  const m = sxy / sxx;
  const c = meanY - m * meanX;
  const sse = valid.reduce((s, p) => {
    const err = p.y - (m * p.x + c);
    return s + err * err;
  }, 0);
  const r2 = sst > 1e-15 ? 1 - sse / sst : null;
  const phi = (Math.atan(m) * 180) / Math.PI;

  return { c, phi, m, r2, sse, n };
}

export function evaluateSummaryStages(
  rawRows: RawSummaryStageRow[],
  condition: string,
  refC: string,
  refPhi: string,
  tolC: string,
  tolPhi: string,
  isDemo: boolean,
): {
  rows: EvaluatedSummaryStage[];
  fit: MohrCoulombFit | null;
  alerts: DiagnosticAlert[];
  comparison: ParameterComparisonRow[];
} {
  const alerts: DiagnosticAlert[] = [];
  const rows: EvaluatedSummaryStage[] = rawRows.map(raw => {
    const etapa = parseNum(raw.etapa);
    const diametro = parseNum(raw.diametro_cm);
    const altura = parseNum(raw.altura_cm);
    const area = parseNum(raw.area_cm2);
    const velocidad = parseNum(raw.velocidad_mm_min);
    const sigma = parseNum(raw.sigma_MPa);
    const tau = parseNum(raw.tau_MPa);
    const l_d = diametro && diametro > 0 && altura !== null ? altura / diametro : null;
    const areaTransv = diametro && diametro > 0 ? (Math.PI * diametro * diametro) / 4 : null;
    const diffPct = area !== null && areaTransv && areaTransv > 0 ? 100 * (area / areaTransv - 1) : null;

    return {
      etapa,
      diametro_cm: diametro,
      altura_cm: altura,
      area_cm2: area,
      velocidad_mm_min: velocidad,
      sigma_MPa: sigma,
      tau_MPa: tau,
      incluir: raw.incluir,
      L_D: l_d,
      area_transversal_cm2: areaTransv,
      diferencia_area_pct: diffPct,
      tau_ajuste_MPa: null,
      error_MPa: null,
    };
  });

  if (rows.length === 0) {
    alerts.push({ nivel: 'ERROR', observacion: 'Sin registros en la tabla resumen.' });
  }
  const seenStages = new Set<number>();
  let badStages = false;
  for (const r of rows) {
    if (r.etapa === null || r.etapa < 1 || !Number.isInteger(r.etapa) || seenStages.has(r.etapa)) {
      badStages = true;
      break;
    }
    seenStages.add(r.etapa);
  }
  if (badStages) {
    alerts.push({ nivel: 'ERROR', observacion: 'Identificadores de etapa inválidos o duplicados.' });
  }
  if (rows.some(r => r.sigma_MPa === null || r.sigma_MPa < 0)) {
    alerts.push({ nivel: 'ERROR', observacion: 'sigma_MPa: vacío, negativo o no numérico.' });
  }
  if (rows.some(r => r.tau_MPa === null || r.tau_MPa < 0)) {
    alerts.push({ nivel: 'ERROR', observacion: 'tau_MPa: vacío, negativo o no numérico.' });
  }
  if (rows.some(r => r.diametro_cm === null || r.diametro_cm <= 0)) {
    alerts.push({ nivel: 'ALERTA', observacion: 'diametro_cm: completar o verificar valores positivos.' });
  }
  if (rows.some(r => r.altura_cm === null || r.altura_cm <= 0)) {
    alerts.push({ nivel: 'ALERTA', observacion: 'altura_cm: completar o verificar valores positivos.' });
  }
  if (rows.some(r => r.area_cm2 === null || r.area_cm2 <= 0)) {
    alerts.push({ nivel: 'ALERTA', observacion: 'area_cm2: completar o verificar valores positivos.' });
  }
  if (rows.some(r => r.velocidad_mm_min === null || r.velocidad_mm_min <= 0)) {
    alerts.push({ nivel: 'ALERTA', observacion: 'velocidad_mm_min: completar o verificar valores positivos.' });
  }
  const distinctAreas = new Set(rows.map(r => r.area_cm2).filter((v): v is number => v !== null));
  if (distinctAreas.size > 1) {
    alerts.push({
      nivel: 'ALERTA',
      observacion: 'Área variable: documentar geometría/corrección por etapa; no sustituir automáticamente por área circular.',
    });
  }

  const hasError = alerts.some(a => a.nivel === 'ERROR');
  const included = rows.filter(r => r.incluir && r.sigma_MPa !== null && r.tau_MPa !== null);
  const fit = hasError
    ? null
    : fitMohrCoulomb(included.map(r => ({ x: r.sigma_MPa as number, y: r.tau_MPa as number })));

  if (!fit) {
    alerts.push({
      nivel: 'ERROR',
      observacion: 'Ajuste no disponible: se requieren al menos 3 esfuerzos normales distintos válidos.',
    });
  } else {
    for (const r of rows) {
      if (r.sigma_MPa !== null) {
        r.tau_ajuste_MPa = fit.m * r.sigma_MPa + fit.c;
        if (r.tau_MPa !== null) r.error_MPa = r.tau_MPa - r.tau_ajuste_MPa;
      }
    }
    if (fit.m < 0 || fit.c < 0) {
      alerts.push({ nivel: 'ALERTA', observacion: 'Pendiente o intercepto negativo: revisar, no corregir automáticamente.' });
    }
    if (fit.r2 === null) {
      alerts.push({ nivel: 'ALERTA', observacion: 'R² no definido.' });
    }
  }

  if (included.length < rows.length) {
    alerts.push({ nivel: 'ALERTA', observacion: 'Etapas excluidas: documentar motivo.' });
  }
  if (condition === 'No identificada') {
    alerts.push({ nivel: 'ALERTA', observacion: 'Confirmar condición de resistencia; no asumir pico ni residual.' });
  }

  const comparison: ParameterComparisonRow[] = [];
  const rc = parseNum(refC);
  const rp = parseNum(refPhi);
  const tc = parseNum(tolC) ?? 0.05;
  const tp = parseNum(tolPhi) ?? 1.0;

  if (fit) {
    if (rc !== null) {
      const delta = Math.abs(fit.c - rc);
      const ok = delta <= tc;
      comparison.push({
        parametro: 'Cohesión (MPa)',
        calculado: fit.c,
        reportado: rc,
        diferencia: delta,
        tolerancia: tc,
        estado: ok ? 'Dentro de tolerancia' : 'Revisar',
      });
      if (!ok) alerts.push({ nivel: 'ALERTA', observacion: 'Cohesión fuera de tolerancia.' });
    }
    if (rp !== null) {
      const delta = Math.abs(fit.phi - rp);
      const ok = delta <= tp;
      comparison.push({
        parametro: 'Fricción (°)',
        calculado: fit.phi,
        reportado: rp,
        diferencia: delta,
        tolerancia: tp,
        estado: ok ? 'Dentro de tolerancia' : 'Revisar',
      });
      if (!ok) alerts.push({ nivel: 'ALERTA', observacion: 'Fricción fuera de tolerancia.' });
    }
  }
  if (!isDemo && (rc === null || rp === null)) {
    alerts.push({ nivel: 'INFO', observacion: 'Comparación externa incompleta; no implica error del ensayo.' });
  }

  return { rows, fit, alerts, comparison };
}

/**
 * Lee un archivo CSV o XLSX en el navegador y devuelve cabeceras y filas como texto.
 */
export async function parseSpreadsheetFile(file: File): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('El archivo no contiene hojas válidas.');
  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' });
  if (matrix.length < 2) throw new Error('El archivo debe incluir una fila de encabezados y al menos una fila de datos.');

  const headers = (matrix[0] ?? []).map((cell, idx) => {
    const label = String(cell ?? '').trim();
    return label || `Columna_${idx + 1}`;
  });
  const rows: Record<string, string>[] = [];
  for (let i = 1; i < matrix.length; i += 1) {
    const line = matrix[i] ?? [];
    if (line.every(cell => String(cell ?? '').trim() === '')) continue;
    const obj: Record<string, string> = {};
    headers.forEach((header, idx) => {
      const val = line[idx];
      obj[header] = val === null || val === undefined ? '' : String(val).trim();
    });
    rows.push(obj);
  }
  if (rows.length === 0) throw new Error('No se encontraron filas de datos no vacías en el archivo.');
  return { headers, rows };
}

const COLUMN_ALIASES: Record<string, string[]> = {
  etapa: ['etapa', 'stage', 'step', 'fase'],
  tiempo_s: ['tiempo_s', 'tiempo', 'time', 'time_s', 't_s', 'segundos'],
  sigma_MPa: ['sigma_mpa', 'sigma', 'esfuerzo_normal', 'esf_normal', 'sn', 'normal_stress'],
  tau_MPa: ['tau_mpa', 'tau', 'esfuerzo_cortante', 'esf_corte', 'shear_stress'],
  fuerza_normal_kN: ['fuerza_normal_kn', 'fuerza_normal', 'carga_normal', 'fn', 'normal_load'],
  fuerza_cortante_kN: ['fuerza_cortante_kn', 'fuerza_cortante', 'carga_corte', 'ft', 'shear_load'],
  despl_normal_mm: ['despl_normal_mm', 'desplazamiento_vertical', 'despl_vertical', 'despl_normal', 'dn', 'dv'],
  despl_cortante_mm: ['despl_cortante_mm', 'desplazamiento_horizontal', 'despl_horizontal', 'despl_cortante', 'dh'],
  area_mm2: ['area_mm2', 'area', 'area_corte'],
  diametro_cm: ['diametro_cm', 'diametro', 'd_cm'],
  altura_cm: ['altura_cm', 'altura', 'h_cm'],
  area_cm2: ['area_cm2', 'area'],
  velocidad_mm_min: ['velocidad_mm_min', 'velocidad', 'speed'],
  incluir: ['incluir', 'include', 'activo'],
};

function normalizeHeaderName(name: string) {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export function guessColumnMapping(fields: readonly string[], fileHeaders: string[]): Record<string, string> {
  const normalizedHeaders = new Map(fileHeaders.map(h => [normalizeHeaderName(h), h]));
  const mapping: Record<string, string> = {};
  for (const field of fields) {
    if (fileHeaders.includes(field)) {
      mapping[field] = field;
      continue;
    }
    const aliases = COLUMN_ALIASES[field] ?? [normalizeHeaderName(field)];
    let found = '';
    for (const alias of aliases) {
      const match = normalizedHeaders.get(alias);
      if (match) {
        found = match;
        break;
      }
    }
    mapping[field] = found;
  }
  return mapping;
}

export function downloadCsvFile(filename: string, columns: readonly string[], rows: Record<string, unknown>[]) {
  const escape = (val: unknown) => {
    const s = val === null || val === undefined ? '' : String(val);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [columns.join(',')];
  for (const r of rows) {
    lines.push(columns.map(col => escape(r[col])).join(','));
  }
  const blob = new Blob(['\ufeff' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  triggerBlobDownload(filename, blob);
}

export function downloadJsonFile(filename: string, payload: unknown) {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
  triggerBlobDownload(filename, blob);
}

export function downloadWorkbookFile(
  filename: string,
  sheets: { name: string; rows: Record<string, unknown>[] }[],
) {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const safeRows = sheet.rows.length > 0 ? sheet.rows : [{}];
    const ws = XLSX.utils.json_to_sheet(safeRows);
    XLSX.utils.book_append_sheet(wb, ws, sheet.name.slice(0, 31));
  }
  XLSX.writeFile(wb, filename);
}

function triggerBlobDownload(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Calcula ticks legibles y espaciados uniformemente para ejes de gráficos SVG.
 */
export function niceAxisBounds(values: number[], forceZeroMin = false, paddingRatio = 0.08): {
  min: number;
  max: number;
  ticks: number[];
} {
  const valid = values.filter(Number.isFinite);
  if (valid.length === 0) return { min: 0, max: 1, ticks: [0, 0.25, 0.5, 0.75, 1] };

  let rawMin = Math.min(...valid);
  let rawMax = Math.max(...valid);
  if (forceZeroMin && rawMin > 0) rawMin = 0;

  if (Math.abs(rawMax - rawMin) < 1e-9) {
    const pad = Math.max(0.5, Math.abs(rawMax) * 0.2);
    rawMin = forceZeroMin ? Math.min(0, rawMin) : rawMin - pad;
    rawMax = rawMax + pad;
  } else {
    const span = rawMax - rawMin;
    rawMin = forceZeroMin ? Math.min(0, rawMin) : rawMin - span * paddingRatio;
    rawMax = rawMax + span * paddingRatio;
  }

  const span = rawMax - rawMin;
  const roughStep = span / 5;
  const pow = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const frac = roughStep / pow;
  const stepMult = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 5 ? 5 : 10;
  const step = stepMult * pow;

  const min = Math.floor(rawMin / step) * step;
  const max = Math.ceil(rawMax / step) * step;
  const ticks: number[] = [];
  for (let v = min; v <= max + step * 0.001; v += step) {
    ticks.push(Math.round(v * 1e6) / 1e6);
  }
  return { min, max, ticks };
}
