import * as XLSX from 'xlsx';

export function parseNum(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().replace(',', '.');
  if (!trimmed) return null;
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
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
  // Triaxial
  probeta: ['probeta', 'muestra', 'specimen', 'sample', 'codigo_probeta'],
  diametro_mm: ['diametro_mm', 'diametro', 'd_mm'],
  longitud_mm: ['longitud_mm', 'longitud', 'altura_mm', 'l_mm'],
  base_medicion_mm: ['base_medicion_mm', 'base_medicion', 'gauge_length'],
  tipo_rotura: ['tipo_rotura', 'rotura', 'failure_mode'],
  observaciones: ['observaciones', 'observacion', 'notas'],
  area_reportada_cm2: ['area_reportada_cm2', 'area_cm2', 'area_reportada'],
  confinamiento_nominal_MPa: ['confinamiento_nominal_mpa', 'confinamiento_nominal', 'sigma3_nominal'],
  razon_MPa_s: ['razon_mpa_s', 'razon', 'tasa_carga'],
  sigma3_MPa: ['sigma3_mpa', 'sigma_3_mpa', 'sigma3', 'sigma_3', 's3', 'confinamiento'],
  sigma1_MPa: ['sigma1_mpa', 'sigma_1_mpa', 'sigma1', 'sigma_1', 's1', 'resistencia_triaxial'],
  q_MPa: ['q_mpa', 'q', 'esfuerzo_diferencial'],
  carga_diferencial_kN: ['carga_diferencial_kn', 'carga_diferencial', 'p_kn', 'carga'],
  despl_axial_mm: ['despl_axial_mm', 'desplazamiento_axial', 'despl_axial'],
  deform_lateral_pct: ['deform_lateral_pct', 'deformacion_lateral', 'exp_lateral'],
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
