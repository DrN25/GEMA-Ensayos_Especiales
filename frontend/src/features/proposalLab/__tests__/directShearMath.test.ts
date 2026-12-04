import { describe, expect, it } from 'vitest';
import {
  buildStageSummaries,
  evaluateSummaryStages,
  EXAMPLE_READINGS_4_STAGES,
  EXAMPLE_SUMMARY_REPORT,
  fitMohrCoulomb,
  guessColumnMapping,
  LOAD_COLUMNS_FIXED_AREA,
  processReadings,
  runReadingsDiagnostics,
  STRESS_COLUMNS,
  SYNTHETIC_DEMO_READINGS,
} from '../corteDirecto/directShearMath';
import {
  CD_ALTERATION_OPTIONS,
  CD_CEMENTATION_OPTIONS,
  CD_HUMIDITY_OPTIONS,
  CD_JRC_OPTIONS,
  CD_METHOD_OPTIONS,
  CD_NORMAL_CONTROL_OPTIONS,
  FILL_CATALOG_OPTIONS,
  ROUGHNESS_CATALOG_OPTIONS,
  STRUCTURE_CATALOG_OPTIONS,
} from '../catalogs';
import { sanitizeDecimal6_2, sanitizeLithologyCode } from '../proposalUtils';
import { proposalFormat, proposalLabs } from '../formats';

