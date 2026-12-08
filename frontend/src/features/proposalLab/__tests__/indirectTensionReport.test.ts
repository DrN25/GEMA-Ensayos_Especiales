import { describe, expect, it } from 'vitest';
import { indirectTensionReportRow, indirectTensionStatistics } from '../indirectTensionReport';
import { identifyIndirectTensionRows, indirectTensionSpecimens } from '../indirectTensionPhotos';

describe('Resultados de Tracción Indirecta en el reporte de Propuesta', () => {
  it('convierte dimensiones a milímetros y calcula los valores por probeta', () => {
    expect(indirectTensionReportRow({
      probeta: 'P-01', d: '6,1', t: '3,53', p: '40,31', razon_carga: '0,0125',
    }).cells).toEqual(['P-01', '61.00', '35.30', '0.58', '2922.47', '0,0125', '40.31', '11.92']);
  });

  it('respeta las condiciones de Excel cuando falta una dimensión o la carga no es positiva', () => {
    expect(indirectTensionReportRow({ probeta: 'P-01', d: '6.1', t: '', p: '40.31' }).cells)
      .toEqual(['P-01', '61.00', '', '', '2922.47', '', '40.31', '']);
    expect(indirectTensionReportRow({ probeta: 'P-02', d: '0', t: '3.53', p: '40.31' }).cells)
      .toEqual(['P-02', '0.00', '35.30', '', '', '', '40.31', '']);
    expect(indirectTensionReportRow({ probeta: 'P-03', d: '6.1', t: '3.53', p: '-1' }).cells)
      .toEqual(['P-03', '61.00', '35.30', '0.58', '2922.47', '', '-1.00', '']);
  });

  it('deja vacíos los campos con texto no numérico', () => {
    expect(indirectTensionReportRow({ probeta: 'P-01', d: 'inválido', t: '', p: '—', razon_carga: 'N/A' }).cells)
      .toEqual(['P-01', '', '', '', '', '', '', '']);
  });

  it('lee la carga de rotura con o sin una razón de carga', () => {
    const measured = { probeta: 'P-01', d: '6,1', t: '3,53' };
    expect(indirectTensionReportRow({ ...measured, p: ' 40,31 ' }).cells.slice(5))
      .toEqual(['', '40.31', '11.92']);
    expect(indirectTensionReportRow({ ...measured, razon_carga: '0,05' }).cells.slice(5))
      .toEqual(['0,05', '', '']);
  });

  it('usa la desviación muestral y conserva vacías las estadísticas sin suficientes resistencias', () => {
    expect(indirectTensionStatistics([])).toEqual({ mean: null, deviation: null, coefficient: null });
    expect(indirectTensionStatistics([12])).toEqual({ mean: 12, deviation: null, coefficient: null });
    expect(indirectTensionStatistics([10, 12, 14])).toEqual({ mean: 12, deviation: 2, coefficient: 1 / 6 });
    expect(indirectTensionStatistics([12, 12])).toEqual({ mean: 12, deviation: 0, coefficient: 0 });
  });

  it('conserva la identidad de las fotografías al editar y quitar otras probetas', () => {
    const [one, two] = identifyIndirectTensionRows([{ probeta: 'P-01' }, { probeta: 'P-02' }]);
    const [first, second] = indirectTensionSpecimens([one, two]);
    expect(first.id).not.toBe(second.id);
    const moved = identifyIndirectTensionRows([{ ...two, probeta: 'P-02B' }]);
    expect(indirectTensionSpecimens(moved)).toEqual([{ id: second.id, label: 'Probeta N° P-02B' }]);
    const replaced = identifyIndirectTensionRows([{ probeta: 'P-02' }]);
    expect(indirectTensionSpecimens(replaced)[0].id).not.toBe(second.id);
  });
});
