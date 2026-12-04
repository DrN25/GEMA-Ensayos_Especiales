import { describe, expect, it } from 'vitest';
import { layoutBoreholeProfile, plotTop, type AssayInterval } from '../profileLayout';

const interval = (codigo: string, desde: number, hasta: number): AssayInterval => ({
  codigo, desde, hasta, tipo_clave: 'CD', litologias: [],
});

describe('perfil de profundidad', () => {
  it('respeta la escala y separa los intervalos que coinciden en profundidad', () => {
    const intervals = [interval('A', 47.51, 47.77), interval('B', 47.52, 47.78), interval('C', 47.8, 48)];
    const layout = layoutBoreholeProfile(intervals, 50);
    const plotHeight = layout.plotBottom - plotTop;
    expect(layout.ticks[0]).toEqual({ depth: 0, y: plotTop });
    expect(layout.ticks.at(-1)).toEqual({ depth: 50, y: layout.plotBottom });
    expect(layout.lanes).toBe(2);
    expect(layout.marks.map(mark => mark.lane)).toEqual([0, 1, 0]);
    expect(layout.marks[0].startY).toBeCloseTo(plotTop + (47.51 / 50) * plotHeight);
    expect(layout.marks[0].endY - layout.marks[0].startY).toBeCloseTo((0.26 / 50) * plotHeight);
    expect(layout.marks[1].labelY! - layout.marks[0].labelY!).toBeGreaterThanOrEqual(17);
    expect(layout.marks[2].labelY! - layout.marks[1].labelY!).toBeGreaterThanOrEqual(17);
    expect(layout.marks[2].labelY).toBeLessThan(layout.plotBottom);
  });

  it('mantiene la posición y el fondo del sondaje al filtrar los tipos visibles', () => {
    const first = interval('A', 10, 10.3);
    const otherIntervals = Array.from({ length: 25 }, (_, index) => interval('B' + index, index + 11, index + 11.5));
    const full = layoutBoreholeProfile([first, ...otherIntervals], 40);
    const filtered = layoutBoreholeProfile([first], 40);
    expect(filtered.plotBottom).toBe(full.plotBottom);
    expect(filtered.ticks).toEqual(full.ticks);
    expect(filtered.marks[0].startY).toBe(full.marks[0].startY);
  });

  it('conserva todas las bandas en un perfil compacto aunque no quepan todos los códigos', () => {
    const intervals = Array.from({ length: 81 }, (_, index) => interval('A' + index, index, index + 0.5));
    const dense = layoutBoreholeProfile(intervals, 82);
    const sparse = layoutBoreholeProfile(intervals.slice(0, 2), 82);
    expect(dense.plotBottom).toBe(sparse.plotBottom);
    expect(dense.marks).toHaveLength(intervals.length);
    const labels = dense.marks.flatMap(mark => mark.labelY === null ? [] : [mark.labelY]);
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.length).toBeLessThan(intervals.length);
    expect(labels.every((label, index) => index === 0 || label - labels[index - 1] >= 17)).toBe(true);
  });

  it('acerca la escala y recorta solo la parte dibujada de las bandas que cruzan el tramo', () => {
    const intervals = [
      interval('Fuera arriba', 38, 40),
      interval('Cruza inicio', 39, 43),
      interval('Dentro', 48, 49),
      interval('Cruza fin', 57, 61),
      interval('Fuera abajo', 60, 62),
    ];
    const zoomed = layoutBoreholeProfile(intervals, 120, { desde: 40, hasta: 60 });
    expect(zoomed.ticks[0]).toEqual({ depth: 40, y: plotTop });
    expect(zoomed.ticks.at(-1)).toEqual({ depth: 60, y: zoomed.plotBottom });
    expect(zoomed.marks.map(mark => mark.interval.codigo)).toEqual(['Cruza inicio', 'Dentro', 'Cruza fin']);
    expect(zoomed.marks[0].startY).toBe(plotTop);
    expect(zoomed.marks[0].interval.desde).toBe(39);
    expect(zoomed.marks[2].endY).toBe(zoomed.plotBottom);
    expect(zoomed.marks[2].interval.hasta).toBe(61);

    const full = layoutBoreholeProfile(intervals, 120);
    expect(full.ticks[0].depth).toBe(0);
    expect(full.ticks.at(-1)?.depth).toBe(120);
    expect(full.marks).toHaveLength(intervals.length);
  });
});
