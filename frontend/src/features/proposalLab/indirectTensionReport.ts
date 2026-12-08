import type { ProposalRow } from './formats';
import { proposalNumber } from './proposalUtils';
import resultsTable from './reportTemplates/traccion-indirecta.html?raw';

function millimetres(value: string | boolean | undefined) {
  const centimetres = proposalNumber(value);
  return centimetres === null ? null : centimetres * 10;
}

function twoDecimals(value: number | null) {
  return value !== null && Number.isFinite(value) ? value.toFixed(2) : '';
}

export function indirectTensionReportRow(row: ProposalRow) {
  const diameter = millimetres(row.d);
  const height = millimetres(row.t);
  const load = proposalNumber(row.p);
  const rate = typeof row.razon_carga === 'string' ? row.razon_carga.trim() : '';
  const validDimensions = diameter !== null && diameter > 0 && height !== null && height > 0;
  const calculated = validDimensions && load !== null && load > 0
    ? 2 * load * 1000 / (Math.PI * diameter * height)
    : null;
  const resistance = Number.isFinite(calculated) ? calculated : null;

  return {
    resistance,
    cells: [
      typeof row.probeta === 'string' ? row.probeta.trim() : '',
      twoDecimals(diameter),
      twoDecimals(height),
      twoDecimals(validDimensions ? height / diameter : null),
      twoDecimals(diameter !== null && diameter > 0 ? Math.PI * diameter ** 2 / 4 : null),
      proposalNumber(rate) === null ? '' : rate,
      twoDecimals(load),
      twoDecimals(resistance),
    ],
  };
}

export function indirectTensionStatistics(resistances: readonly number[]) {
  const count = resistances.length;
  const mean = count > 0 ? resistances.reduce((sum, value) => sum + value, 0) / count : null;
  if (mean === null || count < 2) {
    return { mean, deviation: null, coefficient: null };
  }

  const squaredDeviations = resistances.reduce((sum, value) => sum + (value - mean) ** 2, 0);
  const deviation = Math.sqrt(squaredDeviations / (count - 1));
  return { mean, deviation, coefficient: mean !== 0 ? deviation / mean : null };
}

export function renderIndirectTensionResults(container: Element, rows: readonly ProposalRow[]) {
  const template = container.ownerDocument.createElement('template');
  template.innerHTML = resultsTable;
  const body = template.content.querySelector<HTMLTableSectionElement>('.tabla-resultados tbody');
  if (!body) return;

  const resistances: number[] = [];
  for (const row of rows) {
    const result = indirectTensionReportRow(row);
    if (result.resistance !== null) resistances.push(result.resistance);

    const tr = body.insertRow();
    for (const value of result.cells) {
      tr.insertCell().textContent = value;
    }
  }

  const { mean, deviation, coefficient } = indirectTensionStatistics(resistances);
  const statistics = {
    mean: twoDecimals(mean),
    deviation: twoDecimals(deviation),
    coefficient: twoDecimals(coefficient === null ? null : coefficient * 100),
  };
  for (const [field, value] of Object.entries(statistics)) {
    const cell = template.content.querySelector('[data-ti-stat="' + field + '"]');
    if (cell) cell.textContent = value;
  }
  container.replaceChildren(template.content);
}
