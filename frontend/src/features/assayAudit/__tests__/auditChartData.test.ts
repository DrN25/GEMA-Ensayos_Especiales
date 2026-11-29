import { describe, expect, it } from 'vitest';
import { summarizeAuditCharts } from '../auditChartData';

describe('Audit charts', () => {
  it('counts each control once regardless of its finding and pending counts', () => {
    const controls = [
      { categoria: 'Corte directo', estado: 'Revisar', hallazgos: 40, pendientes: 10 },
      { categoria: 'Corte directo', estado: 'Pendiente', hallazgos: 0, pendientes: 5 },
      { categoria: 'Corte directo', estado: 'Conforme', hallazgos: 0, pendientes: 0 },
      { categoria: 'Triaxial', estado: 'Revisar', hallazgos: 1, pendientes: 0 },
      { categoria: 'Tracción indirecta', estado: 'No aplica', hallazgos: 0, pendientes: 0 },
    ] as const;
    const charts = summarizeAuditCharts(controls);
    expect(charts.total).toBe(5);
    expect(charts.counts).toEqual({ Conforme: 1, Revisar: 2, Pendiente: 1, 'No aplica': 1 });
    expect(charts.counts.Revisar / charts.total).toBe(0.4);
    expect(charts.categories).toEqual([
      { categoria: 'Corte directo', revisar: 1, pendiente: 1 },
      { categoria: 'Triaxial', revisar: 1, pendiente: 0 },
    ]);
    expect(charts.scale).toBe(2);
  });

  it('keeps empty and non-applicable results out of the priority chart', () => {
    const empty = summarizeAuditCharts([]);
    expect(empty.total).toBe(0);
    expect(empty.scale).toBe(1);
    expect(summarizeAuditCharts([{ categoria: 'Triaxial', estado: 'No aplica' }]).categories).toEqual([]);
  });
});
