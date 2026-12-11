import type { ProposalColumn, ProposalFormat, ProposalRow } from './formats';
import { proposalNumber } from './proposalUtils';
import { reportFields, type ReportBlock, type ReportSection, type ReportValue } from './proposalReportData';

function columnLabel(column: ProposalColumn) {
  return column.label + (column.unidad && column.unidad !== '-' ? ' (' + column.unidad + ')' : '');
}

export function simpleLaboratoryReport(assay: 'CE' | 'UCS', format: ProposalFormat, header: ProposalRow, rows: readonly ProposalRow[], operator: string): ReportSection[] {
  function cell(row: ProposalRow, column: ProposalColumn): ReportValue {
    if (column.key === 'ld') {
      const diameter = proposalNumber(row.d);
      const height = proposalNumber(row.h);
      return diameter !== null && diameter > 0 && height !== null && height > 0 ? (height / diameter).toFixed(3) : null;
    }
    if (column.calc) return null;
    return column.tipo === 'num' ? proposalNumber(row[column.key]) : row[column.key];
  }

  const blocks: ReportBlock[] = [
    reportFields('Datos de Laboratorio', [
      ['Operador', operator],
      ['Formato', format.titulo],
      ['Referencia de laboratorio', format.norma],
      ...format.cabecera.map((column): [string, ReportValue] => [columnLabel(column), cell(header, column)]),
    ]),
    {
      kind: 'table',
      title: 'Mediciones de probetas',
      headers: ['Probeta', ...format.columnas.map(columnLabel)],
      rows: rows.map((row, index) => [index + 1, ...format.columnas.map(column => cell(row, column))]),
    },
  ];
  return [{ title: assay === 'CE' ? 'Determinación de constantes elásticas' : 'Compresión uniaxial (UCS)', blocks }];
}