describe('Propuesta de Registro · Corte Directo CONTROLS', () => {
  it('mantiene CONTROLS como único laboratorio y elimina informe/humedad de cabeceras', () => {
    expect(proposalLabs).toEqual(['CONTROLS']);
    for (const assay of ['TX', 'UCS', 'CD', 'TI', 'CE', 'PF'] as const) {
      const fmt = proposalFormat('CONTROLS', assay);
      const keys = fmt.cabecera.map(c => c.key);
      expect(keys).not.toContain('informe');
      expect(keys).not.toContain('humedad');
      expect(keys).not.toContain('tipo_disc');
    }
  });

  it('limita inputs con stepper a máximo 6 enteros y 2 decimales', () => {
    expect(sanitizeDecimal6_2('123456,789')).toBe('123456.78');
    expect(sanitizeDecimal6_2('1234567.89')).toBe('123456.89');
    expect(sanitizeDecimal6_2('.5')).toBe('0.5');
    expect(sanitizeDecimal6_2('abc63.50xyz')).toBe('63.50');
  });

  it('normaliza códigos de litología en uppercase con límite de 10 caracteres', () => {
    expect(sanitizeLithologyCode('mzb_larga_etiqueta')).toBe('MZB_LARGA_');
    expect(sanitizeLithologyCode('lmt')).toBe('LMT');
    expect(sanitizeLithologyCode('')).toBe('');
  });

  it('procesa las 60 lecturas del ejemplo de 4 etapas y reproduce el ajuste Mohr-Coulomb pico', () => {
    const res = processReadings(EXAMPLE_READINGS_4_STAGES, 'esfuerzos', 'fija', 0);
    expect(res.error).toBeNull();
    expect(res.readings).toHaveLength(60);

    const summaries = buildStageSummaries(res.readings, {}, {});
    expect(summaries).toHaveLength(4);
    expect(summaries[0].tau_pico_MPa).toBeCloseTo(0.53, 4);
    expect(summaries[3].maximo_al_final).toBe(true);

    const fit = fitMohrCoulomb(summaries.map(s => ({ x: s.sigma_pico_MPa, y: s.tau_pico_MPa })));
    expect(fit).not.toBeNull();
    expect(fit!.c).toBeCloseTo(0.347, 2);
    expect(fit!.phi).toBeCloseTo(29.11, 1);
    expect(fit!.r2).toBeGreaterThan(0.99);
  });

  it('procesa demostración sintética en cargas (kN) convirtiendo por área a MPa', () => {
    const res = processReadings(SYNTHETIC_DEMO_READINGS, 'cargas', 'por_lectura', null);
    expect(res.error).toBeNull();
    expect(res.readings).toHaveLength(50);

    // Etapa 1: 0.25 * 3 kN sobre 3000 mm² => 0.25 MPa
    expect(res.readings[0].sigma_MPa).toBeCloseTo(0.25, 4);

    // Exige >= 3 lecturas posteriores al pico para habilitar residual
    const residualWin = {
      1: { enabled: true, fromTime: 50, toTime: 90 }, // t_pico = 40 s -> 5 pts
      2: { enabled: true, fromTime: 40, toTime: 90 }, // fromTime == t_pico -> inválido
    };
    const summaries = buildStageSummaries(res.readings, residualWin, {});
    expect(summaries[0].residual_valid).toBe(true);
    expect(summaries[0].incluir_residual).toBe(true);
    expect(summaries[0].residual_count).toBe(5);
    expect(summaries[1].residual_valid).toBe(false);
    expect(summaries[1].incluir_residual).toBe(false);
  });

  it('detecta alertas automáticas de lecturas (umbral, salto >50%, desplazamiento decreciente, sensor plano)', () => {
    const sample = [
      { etapa: 1, tiempo_s: 0, sigma_MPa: 0.5, tau_MPa: 0.1, despl_normal_mm: 0.2, despl_cortante_mm: 0 },
      { etapa: 1, tiempo_s: 10, sigma_MPa: 0.5, tau_MPa: 0.5, despl_normal_mm: 0.2, despl_cortante_mm: 1 },
      { etapa: 1, tiempo_s: 20, sigma_MPa: 0.5, tau_MPa: 0.2, despl_normal_mm: 0.2, despl_cortante_mm: 0.8 },
      { etapa: 1, tiempo_s: 30, sigma_MPa: 0.5, tau_MPa: 0.21, despl_normal_mm: 0.2, despl_cortante_mm: 2 },
    ];
    const alerts = runReadingsDiagnostics(sample, 0.45);
    const messages = alerts.map(a => a.observacion);
    expect(messages).toContain('Pocas lecturas; revisar resolución del pico');
    expect(messages).toContain('Esfuerzo supera umbral de revisión configurado');
    expect(messages).toContain('Salto aislado >50% respecto a vecinos; revisar lectura');
    expect(messages).toContain('Cuatro lecturas verticales idénticas: revisar sensor o resolución');
    expect(messages).toContain('Desplazamiento horizontal decreciente: revisar secuencia');
  });

  it('evalúa modo resumen directo de esfuerzos MPa con comparación y tolerancias', () => {
    const evalRes = evaluateSummaryStages(
      EXAMPLE_SUMMARY_REPORT,
      'No identificada',
      '0.3',
      '29.4',
      '0.05',
      '1.0',
      true,
    );
    expect(evalRes.fit).not.toBeNull();
    expect(evalRes.fit!.c).toBeGreaterThan(0.3);
    expect(evalRes.comparison).toHaveLength(2);
    expect(evalRes.alerts.some(a => a.observacion.includes('Área variable'))).toBe(true);
    expect(evalRes.alerts.some(a => a.observacion.includes('Condición') || a.observacion.includes('condición'))).toBe(true);
  });

  it('mapea automáticamente alias de cabeceras al importar y valida catálogos Logueo / Corte Directo', () => {
    expect(
      guessColumnMapping(STRESS_COLUMNS, ['Etapa', 'Tiempo', 'Esfuerzo_Normal', 'Tau', 'Desplazamiento Vertical', 'Despl_Horizontal']),
    ).toEqual({
      etapa: 'Etapa',
      tiempo_s: 'Tiempo',
      sigma_MPa: 'Esfuerzo_Normal',
      tau_MPa: 'Tau',
      despl_normal_mm: 'Desplazamiento Vertical',
      despl_cortante_mm: 'Despl_Horizontal',
    });

    expect(
      guessColumnMapping(LOAD_COLUMNS_FIXED_AREA, ['etapa', 'tiempo_s', 'Fn', 'Ft', 'dn', 'dh']),
    ).toEqual({
      etapa: 'etapa',
      tiempo_s: 'tiempo_s',
      fuerza_normal_kN: 'Fn',
      fuerza_cortante_kN: 'Ft',
      despl_normal_mm: 'dn',
      despl_cortante_mm: 'dh',
    });

    expect(STRUCTURE_CATALOG_OPTIONS.some(o => o.value === 'JN')).toBe(true);
    expect(ROUGHNESS_CATALOG_OPTIONS.some(o => o.value === '1')).toBe(true);
    expect(FILL_CATALOG_OPTIONS.some(o => o.value === 'cwf')).toBe(true);
    expect(CD_JRC_OPTIONS).toContain('10–12');
    expect(CD_METHOD_OPTIONS).toContain('Multietapa, misma discontinuidad');
    expect(CD_HUMIDITY_OPTIONS).toContain('Natural');
    expect(CD_NORMAL_CONTROL_OPTIONS).toContain('Carga normal constante (CNL)');
    expect(CD_CEMENTATION_OPTIONS).toContain('No determinada');
    expect(CD_ALTERATION_OPTIONS).toContain('Fresca');
  });
});
