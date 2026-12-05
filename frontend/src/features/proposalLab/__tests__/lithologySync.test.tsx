import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ProposalLaboratory from '../ProposalLaboratory';
import { resolveProposalLithologies, type ProposalLithologyState } from '../proposalUtils';

describe('Autocompletado de Litología 1 / 2 / 3 desde LGG', () => {
  it('mantiene los 3 campos vacíos por defecto y rellena códigos con guion bajo sin fragmentarlos', () => {
    const initial: ProposalLithologyState = {
      borehole: '',
      syncedToken: '',
      values: ['', '', ''],
      manualDirty: false,
    };

    const beforeInterval = resolveProposalLithologies(initial, 'DDH-01', undefined);
    expect(beforeInterval.nextState.values).toEqual(['', '', '']);

    const loaded = resolveProposalLithologies(beforeInterval.nextState, 'DDH-01', {
      intervalKey: '10::5::6',
      lito1: 'MZM',
      lito2: 'EPG',
      lito3: 'MZM_M',
    });
    expect(loaded.shouldSync).toBe(true);
    expect(loaded.nextState.values).toEqual(['MZM', 'EPG', 'MZM_M']);
  });

  it('limpia autocompletado al pasar a un tramo sin LGG y respeta edición manual', () => {
    const filled: ProposalLithologyState = {
      borehole: 'DDH-01',
      syncedToken: '10::5::6::MZM|EPG|MZM_M',
      values: ['MZM', 'EPG', 'MZM_M'],
      manualDirty: false,
    };

    const emptyTramo = resolveProposalLithologies(filled, 'DDH-01', {
      intervalKey: '10::50::51',
      lito1: null,
      lito2: null,
      lito3: null,
    });
    expect(emptyTramo.shouldSync).toBe(true);
    expect(emptyTramo.nextState.values).toEqual(['', '', '']);

    // Al cambiar de sondaje se limpian valores previos
    const changedHole = resolveProposalLithologies(filled, 'DDH-02', undefined);
    expect(changedHole.shouldSync).toBe(true);
    expect(changedHole.nextState.values).toEqual(['', '', '']);

    // Edición manual se conserva si cambia solo la respuesta vacía del mismo sondaje
    const manual: ProposalLithologyState = {
      borehole: 'DDH-02',
      syncedToken: '20::1::2::||',
      values: ['AND', '', ''],
      manualDirty: true,
    };
    const stillManual = resolveProposalLithologies(manual, 'DDH-02', {
      intervalKey: '20::1::3',
      lito1: null,
      lito2: null,
      lito3: null,
    });
    expect(stillManual.nextState.values).toEqual(['AND', '', '']);
  });

  it('renderiza en Propuesta de Registro los 3 inputs con MZM, EPG y MZM_M desde el primer render', () => {
    const html = renderToStaticMarkup(
      <ProposalLaboratory
        sampleAssay="TX"
        borehole="DDH-01"
        sampleNumber="M01"
        from="10"
        to="11"
        lithologyRef={{
          intervalKey: '10::10::11',
          lito1: 'MZM',
          lito2: 'EPG',
          lito3: 'MZM_M',
          fuente: 'geotecnico_general',
          ambiguous: true,
          candidates: [
            { desde: 10, hasta: 10.7, traslape_m: 0.7, lito1: 'MZM', lito2: 'EPG', lito3: 'MZM_M', codigo: 'MZM / EPG / MZM_M' },
            { desde: 10.7, hasta: 11, traslape_m: 0.3, lito1: 'MZM_M', lito2: null, lito3: null, codigo: 'MZM_M' },
          ],
        }}
      />,
    );

    expect(html).toContain('aria-label="Litología 1"');
    expect(html).toContain('value="MZM"');
    expect(html).toContain('aria-label="Litología 2"');
    expect(html).toContain('value="EPG"');
    expect(html).toContain('aria-label="Litología 3"');
    expect(html).toContain('value="MZM_M"');
    expect(html).toContain('MZM/EPG/MZM_M (0.70 m)');
  });
});
