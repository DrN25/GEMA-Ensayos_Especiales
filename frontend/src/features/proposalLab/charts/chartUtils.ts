export const CHART_PALETTE = [
  '#0284c7', // sky-600
  '#ea580c', // orange-600
  '#059669', // emerald-600
  '#dc2626', // red-600
  '#7c3aed', // violet-600
  '#0d9488', // teal-600
  '#ca8a04', // yellow-600
  '#db2777', // pink-600
] as const;

export function seriesColor(indexOrStage: number) {
  return CHART_PALETTE[(Math.max(1, indexOrStage) - 1) % CHART_PALETTE.length];
}

export const fmt3 = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 });
export const fmt2 = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

export function formatTick(val: number) {
  if (Math.abs(val) < 1e-9) return '0';
  return Number.isInteger(val) ? String(val) : fmt3.format(val);
}

export function downloadSvgElement(svgEl: SVGSVGElement | null, filename: string) {
  if (!svgEl) return;
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  const cs = getComputedStyle(document.documentElement);
  const bg = cs.getPropertyValue('--bg-app').trim() || '#ffffff';
  const textPrimary = `rgb(${cs.getPropertyValue('--slate-100').trim() || '15, 23, 42'})`;
  const textMuted = `rgb(${cs.getPropertyValue('--slate-400').trim() || '71, 85, 105'})`;
  const borderCol = `rgb(${cs.getPropertyValue('--navy-800').trim() || '203, 213, 225'})`;
  style.textContent = `
    svg { background: ${bg}; font-family: Inter, system-ui, sans-serif; }
    .fill-slate-100 { fill: ${textPrimary}; }
    .fill-slate-400 { fill: ${textMuted}; }
    .stroke-navy-800 { stroke: ${borderCol}; }
    .stroke-slate-400\\/50 { stroke: ${borderCol}; }
  `;
  clone.insertBefore(style, clone.firstChild);

  const serializer = new XMLSerializer();
  const content = serializer.serializeToString(clone);
  const blob = new Blob([content], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * Calcula ticks legibles y espaciados uniformemente para ejes de gráficos SVG.
 */
export function niceAxisBounds(
  values: number[],
  forceZeroMin = false,
  paddingRatio = 0.08,
): { min: number; max: number; ticks: number[] } {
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

export interface LinearRegressionResult {
  m: number;
  b: number;
  r2: number | null;
  sse: number;
  n: number;
}

/**
 * Regresión lineal por mínimos cuadrados con mínimo de puntos x distintos.
 */
export function fitLinearOLS(
  points: { x: number; y: number }[],
  minDistinctX = 3,
): LinearRegressionResult | null {
  const valid = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (valid.length < minDistinctX) return null;
  if (new Set(valid.map(p => p.x)).size < minDistinctX) return null;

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
  const b = meanY - m * meanX;
  const sse = valid.reduce((s, p) => {
    const err = p.y - (m * p.x + b);
    return s + err * err;
  }, 0);
  const r2 = sst > 1e-15 ? 1 - sse / sst : null;

  return { m, b, r2, sse, n };
}
