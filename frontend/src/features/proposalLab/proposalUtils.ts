export type LithologyTriple = [string, string, string];

export const fieldClass =
  'w-full min-w-0 rounded-lg border border-navy-800 bg-navy-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-60';

export const buttonClass =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-sky-600/35 bg-sky-500/10 px-3 py-2 text-xs font-bold text-sky-700 hover:bg-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:border-sky-500/30 dark:text-sky-400';

export const sectionCardClass =
  'rounded-xl border border-navy-800 bg-navy-900/45 p-4 sm:p-5 space-y-4';

export const sectionTitleClass =
  'border-b border-navy-800/80 pb-2.5 text-xs font-bold uppercase tracking-wider text-slate-300';

export function proposalNumber(value: string | boolean | undefined) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const normalized = value.trim().replace(',', '.');
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Normaliza entradas numéricas positivas a un máximo de 6 dígitos enteros y 2 decimales.
 */
export function sanitizeDecimal6_2(raw: string): string | null {
  const normalized = raw.replace(',', '.').replace(/[^\d.]/g, '');
  if (!normalized) return '';
  if (normalized === '.') return '0.';
  const [wholeRaw, ...rest] = normalized.split('.');
  const whole = wholeRaw ? wholeRaw.slice(0, 6) : '0';
  if (rest.length === 0) return whole;
  const decimals = rest.join('').slice(0, 2);
  return `${whole}.${decimals}`;
}

export function sanitizeLithologyCode(raw: string): string {
  return raw.toUpperCase().slice(0, 10);
}
