import { describe, expect, it } from 'vitest';
import {
  buildTxSummary,
  computeTxSecantConstants,
  emptyTxSpecimenRow,
  evaluateTxDirectSummary,
  EXAMPLE_TX_REPORT_READINGS,
  EXAMPLE_TX_REPORT_SPECIMENS,
  EXAMPLE_TX_SUMMARY_REPORT,
  EXAMPLE_TX_SYNTHETIC_READINGS,
  EXAMPLE_TX_SYNTHETIC_SPECIMENS,
  fitTxMohrCoulomb,
  guessColumnMapping,
  processTxReadings,
  processTxSpecimens,
  runTxDiagnostics,
  TX_FAILURE_OPTIONS,
} from '../triaxial/triaxialMath';

describe('Propuesta de Registro · Triaxial CONTROLS', () => {
  it('usa L como base de deformación y respeta la base explícita de una plantilla anterior', () => {
    const specimen = { ...emptyTxSpecimenRow(), longitud_mm: '125' };
    const { specimens, error } = processTxSpecimens([
      specimen,
      { ...specimen, probeta: 'TX-02', base_medicion_mm: '100' },
    ]);
    expect(error).toBeNull();

    const reading = { tiempo_s: '0', sigma3_MPa: '2', sigma1_MPa: '5', despl_axial_mm: '1', deform_lateral_pct: '' };
    const result = processTxReadings(specimens, [
      { ...reading, probeta: 'TX-01' },
      { ...reading, probeta: 'TX-02' },
    ], 'sigma1');
    expect(result.error).toBeNull();
    expect(result.readings.map(row => row.deform_axial_pct)).toEqual([0.8, 1]);
  });

  it('procesa las 32 lecturas del informe de referencia, conserva σ1 < σ3 con q nulo y ajusta envolvente', () => {
    const specRes = processTxSpecimens(EXAMPLE_TX_REPORT_SPECIMENS);
    expect(specRes.error).toBeNull();
    expect(specRes.specimens).toHaveLength(3);
    // Usa area_reportada_cm2 (29.26 cm² -> 2926 mm²) cuando está informada
    expect(specRes.specimens[0].area_mm2).toBeCloseTo(2926, 4);

    const readRes = processTxReadings(specRes.specimens, EXAMPLE_TX_REPORT_READINGS, 'sigma1');
    expect(readRes.error).toBeNull();
    expect(readRes.readings).toHaveLength(32);

    // Conserva lecturas con σ1 < σ3 dejando q_MPa = null
    const tx01t0 = readRes.readings.find(r => r.probeta === 'TX-01' && r.tiempo_s === 0);
    expect(tx01t0?.sigma1_MPa).toBeCloseTo(0.87, 2);
    expect(tx01t0?.q_MPa).toBeNull();

    const summary = buildTxSummary(readRes.readings, {});
    expect(summary).toHaveLength(3);
    expect(summary[0].sigma1_MPa).toBeCloseTo(97.13, 2);
    expect(summary[0].deform_axial_pct).toBeGreaterThan(0.3);
    expect(summary[1].sigma1_MPa).toBeCloseTo(110.35, 2);
    expect(summary[2].probeta).toBe('TX-03');
    expect(summary[2].maximo_final).toBe(true);
    expect(summary[2].lecturas).toBe(2);

    // Verifica que todas las lecturas de prueba alimenten q vs εa, σ1 vs δa y q vs εlat
    expect(readRes.readings.every(r => r.despl_axial_mm !== null && r.deform_axial_pct !== null && r.deform_lateral_pct !== null)).toBe(true);
    const tx01Rows = readRes.readings.filter(r => r.probeta === 'TX-01');
    const secReport = computeTxSecantConstants(tx01Rows[1], tx01Rows[12]);
    expect(secReport.error).toBeNull();
    expect(secReport.constants!.eSecanteGPa).toBeGreaterThan(20);
    expect(secReport.constants!.nuSecante).toBeGreaterThan(0.2);

    const mc = fitTxMohrCoulomb(summary);
    expect(mc.error).toBeNull();
    expect(mc.fit).not.toBeNull();
    expect(mc.fit!.k).toBeCloseTo(6.5382, 3);
    expect(mc.fit!.c).toBeGreaterThan(15);
    expect(mc.fit!.phi).toBeGreaterThan(45);
    expect(mc.fit!.r2).toBeGreaterThan(0.98);

    const sumEval = evaluateTxDirectSummary(EXAMPLE_TX_SUMMARY_REPORT);
    expect(sumEval.error).toBeNull();
    expect(sumEval.rows).toHaveLength(3);
  });

  it('convierte carga diferencial kN en ejemplo sintético, reproduce Parametros_TX.csv y calcula E y ν secantes', () => {
    const specRes = processTxSpecimens(EXAMPLE_TX_SYNTHETIC_SPECIMENS);
    expect(specRes.error).toBeNull();
    expect(specRes.specimens).toHaveLength(4);

    const readRes = processTxReadings(specRes.specimens, EXAMPLE_TX_SYNTHETIC_READINGS, 'carga');
    expect(readRes.error).toBeNull();
    expect(readRes.readings).toHaveLength(40);

    const tx01 = readRes.readings.filter(r => r.probeta === 'TX-01');
    // Pico de TX-01 ocurre en el paso f=1 -> q = 65 MPa, σ3 = 2 MPa -> σ1 = 67 MPa
    const maxS1 = Math.max(...tx01.map(r => r.sigma1_MPa));
    expect(maxS1).toBeCloseTo(67.0, 1);

    const summary = buildTxSummary(readRes.readings, {});
    const mc = fitTxMohrCoulomb(summary);
    expect(mc.error).toBeNull();
    expect(mc.fit).not.toBeNull();
    expect(mc.fit!.k).toBeCloseTo(5.020408, 3);
    expect(mc.fit!.b).toBeCloseTo(57.0867, 2);
    expect(mc.fit!.c).toBeCloseTo(12.739, 2);
    expect(mc.fit!.phi).toBeCloseTo(41.8972, 2);
    expect(mc.fit!.r2).toBeCloseTo(0.9989, 3);

    const elastic = computeTxSecantConstants(tx01[1], tx01[5]);
    expect(elastic.error).toBeNull();
    expect(elastic.constants).not.toBeNull();
    expect(elastic.constants!.eSecanteGPa).toBeGreaterThan(10);
    expect(elastic.constants!.nuSecante).toBeCloseTo(0.24, 2);
  });

  it('evalúa el modo resumen directo de esfuerzos y permite excluir probetas', () => {
    const res = evaluateTxDirectSummary([
      { probeta: 'TX-01', sigma3_MPa: '1.5', sigma1_MPa: '97.13', incluir: true },
      { probeta: 'TX-02', sigma3_MPa: '3.02', sigma1_MPa: '110.35', incluir: true },
      { probeta: 'TX-03', sigma3_MPa: '6.37', sigma1_MPa: '129.61', incluir: true },
      { probeta: 'TX-04', sigma3_MPa: '10.0', sigma1_MPa: '140.0', incluir: false },
    ]);
    expect(res.error).toBeNull();
    const mc = fitTxMohrCoulomb(res.rows);
    expect(mc.fit?.n).toBe(3);

    const invalid = evaluateTxDirectSummary([
      { probeta: 'TX-01', sigma3_MPa: '10', sigma1_MPa: '5', incluir: true },
    ]);
    expect(invalid.error).toBeTruthy();
  });

  it('genera advertencias QA/QC para informe recortado, confinamiento variable, L/D y no monotonía', () => {
    const specRes = processTxSpecimens([
      ...EXAMPLE_TX_REPORT_SPECIMENS,
      {
        probeta: 'TX-CORTA',
        diametro_mm: '61',
        longitud_mm: '100',
        base_medicion_mm: '100',
        tipo_rotura: TX_FAILURE_OPTIONS[0],
        observaciones: '',
        area_reportada_cm2: '',
        confinamiento_nominal_MPa: '2',
        razon_MPa_s: '',
      },
    ]);
    const readRes = processTxReadings(specRes.specimens, EXAMPLE_TX_REPORT_READINGS, 'sigma1');
    const summary = buildTxSummary(readRes.readings, {});
    const warnings = runTxDiagnostics(specRes.specimens, readRes.readings, summary, 120, 0.1);

    expect(warnings.some(w => w.includes('TX-03: máximo al final'))).toBe(true);
    expect(warnings.some(w => w.includes('TX-03: pocas lecturas'))).toBe(true);
    expect(warnings.some(w => w.includes('TX-03: confinamiento variable'))).toBe(true);
    expect(warnings.some(w => w.includes('supera umbral'))).toBe(true);
    expect(warnings.some(w => w.includes('TX-CORTA: revisar esbeltez L/D'))).toBe(true);
  });

  it('mapea encabezados de columnas triaxiales desde CSV/XLSX', () => {
    const mapping = guessColumnMapping(
      ['probeta', 'tiempo_s', 'sigma3_MPa', 'carga_diferencial_kN', 'despl_axial_mm', 'deform_lateral_pct'],
      ['Muestra', 'Tiempo (s)', 'Sigma 3 (MPa)', 'Carga diferencial kN', 'Desplazamiento axial', 'Deformación lateral %'],
    );
    expect(mapping.probeta).toBe('Muestra');
    expect(mapping.tiempo_s).toBe('Tiempo (s)');
    expect(mapping.sigma3_MPa).toBe('Sigma 3 (MPa)');
    expect(mapping.carga_diferencial_kN).toBe('Carga diferencial kN');
    expect(mapping.despl_axial_mm).toBe('Desplazamiento axial');
    expect(mapping.deform_lateral_pct).toBe('Deformación lateral %');
  });
});
