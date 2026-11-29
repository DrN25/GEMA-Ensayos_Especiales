import { utils } from 'xlsx';
import { describe, expect, it } from 'vitest';
import { assayImportRows, assayImportSheet, importBorehole } from '../assayExcelImport';

describe('Importación de Registro Maestro', () => {
  it('mapea cabeceras reales y conserva signo, precisión y mediciones originales', () => {
    const sheet = utils.aoa_to_sheet([
      ['Ensayos'],
      ['id', 'Sondaje diamantino', 'Código de muestra', 'Elevación (msnm)', 'Relación de Poisson',
        'Longitud de muestra (m)', 'CD_Cohesion (Mpa)', 'TX_Cohesion (Mpa)', 'Rotura_UX', 'Rotura_TX'],
      [47, 'DH', null, -9.125023, '0,60459', 0.12456, 0.15678, 0.29387, 'I', 'III'],
      [48, null, null, 3.120004, '--'],
    ]);
    const source = assayImportSheet(sheet);
    const parsed = assayImportRows(source, source.mappings);
    expect(source.headerIndex).toBe(1);
    expect(parsed.issueCount).toBe(0);
    expect(parsed.rows[0]).toMatchObject({ _source: 'excel', _excelRowNumber: 3, idd: 47,
      codigo_muestra: null, elevacion: -9.125023, elasticas_poisson: 0.60459, longitud_muestra: 0.12456,
      corte_cohesion_mpa: 0.15678, triaxial_cohesion_mpa: 0.29387, ucs_rotura: 'I', triaxial_rotura: 'III' });
    expect(parsed.rows[0]).not.toHaveProperty('traccion_vacia_28');
    expect(importBorehole(parsed.rows[1])).toBe('Sin sondaje');
    expect(parsed.rows[1].elasticas_poisson).toBeNull();
  });

  it('identifica referencias de celda y bloquea datos que no se pueden representar', () => {
    const sheet = utils.aoa_to_sheet([
      ['IDD', 'Sondaje', 'Año', 'Desde (m)', 'Hasta (m)', 'longitud_muestra'],
      [1.2, 'DH', '2025.2', '0,2,0', null, null],
    ]);
    // SheetJS represents a formula without a result as a stub.
    sheet.E2 = { t: 'n', f: '20*2' };
    sheet.F2 = { t: 'e', v: 7 };
    const source = assayImportSheet(sheet);
    const result = assayImportRows(source, source.mappings);
    expect(result.issueCount).toBe(5);
    expect(result.issues.map(item => item.split(' · ')[0])).toEqual(['A2', 'C2', 'D2', 'E2', 'F2']);
  });

  it('usa el bloque para encabezados repetidos y deja sin asignar las unidades desconocidas', () => {
    const sheet = utils.aoa_to_sheet([
      ['Sondaje', 'Diámetro del testigo (cm)', 'Rotura', 'mi', 'Rotura', 'Cohesión (psi)'],
      ['DH', 6.123, 'I', 10.012, 'II', 17.6],
    ]);
    const source = assayImportSheet(sheet);
    expect(source.mappings).toMatchObject({ ucs_rotura: 2, triaxial_rotura: 4 });
    expect(source.mappings).not.toHaveProperty('corte_cohesion_mpa');
    expect(source.mappings).not.toHaveProperty('triaxial_cohesion_mpa');
  });
});
