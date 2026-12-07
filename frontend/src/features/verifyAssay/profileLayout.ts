export interface AssayIdentity {
  codigo: string;
  tipo_clave: string | null;
}

export interface DepthRange {
  desde: number;
  hasta: number;
}

export interface AssayInterval extends AssayIdentity, DepthRange {
  litologias: string[];
  colores_litologias?: Record<string, string>;
}

export function overlapsDepthRange(interval: DepthRange, range: DepthRange) {
  return interval.desde < range.hasta && interval.hasta > range.desde;
}

export function isSameAssay(selection: AssayIdentity | null, assay: AssayIdentity) {
  return selection !== null && selection.codigo === assay.codigo && selection.tipo_clave === assay.tipo_clave;
}

const labelSpacing = 17;
export const plotTop = 18;

export function layoutBoreholeProfile(intervals: AssayInterval[], maxDepth: number, range?: DepthRange) {
  const { desde, hasta } = range ?? { desde: 0, hasta: maxDepth };
  const span = hasta - desde;
  const plotHeight = 444;
  const plotBottom = plotTop + plotHeight;
  const depthY = (depth: number) => plotTop + ((depth - desde) / span) * plotHeight;

  const laneEnds: number[] = [];
  const visible = range ? intervals.filter(interval => overlapsDepthRange(interval, range)) : [...intervals];
  const marks = visible.sort((a, b) => a.desde - b.desde || a.hasta - b.hasta).map(interval => {
    const available = laneEnds.findIndex(end => end <= interval.desde);
    const lane = available < 0 ? laneEnds.length : available;
    laneEnds[lane] = interval.hasta;
    const startY = depthY(Math.max(desde, interval.desde));
    const endY = depthY(Math.min(hasta, interval.hasta));
    return { interval, lane, startY, endY, middleY: (startY + endY) / 2, labelY: null as number | null };
  }).sort((a, b) => a.middleY - b.middleY);

  const labelLimit = 1 + Math.floor((plotHeight - 16) / labelSpacing);
  const labels = marks.length <= labelLimit ? marks : Array.from(
    { length: labelLimit },
    (_, index) => marks[Math.round(index * (marks.length - 1) / (labelLimit - 1))],
  );
  let previousY = plotTop + 8 - labelSpacing;
  for (const [index, mark] of labels.entries()) {
    const lastAvailableY = plotBottom - 8 - (labels.length - index - 1) * labelSpacing;
    mark.labelY = Math.min(Math.max(mark.middleY, previousY + labelSpacing), lastAvailableY);
    previousY = mark.labelY;
  }

  const desiredStep = span / Math.max(5, plotHeight / 72);
  const magnitude = 10 ** Math.floor(Math.log10(desiredStep));
  const multiple = [1, 2, 2.5, 5, 10].find(value => value * magnitude >= desiredStep) ?? 10;
  const step = multiple * magnitude;
  const ticks = [{ depth: desde, y: plotTop }];
  if (Number.isFinite(step) && step > 0) {
    const first = Math.floor(desde / step) + 1;
    for (let index = first; index * step < hasta; index++) {
      const depth = index * step;
      const y = depthY(depth);
      if (plotBottom - y < 22) break;
      if (y - plotTop >= 22) ticks.push({ depth, y });
    }
  }
  ticks.push({ depth: hasta, y: plotBottom });

  return { plotBottom, marks, ticks, lanes: Math.max(1, laneEnds.length) };
}
