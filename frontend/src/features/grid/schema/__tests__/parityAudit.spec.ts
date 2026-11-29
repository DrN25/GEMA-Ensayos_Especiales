// frontend/src/features/grid/schema/__tests__/parityAudit.spec.ts
import { describe, it, expect } from 'vitest';
import realDataRaw from './realData.json';

import { COLUMNS_SCHEMA } from '../columns';
import { validateDataset } from '../validationEngine';
import { validateDesdeVsHasta } from '../tableValidators';

// Carga del dataset real (9.818 registros geomecánicos)
const realData = realDataRaw as Record<string, any>[];

describe('Regresión del esquema de validación con datos de referencia', () => {
  it('debe cargar los 9.818 registros geomecánicos reales', () => {
    expect(realData.length).toBe(9818);
  });

  describe('Validación del esquema y política de vacíos', () => {
    // Ejecutamos validación de dataset con el nuevo esquema
    const schemaAlerts = validateDataset(realData, COLUMNS_SCHEMA);

    // Agregamos reglas de profundidades a nivel de tabla
    const tableDepthAlerts: any[] = [];
    for (let i = 0; i < realData.length; i++) {
      const row = realData[i];
      if (row.sondaje) {
        const da = validateDesdeVsHasta(row);
        for (let j = 0; j < da.length; j++) {
          tableDepthAlerts.push(da[j]);
        }
      }
    }

    const afterAlerts = [...schemaAlerts, ...tableDepthAlerts];
    const afterCriticos = afterAlerts.filter(a => a.type === 'CRÍTICO');
    const afterAvisos = afterAlerts.filter(a => a.type === 'AVISO');

    it('el nuevo esquema genera exactamente 54 alertas honestas (1 CRÍTICO + 53 AVISO)', () => {
      expect(afterAlerts.length).toBe(54);
      expect(afterCriticos.length).toBe(1);
      expect(afterAvisos.length).toBe(53);
    });

    it('conserva como CRÍTICO el texto basura en IDD 6994 ("170..99")', () => {
      expect(afterCriticos.length).toBe(1);
      expect(afterCriticos[0].idd).toBe(6994);
      expect(afterCriticos[0].field).toBe('triaxial_esfuerzo_maximo');
      expect(afterCriticos[0].type).toBe('CRÍTICO');
      expect(afterCriticos[0].message).toContain('debe contener un valor numérico válido');
    });

    it('conserva el 100% de los 53 avisos geomecánicos reales con paridad exacta', () => {
      const diamAlerts = afterAvisos.filter(a => a.field === 'ucs_diametro');
      const poissonAlerts = afterAvisos.filter(a => a.field === 'elasticas_poisson');
      const youngAlerts = afterAvisos.filter(a => a.field === 'elasticas_modulo_young');

      expect(diamAlerts.length).toBe(44);
      expect(poissonAlerts.length).toBe(8);
      expect(youngAlerts.length).toBe(1);
    });

  });
});
