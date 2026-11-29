import { utils, type WorkSheet } from 'xlsx';
import { COLUMNS_CONFIG, type ColumnDef } from './columnsConfig';

const aliases: Record<string, string[]> = {
  idd: ['id', 'idd_val', 'key', 'index'],
  sondaje: ['drillhole', 'hole', 'borehole'],
  codigo_muestra: ['muestra', 'sample', 'sample_code'],
  desde: ['from', 'desde_m', 'depth_from'],
  hasta: ['to', 'hasta_m', 'depth_to'],
  laboratorio: ['lab', 'laboratory'],
  proyecto: ['project'],
  tipo_ensayo: ['tipo ensayo'],
  ucs_rotura: ['rotura ucs', 'rotura ux'],
  triaxial_rotura: ['rotura tx'],
  corte_cohesion_mpa: ['cd cohesion mpa', 'corte cohesion mpa'],
  corte_angulo_friccion: ['cd ang friccion', 'cd angulo friccion'],
  triaxial_cohesion_mpa: ['tx cohesion mpa'],
  triaxial_angulo_friccion: ['tx ang friccion', 'tx angulo friccion'],
};
const numericText = /^[+-]?(?:\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?$/i;
const maxIdd = 2147483647;
const normalize = (value: unknown) => String(value ?? '').toLowerCase().normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
const keys = new Set(['idd', 'sondaje', 'codigo_muestra']);
const namedFields = new Map<string, ColumnDef>();
const byHeading = new Map<string, ColumnDef[]>();
for (const column of COLUMNS_CONFIG) {
  for (const name of [column.dbName, ...(aliases[column.dbName] ?? [])]) {
    namedFields.set(normalize(name), column);
  }
  const label = normalize(column.excelName);
  byHeading.set(label, [...(byHeading.get(label) ?? []), column]);
}

type ImportValue = string | number | null;
export type AssayImportRow = Record<string, ImportValue> & { _source: 'excel'; _excelRowNumber: number };

export interface AssayImportSheet {
  grid: unknown[][];
  sheet: WorkSheet;
  headerIndex: number;
  labels: string[];
  mappings: Record<string, number>;
}

export function assayImportSheet(sheet: WorkSheet): AssayImportSheet {
  if (!sheet['!ref']) throw new Error('La hoja está vacía.');
  const range = utils.decode_range(sheet['!ref']);
  // Anchor at A1 so diagnostics and column letters match the original workbook.
  range.s = { r: 0, c: 0 };
  const grid = utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: null, range });
  let headerIndex = -1;
  let bestScore = 0;
  grid.slice(0, 15).forEach((row, index) => {
    const candidates = row.map(normalize).flatMap(value =>
      namedFields.has(value) ? [namedFields.get(value)!] : (byHeading.get(value) ?? []));
    const fields = new Set(candidates.map(field => field.dbName));
    if (fields.size >= 2 && [...keys].some(key => fields.has(key)) && fields.size > bestScore) {
      headerIndex = index;
      bestScore = fields.size;
    }
  });
  if (headerIndex < 0) throw new Error('No se encontró una cabecera de ensayos en las primeras 15 filas.');

  const headings = grid[headerIndex].map(normalize);
  const mappings: Record<string, number> = {};
  const claimed = new Map<number, ColumnDef>();
  function assignUnique(candidates: (heading: string) => ColumnDef[]) {
    const proposals = new Map<ColumnDef, number[]>();
    headings.forEach((heading, i) => {
      if (!heading || claimed.has(i)) return;
      const options = candidates(heading);
      if (options.length !== 1 || mappings[options[0].dbName] !== undefined) return;
      const field = options[0];
      proposals.set(field, [...(proposals.get(field) ?? []), i]);
    });
    for (const [field, indices] of proposals) {
      if (indices.length !== 1) continue;
      mappings[field.dbName] = indices[0];
      claimed.set(indices[0], field);
    }
  }
  assignUnique(heading => {
    const field = namedFields.get(heading);
    return field ? [field] : [];
  });
  assignUnique(heading => byHeading.get(heading) ?? []);

  // Old templates repeat labels such as Rotura and Cohesión in separate blocks.
  // Use the immediately preceding identified column's module as evidence.
  let preceding: ColumnDef | undefined;
  headings.forEach((heading, i) => {
    if (claimed.has(i)) {
      preceding = claimed.get(i);
      return;
    }
    const options = byHeading.get(heading) ?? [];
    if (options.length < 2) return;
    const field = options.find(column => column.module === preceding?.module);
    if (field && mappings[field.dbName] === undefined) mappings[field.dbName] = i;
  });

  const labels = grid[headerIndex].map((header, i) => utils.encode_col(i) + ': ' + (String(header ?? '').trim() || '[Vacío]'));
  return { grid, sheet, headerIndex, labels, mappings };
}

function empty(value: unknown) {
  return value == null || (typeof value === 'string' && !value.trim());
}

function cellValue(raw: unknown, column: ColumnDef): ImportValue {
  if (empty(raw)) return null;
  if (column.type === 'string') {
    if (typeof raw !== 'string' && typeof raw !== 'number') throw new Error('Se esperaba texto.');
    return String(raw).trim();
  }
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '-' || text === '--') return null;
  const value = typeof raw === 'number' ? raw : numericText.test(text) ? Number(text.replace(',', '.')) : NaN;
  if (!Number.isFinite(value)) throw new Error('Se esperaba un número. Usa coma o punto decimal sin separador de miles.');
  if (column.type === 'int' && (!Number.isInteger(value) || value < -2147483648 || value > maxIdd)) {
    throw new Error('Se esperaba un entero dentro del rango de SQL Server.');
  }
  if (column.dbName === 'idd' && value <= 0) throw new Error('El IDD debe ser un entero positivo.');
  return value;
}

export function assayImportRows(source: AssayImportSheet, mappings: Record<string, number>) {
  const { grid, sheet, headerIndex } = source;
  const rows: AssayImportRow[] = [];
  const issues: string[] = [];
  let issueCount = 0;
  const columns = COLUMNS_CONFIG.flatMap(field => mappings[field.dbName] === undefined
    ? [] : [{ field, index: mappings[field.dbName] }]);

  for (let r = headerIndex + 1; r < grid.length; r++) {
    const cells = grid[r];
    if (!cells) continue;
    let hasData = false;
    const record: AssayImportRow = { _source: 'excel', _excelRowNumber: r + 1 };
    for (const { field, index } of columns) {
      const raw = cells[index];
      const blank = empty(raw);
      const cell = blank ? sheet[utils.encode_cell({ c: index, r })] : undefined;
      if (blank && !cell?.f && cell?.t !== 'e') {
        record[field.dbName] = null;
        continue;
      }
      hasData = true;
      try {
        if (cell?.t === 'e') throw new Error('La celda contiene un error de Excel.');
        if (cell?.f && cell.v == null) throw new Error('La fórmula no tiene un resultado guardado. Recalcula y guarda el libro en Excel.');
        record[field.dbName] = cellValue(raw, field);
      } catch (error) {
        issueCount++;
        if (issues.length < 6) {
          const address = utils.encode_cell({ c: index, r });
          issues.push(address + ' · ' + field.excelName + ' — ' + (error as Error).message);
        }
      }
    }
    if (hasData) rows.push(record);
  }
  return { rows, issueCount, issues };
}

export function importBorehole(row: AssayImportRow) {
  return String(row.sondaje ?? '').trim() || 'Sin sondaje';
}
