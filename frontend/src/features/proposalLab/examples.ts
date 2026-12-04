import type { ProposalColumn, ProposalRow } from './formats';

/**
 * Explicit, user-triggered example fixtures. Values are transcribed from laboratory
 * report screenshots / README. They are never loaded automatically nor saved.
 * mode 'replace': the table takes the fixture's row count.
 * mode 'first-row': values are merged into row 1 only (README verification case).
 */
export type AssayExample = { label: string; source: string; mode: 'replace' | 'first-row'; rows: ProposalRow[] };

const s = (v: number | string) => String(v);
const zip = (keys: Record<string, (number | string)[]>, extra: ProposalRow = {}): ProposalRow[] => {
  const n = Math.max(...Object.values(keys).map((a) => a.length));
  return Array.from({ length: n }, (_, i) => {
    const o: ProposalRow = { ...extra };
    for (const [k, a] of Object.entries(keys)) o[k] = s(a[i]);
    return o;
  });
};

const CONTROLS = 'CONTROLS';

const EXAMPLES: Record<string, Record<string, AssayExample>> = {
  [CONTROLS]: {
    UCS: { label: 'Ejemplo UCS', source: 'Referencia de compresión uniaxial', mode: 'replace', rows: [{ d: '6.1', h: '12.58', p: '206', rotura: '3 Corte por discontinuidad' }] },
    CE: { label: 'Ejemplo CE', source: 'Referencia de constantes elásticas', mode: 'replace', rows: [{ d: '6.05', h: '13.12', p: '279.85', e: '21.23', nu: '0.26', rotura: '1 Corte plano diagonal' }] },
    TI: {
      label: 'Ejemplo TI',
      source: 'Referencia de tracción indirecta',
      mode: 'replace',
      rows: zip({ probeta: [1, 2, 3, 4, 5], d: [6.1, 6.1, 6.1, 6.1, 6.1], t: [3.53, 3.54, 3.48, 3.5, 3.59], p: [40.31, 38.4, 40.16, 41.5, 40.4] }, { excluir: false }),
    },
    TX: {
      label: 'Ejemplo TX',
      source: 'Referencia de compresión triaxial',
      mode: 'replace',
      rows: zip({ d: [6.09, 6.09, 6.09], h: [12.45, 12.63, 12.55], s3: [6, 8, 12], s1: [135.6, 148.2, 170.9] }, { p: '', excluir: false }),
    },
    PF: { label: 'Ejemplo PF', source: 'Referencia de propiedades físicas', mode: 'replace', rows: [{ probeta: '1', m_nat: '250', m_seca: '248', m_sat: '252', m_sum: '155', vol: '' }] },
  },
};

export function getExample(lab: string, test: string, columns: ProposalColumn[]): AssayExample | null {
  const ex = EXAMPLES[lab]?.[test];
  if (!ex) return null;
  const editable = new Set(columns.filter((c) => !c.calc).map((c) => c.key));
  // Only offer an example whose keys all exist in the current schema.
  return ex.rows.every((r) => Object.keys(r).every((k) => editable.has(k))) ? ex : null;
}

/** Applies an example over rows built from schema defaults so dropdowns stay valid. */
export function applyExample(ex: AssayExample, current: ProposalRow[], blank: () => ProposalRow): ProposalRow[] {
  if (ex.mode === 'first-row') {
    const base = current.length ? current : [blank()];
    return base.map((r, i) => (i === 0 ? { ...r, ...ex.rows[0] } : r));
  }
  return ex.rows.map((r) => ({ ...blank(), ...r }));
}

/** Empty row: clears numeric/text values, keeps valid dropdown defaults, unchecks flags. */
export function clearedRow(columns: ProposalColumn[], index: number): ProposalRow {
  const o: ProposalRow = {};
  columns.forEach((c) => {
    if (c.calc) return;
    if (c.tipo === 'bool') o[c.key] = false;
    else if (c.tipo === 'sel') o[c.key] = String(c.defecto ?? '');
    else if (c.key === 'probeta' && c.tipo === 'txt') o[c.key] = String(index + 1);
    else o[c.key] = '';
  });
  return o;
}

/** True when a row holds user-entered measurements (any non-empty numeric value). */
export function rowHasMeasurements(columns: ProposalColumn[], r: ProposalRow): boolean {
  return columns.some((c) => !c.calc && c.tipo === 'num' && r[c.key] !== '' && r[c.key] != null);
}
