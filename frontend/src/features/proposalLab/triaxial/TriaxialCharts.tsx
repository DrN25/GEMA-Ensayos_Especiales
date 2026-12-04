import { useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Download, Expand, Grid2x2, Maximize2, RotateCcw } from 'lucide-react';
import ChartFullscreenModal from '../charts/ChartFullscreenModal';
import {
  downloadSvgElement,
  fmt2,
  fmt3,
  formatTick,
  niceAxisBounds,
  seriesColor,
} from '../charts/chartUtils';
import {
  groupReadingsBySpecimen,
  type ProcessedTxReading,
  type TxMohrCoulombFit,
  type TxSummaryRow,
} from './triaxialMath';

/* -------------------------------------------------------------------------- */
/*  1. Círculos de Mohr y envolvente Mohr-Coulomb                              */
/* -------------------------------------------------------------------------- */

function MohrCirclesPlotBody({
  summaryRows,
  fit,
  equalScale,
  titleId,
  svgClassName,
  svgRef,
}: {
  summaryRows: TxSummaryRow[];
  fit: TxMohrCoulombFit | null;
  equalScale: boolean;
  titleId: string;
  svgClassName: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
}) {
  const [hovered, setHovered] = useState<{ row: TxSummaryRow; color: string; cx: number; rad: number } | null>(null);

  const width = 680;
  const height = 400;
  const margin = { top: 24, right: 26, bottom: 48, left: 64 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const circles = useMemo(
    () =>
      summaryRows.map((row, idx) => {
        const cx = (row.sigma1_MPa + row.sigma3_MPa) / 2;
        const rad = Math.max(0, (row.sigma1_MPa - row.sigma3_MPa) / 2);
        return {
          row,
          color: row.incluir ? seriesColor(idx + 1) : '#64748b',
          cx,
          rad,
        };
      }),
    [summaryRows],
  );

  const { xBounds, yBounds } = useMemo(() => {
    const xs = circles.flatMap(c => [c.row.sigma3_MPa, c.row.sigma1_MPa]).filter(Number.isFinite);
    const ys = circles.map(c => c.rad).filter(Number.isFinite);
    if (fit && xs.length > 0) {
      const phiRad = (fit.phi * Math.PI) / 180;
      const maxX = Math.max(...xs);
      ys.push(fit.c, fit.c + Math.tan(phiRad) * maxX);
    }

    if (equalScale) {
      const maxX = xs.length ? Math.max(...xs) : 10;
      const maxY = ys.length ? Math.max(...ys) : 5;
      // Preserve true 1:1 geometric scaling across plotW : plotH ratio
      const xB = niceAxisBounds([0, maxX * 1.08], true, 0.04);
      const xSpan = xB.max - xB.min;
      const aspectRatio = plotH / Math.max(1, plotW);
      const yMaxFromX = xSpan * aspectRatio;
      const neededY = maxY * 1.15;
      if (neededY <= yMaxFromX) {
        return {
          xBounds: xB,
          yBounds: {
            min: 0,
            max: yMaxFromX,
            ticks: niceAxisBounds([0, yMaxFromX], true, 0).ticks.filter(t => t <= yMaxFromX + 1e-6),
          },
        };
      }
      const adjustedXMax = neededY / aspectRatio;
      const xB2 = niceAxisBounds([0, adjustedXMax], true, 0);
      const yMax2 = (xB2.max - xB2.min) * aspectRatio;
      return {
        xBounds: xB2,
        yBounds: {
          min: 0,
          max: yMax2,
          ticks: niceAxisBounds([0, yMax2], true, 0).ticks.filter(t => t <= yMax2 + 1e-6),
        },
      };
    }

    return {
      xBounds: niceAxisBounds(xs, true, 0.1),
      yBounds: niceAxisBounds(ys, true, 0.15),
    };
  }, [circles, fit, equalScale, plotW, plotH]);

  const toX = (val: number) =>
    margin.left + ((val - xBounds.min) / Math.max(1e-9, xBounds.max - xBounds.min)) * plotW;
  const toY = (val: number) =>
    margin.top + plotH - ((val - yBounds.min) / Math.max(1e-9, yBounds.max - yBounds.min)) * plotH;

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (circles.length === 0 || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const sx = ((event.clientX - rect.left) / rect.width) * width;
    const sy = ((event.clientY - rect.top) / rect.height) * height;
    let best: (typeof circles)[number] | null = null;
    let bestDist = Infinity;

    for (const c of circles) {
      const steps = 25;
      for (let i = 0; i <= steps; i += 1) {
        const theta = (Math.PI * i) / steps;
        const px = toX(c.cx + c.rad * Math.cos(theta));
        const py = toY(c.rad * Math.sin(theta));
        const d = (px - sx) ** 2 + (py - sy) ** 2;
        if (d < bestDist) {
          bestDist = d;
          best = c;
        }
      }
    }
    setHovered(bestDist <= 42 * 42 ? best : null);
  };

  const envelopeLine = useMemo(() => {
    if (!fit) return null;
    const phiRad = (fit.phi * Math.PI) / 180;
    const x1 = 0;
    const y1 = fit.c;
    const x2 = xBounds.max;
    const y2 = fit.c + Math.tan(phiRad) * x2;
    return { x1, y1, x2, y2 };
  }, [fit, xBounds.max]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="mb-2 flex min-h-7 flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2.5">
          {circles.map(c => (
            <span
              key={c.row.probeta}
              title={`${c.row.probeta} · σ3 = ${fmt2.format(c.row.sigma3_MPa)} MPa`}
              className={`inline-flex items-center gap-1.5 font-medium ${
                c.row.incluir ? 'text-slate-200' : 'text-slate-400 line-through'
              }`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} aria-hidden="true" />
              {c.row.probeta}
            </span>
          ))}
        </div>
        {fit && (
          <div className="ml-auto flex flex-wrap items-center gap-2.5 rounded-lg border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-sky-700 dark:text-sky-300">
            <span>c = {fmt2.format(fit.c)} MPa</span>
            <span>φ = {fmt2.format(fit.phi)}°</span>
            <span>R² = {fit.r2 !== null ? fmt3.format(fit.r2) : '—'}</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 items-center">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={titleId}
        className={svgClassName}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHovered(null)}
      >
        {yBounds.ticks.map(t => {
          const y = toY(t);
          return (
            <g key={`y-${t}`}>
              <line
                x1={margin.left}
                x2={width - margin.right}
                y1={y}
                y2={y}
                className="stroke-navy-800"
                strokeDasharray="3 3"
              />
              <text x={margin.left - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[11px] font-mono">
                {formatTick(t)}
              </text>
            </g>
          );
        })}

        {xBounds.ticks.map(t => {
          const x = toX(t);
          return (
            <g key={`x-${t}`}>
              <line
                x1={x}
                x2={x}
                y1={margin.top}
                y2={height - margin.bottom}
                className="stroke-navy-800"
                strokeDasharray="3 3"
              />
              <text x={x} y={height - margin.bottom + 16} textAnchor="middle" className="fill-slate-400 text-[11px] font-mono">
                {formatTick(t)}
              </text>
            </g>
          );
        })}

        <rect
          x={margin.left}
          y={margin.top}
          width={plotW}
          height={plotH}
          fill="none"
          className="stroke-navy-800"
          strokeWidth={1.2}
        />

        {circles.map(c => {
          if (c.rad <= 0) return null;
          const isHovered = hovered?.row.probeta === c.row.probeta;
          const pts: string[] = [];
          for (let i = 0; i <= 60; i += 1) {
            const theta = (Math.PI * i) / 60;
            const px = toX(c.cx + c.rad * Math.cos(theta));
            const py = toY(c.rad * Math.sin(theta));
            pts.push(`${i === 0 ? 'M' : 'L'} ${px.toFixed(2)} ${py.toFixed(2)}`);
          }
          const dArc = pts.join(' ');
          return (
            <g key={c.row.probeta} opacity={hovered && !isHovered ? 0.35 : c.row.incluir ? 1 : 0.48}>
              <path
                d={dArc}
                fill={c.color}
                fillOpacity={isHovered ? 0.14 : c.row.incluir ? 0.06 : 0.02}
                stroke={c.color}
                strokeWidth={isHovered ? 3 : 2.1}
                strokeDasharray={c.row.incluir ? undefined : '5 4'}
              />
              <text
                x={toX(c.cx)}
                y={toY(c.rad) - 6}
                textAnchor="middle"
                fill={c.color}
                stroke="rgb(var(--navy-950))"
                strokeWidth={3.5}
                paintOrder="stroke"
                className="text-[10px] font-bold"
              >
                {c.row.probeta}
              </text>
            </g>
          );
        })}

        {envelopeLine && (
          <line
            x1={toX(envelopeLine.x1)}
            y1={toY(envelopeLine.y1)}
            x2={toX(envelopeLine.x2)}
            y2={toY(envelopeLine.y2)}
            stroke="#e11d48"
            strokeWidth={2.2}
            strokeDasharray="6 4"
          />
        )}

        <text x={margin.left + plotW / 2} y={height - 10} textAnchor="middle" className="fill-slate-400 text-[11px] font-semibold">
          Esfuerzo normal σn (MPa)
        </text>
        <text
          x={16}
          y={margin.top + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 16 ${margin.top + plotH / 2})`}
          className="fill-slate-400 text-[11px] font-semibold"
        >
          Esfuerzo cortante τ (MPa)
        </text>
        </svg>
      </div>

      {/* Franja fija sin saltos de diseño al pasar el cursor */}
      <div className="mt-auto flex h-9 items-center gap-x-3 overflow-x-auto whitespace-nowrap rounded-lg border border-navy-800/80 bg-navy-900/60 px-3 font-mono text-[11px] tabular-nums">
        <span className="inline-flex items-center gap-1.5 font-sans font-bold text-slate-200">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: hovered ? hovered.color : 'rgb(var(--slate-500))' }}
            aria-hidden="true"
          />
          {hovered ? hovered.row.probeta : 'Probeta —'}
        </span>
        <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>
          σ3: {hovered ? `${fmt2.format(hovered.row.sigma3_MPa)} MPa` : '—'}
        </span>
        <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>
          σ1: {hovered ? `${fmt2.format(hovered.row.sigma1_MPa)} MPa` : '—'}
        </span>
        <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>
          q: {hovered && hovered.row.q_MPa !== null ? `${fmt2.format(hovered.row.q_MPa)} MPa` : '—'}
        </span>
        <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>
          Centro: {hovered ? `${fmt2.format(hovered.cx)} MPa` : '—'}
        </span>
        <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>
          Radio: {hovered ? `${fmt2.format(hovered.rad)} MPa` : '—'}
        </span>
      </div>
    </div>
  );
}

export function TxMohrCirclesChart({
  summaryRows,
  fit,
}: {
  summaryRows: TxSummaryRow[];
  fit: TxMohrCoulombFit | null;
}) {
  const inlineSvgRef = useRef<SVGSVGElement>(null);
  const modalSvgRef = useRef<SVGSVGElement>(null);
  const titleId = useId();
  const modalTitleId = useId();
  const [equalScale, setEqualScale] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);

  const controlsBar = (svgRef: React.RefObject<SVGSVGElement | null>, compact: boolean) => (
    <div className="ml-auto flex shrink-0 flex-wrap items-center gap-1.5">
      <button
        type="button"
        aria-pressed={equalScale}
        title="Escala 1:1 (φ real)"
        onClick={() => setEqualScale(prev => !prev)}
        className={
          'inline-flex h-8 items-center rounded-lg border border-navy-800 bg-navy-900 px-2.5 text-xs font-semibold text-slate-200 hover:bg-navy-850 ' +
          (equalScale ? 'ring-1 ring-sky-500/40 text-sky-700 dark:text-sky-300' : '')
        }
      >
        {equalScale ? 'Escala 1:1' : 'Auto'}
      </button>
      <button
        type="button"
        title="Exportar SVG"
        className="inline-flex h-8 items-center gap-1 rounded-lg border border-navy-800 bg-navy-900 px-2.5 text-xs font-semibold text-slate-300 hover:bg-navy-850 hover:text-slate-100"
        onClick={() => downloadSvgElement(svgRef.current, 'Circulos_Mohr_Triaxial.svg')}
      >
        <Download size={13} aria-hidden="true" /> SVG
      </button>
      {compact && (
        <button
          type="button"
          title="Pantalla completa"
          aria-label="Abrir Círculos de Mohr en pantalla completa"
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navy-800 bg-navy-900 text-slate-300 hover:bg-navy-850 hover:text-slate-100"
          onClick={() => setFullscreen(true)}
        >
          <Maximize2 size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );

  return (
    <article className="flex h-full flex-col rounded-xl border border-navy-800 bg-navy-950 p-4 shadow-sm">
      <div className="mb-3 flex min-h-8 flex-wrap items-start justify-between gap-2">
        <h4 id={titleId} className="min-w-0 flex-1 text-sm font-bold leading-snug text-slate-100">
          Círculos de Mohr y envolvente Mohr-Coulomb
        </h4>
        {controlsBar(inlineSvgRef, true)}
      </div>

      <MohrCirclesPlotBody
        summaryRows={summaryRows}
        fit={fit}
        equalScale={equalScale}
        titleId={titleId}
        svgClassName="h-[22rem] w-full select-none"
        svgRef={inlineSvgRef}
      />

      {fullscreen && (
        <ChartFullscreenModal title="Círculos de Mohr y envolvente Mohr-Coulomb" onClose={() => setFullscreen(false)}>
          <div className="mb-3 flex justify-end">{controlsBar(modalSvgRef, false)}</div>
          <MohrCirclesPlotBody
            summaryRows={summaryRows}
            fit={fit}
            equalScale={equalScale}
            titleId={modalTitleId}
            svgClassName="h-[64vh] min-h-[24rem] w-full select-none"
            svgRef={modalSvgRef}
          />
        </ChartFullscreenModal>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/*  2. Plano de ajuste lineal σ1 – σ3                                          */
/* -------------------------------------------------------------------------- */

function Sigma1Sigma3PlotBody({
  summaryRows,
  fit,
  titleId,
  svgClassName,
  svgRef,
}: {
  summaryRows: TxSummaryRow[];
  fit: TxMohrCoulombFit | null;
  titleId: string;
  svgClassName: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
}) {
  const [hovered, setHovered] = useState<{ row: TxSummaryRow; color: string } | null>(null);

  const width = 680;
  const height = 400;
  const margin = { top: 24, right: 26, bottom: 48, left: 64 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const points = useMemo(
    () =>
      summaryRows.map((row, idx) => ({
        row,
        color: row.incluir ? seriesColor(idx + 1) : '#64748b',
      })),
    [summaryRows],
  );

  const { xBounds, yBounds } = useMemo(() => {
    const xs = points.map(p => p.row.sigma3_MPa).filter(Number.isFinite);
    const ys = points.map(p => p.row.sigma1_MPa).filter(Number.isFinite);
    if (fit && xs.length > 0) {
      const maxX = Math.max(...xs);
      ys.push(fit.b, fit.b + fit.k * maxX);
    }
    return {
      xBounds: niceAxisBounds(xs, true, 0.12),
      yBounds: niceAxisBounds(ys, true, 0.12),
    };
  }, [points, fit]);

  const toX = (val: number) =>
    margin.left + ((val - xBounds.min) / Math.max(1e-9, xBounds.max - xBounds.min)) * plotW;
  const toY = (val: number) =>
    margin.top + plotH - ((val - yBounds.min) / Math.max(1e-9, yBounds.max - yBounds.min)) * plotH;

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (points.length === 0 || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const sx = ((event.clientX - rect.left) / rect.width) * width;
    const sy = ((event.clientY - rect.top) / rect.height) * height;
    let best: (typeof points)[number] | null = null;
    let bestDist = Infinity;
    for (const p of points) {
      const dx = toX(p.row.sigma3_MPa) - sx;
      const dy = toY(p.row.sigma1_MPa) - sy;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    setHovered(bestDist <= 40 * 40 ? best : null);
  };

  return (
    <div className="flex flex-1 flex-col">
      <div className="mb-2 flex min-h-7 flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-slate-300">
            <span className="h-2.5 w-2.5 rounded-full bg-sky-500" aria-hidden="true" />
            Probeta incluida
          </span>
          {points.some(p => !p.row.incluir) && (
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <span className="h-2.5 w-2.5 rounded-full border border-dashed border-slate-400" aria-hidden="true" />
              Excluida
            </span>
          )}
        </div>
        {fit && (
          <div className="ml-auto flex flex-wrap items-center gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
            <span>σ1 = {fmt2.format(fit.k)}·σ3 + {fmt2.format(fit.b)}</span>
            <span>R² = {fit.r2 !== null ? fmt3.format(fit.r2) : '—'}</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 items-center">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={titleId}
        className={svgClassName}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setHovered(null)}
      >
        {yBounds.ticks.map(t => {
          const y = toY(t);
          return (
            <g key={`y-${t}`}>
              <line x1={margin.left} x2={width - margin.right} y1={y} y2={y} className="stroke-navy-800" strokeDasharray="3 3" />
              <text x={margin.left - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[11px] font-mono">
                {formatTick(t)}
              </text>
            </g>
          );
        })}

        {xBounds.ticks.map(t => {
          const x = toX(t);
          return (
            <g key={`x-${t}`}>
              <line x1={x} x2={x} y1={margin.top} y2={height - margin.bottom} className="stroke-navy-800" strokeDasharray="3 3" />
              <text x={x} y={height - margin.bottom + 16} textAnchor="middle" className="fill-slate-400 text-[11px] font-mono">
                {formatTick(t)}
              </text>
            </g>
          );
        })}

        <rect x={margin.left} y={margin.top} width={plotW} height={plotH} fill="none" className="stroke-navy-800" strokeWidth={1.2} />

        {fit && (
          <line
            x1={toX(xBounds.min)}
            y1={toY(fit.b + fit.k * xBounds.min)}
            x2={toX(xBounds.max)}
            y2={toY(fit.b + fit.k * xBounds.max)}
            stroke="#10b981"
            strokeWidth={2.2}
          />
        )}

        {points.map(p => {
          const cx = toX(p.row.sigma3_MPa);
          const cy = toY(p.row.sigma1_MPa);
          const isHovered = hovered?.row.probeta === p.row.probeta;
          return (
            <g key={p.row.probeta}>
              {p.row.incluir ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHovered ? 7 : 5.2}
                  fill={p.color}
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
              ) : (
                <circle
                  cx={cx}
                  cy={cy}
                  r={isHovered ? 6.5 : 5}
                  fill="none"
                  stroke="#64748b"
                  strokeWidth={1.8}
                  strokeDasharray="3 2"
                />
              )}
              <text
                x={cx}
                y={cy - 10}
                textAnchor="middle"
                stroke="rgb(var(--navy-950))"
                strokeWidth={3.5}
                paintOrder="stroke"
                className={`text-[10px] font-bold ${p.row.incluir ? 'fill-slate-200' : 'fill-slate-400'}`}
              >
                {p.row.probeta}
              </text>
            </g>
          );
        })}

        <text x={margin.left + plotW / 2} y={height - 10} textAnchor="middle" className="fill-slate-400 text-[11px] font-semibold">
          Esfuerzo de confinamiento σ3 (MPa)
        </text>
        <text
          x={16}
          y={margin.top + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 16 ${margin.top + plotH / 2})`}
          className="fill-slate-400 text-[11px] font-semibold"
        >
          Esfuerzo principal mayor σ1 (MPa)
        </text>
        </svg>
      </div>

      {/* Franja fija sin saltos de diseño al pasar el cursor */}
      <div className="mt-auto flex h-9 items-center gap-x-3 overflow-x-auto whitespace-nowrap rounded-lg border border-navy-800/80 bg-navy-900/60 px-3 font-mono text-[11px] tabular-nums">
        <span className="inline-flex items-center gap-1.5 font-sans font-bold text-slate-200">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: hovered ? hovered.color : 'rgb(var(--slate-500))' }}
            aria-hidden="true"
          />
          {hovered ? hovered.row.probeta : 'Probeta —'}
        </span>
        <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>
          σ3: {hovered ? `${fmt2.format(hovered.row.sigma3_MPa)} MPa` : '—'}
        </span>
        <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>
          σ1: {hovered ? `${fmt2.format(hovered.row.sigma1_MPa)} MPa` : '—'}
        </span>
        <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>
          q: {hovered && hovered.row.q_MPa !== null ? `${fmt2.format(hovered.row.q_MPa)} MPa` : '—'}
        </span>
        <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>
          Estado: {hovered ? (hovered.row.incluir ? 'Incluida' : 'Excluida') : '—'}
        </span>
      </div>
    </div>
  );
}

export function TxSigma1Sigma3Chart({
  summaryRows,
  fit,
}: {
  summaryRows: TxSummaryRow[];
  fit: TxMohrCoulombFit | null;
}) {
  const inlineSvgRef = useRef<SVGSVGElement>(null);
  const modalSvgRef = useRef<SVGSVGElement>(null);
  const titleId = useId();
  const modalTitleId = useId();
  const [fullscreen, setFullscreen] = useState(false);

  return (
    <article className="flex h-full flex-col rounded-xl border border-navy-800 bg-navy-950 p-4 shadow-sm">
      <div className="mb-3 flex min-h-8 flex-wrap items-start justify-between gap-2">
        <h4 id={titleId} className="min-w-0 flex-1 text-sm font-bold leading-snug text-slate-100">
          Envolvente en el plano σ1–σ3
        </h4>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            title="Exportar SVG"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-navy-800 bg-navy-900 px-2.5 text-xs font-semibold text-slate-300 hover:bg-navy-850 hover:text-slate-100"
            onClick={() => downloadSvgElement(inlineSvgRef.current, 'Ajuste_Sigma1_Sigma3_Triaxial.svg')}
          >
            <Download size={13} aria-hidden="true" /> SVG
          </button>
          <button
            type="button"
            title="Pantalla completa"
            aria-label="Abrir Envolvente σ1–σ3 en pantalla completa"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navy-800 bg-navy-900 text-slate-300 hover:bg-navy-850 hover:text-slate-100"
            onClick={() => setFullscreen(true)}
          >
            <Maximize2 size={14} aria-hidden="true" />
          </button>
        </div>
      </div>

      <Sigma1Sigma3PlotBody
        summaryRows={summaryRows}
        fit={fit}
        titleId={titleId}
        svgClassName="h-[22rem] w-full select-none"
        svgRef={inlineSvgRef}
      />

      {fullscreen && (
        <ChartFullscreenModal title="Envolvente en el plano σ1–σ3" onClose={() => setFullscreen(false)}>
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg border border-navy-800 bg-navy-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-navy-850 hover:text-slate-100"
              onClick={() => downloadSvgElement(modalSvgRef.current, 'Ajuste_Sigma1_Sigma3_Triaxial.svg')}
            >
              <Download size={13} aria-hidden="true" /> Exportar SVG
            </button>
          </div>
          <Sigma1Sigma3PlotBody
            summaryRows={summaryRows}
            fit={fit}
            titleId={modalTitleId}
            svgClassName="h-[64vh] min-h-[24rem] w-full select-none"
            svgRef={modalSvgRef}
          />
        </ChartFullscreenModal>
      )}
    </article>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. Curvas triaxiales por probeta                                          */
/* -------------------------------------------------------------------------- */

type TxCurveKind = 'sigma1_t' | 'q_eps_a' | 'sigma3_t' | 'sigma1_da' | 'q_eps_lat';

interface TxCurveConfig {
  kind: TxCurveKind;
  title: string;
  xLabel: string;
  yLabel: string;
  getX: (r: ProcessedTxReading) => number | null;
  getY: (r: ProcessedTxReading) => number | null;
  markPeak?: boolean;
  zeroYMin?: boolean;
}

const TX_CURVE_CONFIGS: Record<TxCurveKind, TxCurveConfig> = {
  sigma1_t: {
    kind: 'sigma1_t',
    title: 'Esfuerzo principal mayor σ1 vs. tiempo',
    xLabel: 'Tiempo (s)',
    yLabel: 'Esfuerzo principal mayor σ1 (MPa)',
    getX: r => r.tiempo_s,
    getY: r => r.sigma1_MPa,
    zeroYMin: true,
  },
  q_eps_a: {
    kind: 'q_eps_a',
    title: 'Esfuerzo diferencial q vs. deformación axial',
    xLabel: 'Deformación axial (%)',
    yLabel: 'Esfuerzo diferencial q (MPa)',
    getX: r => r.deform_axial_pct,
    getY: r => r.q_MPa,
    markPeak: true,
    zeroYMin: true,
  },
  sigma3_t: {
    kind: 'sigma3_t',
    title: 'Confinamiento σ3 vs. tiempo',
    xLabel: 'Tiempo (s)',
    yLabel: 'Confinamiento σ3 (MPa)',
    getX: r => r.tiempo_s,
    getY: r => r.sigma3_MPa,
    zeroYMin: false,
  },
  sigma1_da: {
    kind: 'sigma1_da',
    title: 'Esfuerzo σ1 vs. desplazamiento axial',
    xLabel: 'Desplazamiento axial (mm)',
    yLabel: 'Esfuerzo principal mayor σ1 (MPa)',
    getX: r => r.despl_axial_mm,
    getY: r => r.sigma1_MPa,
    zeroYMin: true,
  },
  q_eps_lat: {
    kind: 'q_eps_lat',
    title: 'Esfuerzo diferencial q vs. deformación lateral',
    xLabel: 'Deformación lateral (%)',
    yLabel: 'Esfuerzo diferencial q (MPa)',
    getX: r => r.deform_lateral_pct,
    getY: r => r.q_MPa,
    zeroYMin: true,
  },
};

function TxCurvePlotBody({
  specimensOrder,
  groupedReadings,
  config,
  hiddenSpecimens,
  hoveredSpecimen,
  sigma1ThresholdMpa,
  titleId,
  heightClass,
  svgRef,
}: {
  specimensOrder: string[];
  groupedReadings: Map<string, ProcessedTxReading[]>;
  config: TxCurveConfig;
  hiddenSpecimens: Set<string>;
  hoveredSpecimen: string | null;
  sigma1ThresholdMpa?: number | null;
  titleId: string;
  heightClass: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
}) {
  const [nearest, setNearest] = useState<{ r: ProcessedTxReading; x: number; y: number; color: string } | null>(null);

  const width = 680;
  const height = 320;
  const margin = { top: 20, right: 24, bottom: 44, left: 62 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const series = useMemo(
    () =>
      specimensOrder.map((probeta, idx) => {
        const rawPts = groupedReadings.get(probeta) ?? [];
        const pts: { r: ProcessedTxReading; x: number; y: number }[] = [];
        for (const r of rawPts) {
          const x = config.getX(r);
          const y = config.getY(r);
          if (x !== null && y !== null && Number.isFinite(x) && Number.isFinite(y)) {
            pts.push({ r, x, y });
          }
        }
        return { probeta, color: seriesColor(idx + 1), pts };
      }),
    [specimensOrder, groupedReadings, config],
  );

  const visiblePts = useMemo(
    () => series.filter(s => !hiddenSpecimens.has(s.probeta)).flatMap(s => s.pts.map(p => ({ ...p, color: s.color }))),
    [series, hiddenSpecimens],
  );

  const { xBounds, yBounds } = useMemo(() => {
    const xs = visiblePts.map(p => p.x);
    const ys = visiblePts.map(p => p.y);
    if (config.kind === 'sigma1_t' && sigma1ThresholdMpa !== null && sigma1ThresholdMpa !== undefined) {
      ys.push(sigma1ThresholdMpa);
    }
    return {
      xBounds: niceAxisBounds(xs, true, 0.05),
      yBounds: niceAxisBounds(ys, Boolean(config.zeroYMin), 0.1),
    };
  }, [visiblePts, config, sigma1ThresholdMpa]);

  const toX = (val: number) =>
    margin.left + ((val - xBounds.min) / Math.max(1e-9, xBounds.max - xBounds.min)) * plotW;
  const toY = (val: number) =>
    margin.top + plotH - ((val - yBounds.min) / Math.max(1e-9, yBounds.max - yBounds.min)) * plotH;

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (visiblePts.length === 0 || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const sx = ((event.clientX - rect.left) / rect.width) * width;
    const sy = ((event.clientY - rect.top) / rect.height) * height;
    let best: (typeof visiblePts)[number] | null = null;
    let bestDist = Infinity;
    for (const p of visiblePts) {
      const dx = toX(p.x) - sx;
      const dy = toY(p.y) - sy;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    setNearest(bestDist <= 38 * 38 ? best : null);
  };

  return (
    <div className="flex flex-1 flex-col">
      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-labelledby={titleId}
        className={`w-full ${heightClass} select-none`}
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setNearest(null)}
      >
        {yBounds.ticks.map(t => {
          const y = toY(t);
          const isZero = Math.abs(t) < 1e-9;
          return (
            <g key={`y-${t}`}>
              <line
                x1={margin.left}
                x2={width - margin.right}
                y1={y}
                y2={y}
                className={isZero ? 'stroke-slate-400/50' : 'stroke-navy-800'}
                strokeDasharray={isZero ? undefined : '3 3'}
                strokeWidth={isZero ? 1.2 : 1}
              />
              <text x={margin.left - 8} y={y + 4} textAnchor="end" className="fill-slate-400 text-[11px] font-mono">
                {formatTick(t)}
              </text>
            </g>
          );
        })}

        {xBounds.ticks.map(t => {
          const x = toX(t);
          return (
            <g key={`x-${t}`}>
              <line x1={x} x2={x} y1={margin.top} y2={height - margin.bottom} className="stroke-navy-800" strokeDasharray="3 3" />
              <text x={x} y={height - margin.bottom + 16} textAnchor="middle" className="fill-slate-400 text-[11px] font-mono">
                {formatTick(t)}
              </text>
            </g>
          );
        })}

        <rect x={margin.left} y={margin.top} width={plotW} height={plotH} fill="none" className="stroke-navy-800" strokeWidth={1.2} />

        {visiblePts.length === 0 ? (
          <text
            x={margin.left + plotW / 2}
            y={margin.top + plotH / 2}
            textAnchor="middle"
            className="fill-slate-400 text-xs font-medium"
          >
            Sin datos registrados para este gráfico
          </text>
        ) : (
          <>
            {config.kind === 'sigma1_t' &&
              sigma1ThresholdMpa !== null &&
              sigma1ThresholdMpa !== undefined &&
              sigma1ThresholdMpa >= yBounds.min &&
              sigma1ThresholdMpa <= yBounds.max && (
                <g>
                  <line
                    x1={margin.left}
                    x2={width - margin.right}
                    y1={toY(sigma1ThresholdMpa)}
                    y2={toY(sigma1ThresholdMpa)}
                    stroke="#ef4444"
                    strokeWidth={1.5}
                    strokeDasharray="6 4"
                  />
                  <text
                    x={width - margin.right - 6}
                    y={toY(sigma1ThresholdMpa) - 5}
                    textAnchor="end"
                    fill="#ef4444"
                    className="text-[10px] font-bold"
                  >
                    Umbral {fmt2.format(sigma1ThresholdMpa)} MPa
                  </text>
                </g>
              )}

            {series.map(s => {
              if (hiddenSpecimens.has(s.probeta) || s.pts.length === 0) return null;
              const dimmed = hoveredSpecimen !== null && hoveredSpecimen !== s.probeta;
              const dAttr = s.pts
                .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.x).toFixed(2)} ${toY(p.y).toFixed(2)}`)
                .join(' ');
              let peak = s.pts[0];
              for (let i = 1; i < s.pts.length; i += 1) {
                if (s.pts[i].r.sigma1_MPa > peak.r.sigma1_MPa) peak = s.pts[i];
              }
              return (
                <g key={s.probeta} opacity={dimmed ? 0.2 : 1} style={{ transition: 'opacity 150ms ease' }}>
                  <path d={dAttr} fill="none" stroke={s.color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
                  {s.pts.map((p, idx) => (
                    <circle
                      key={`${s.probeta}-${p.r.tiempo_s}-${idx}`}
                      cx={toX(p.x)}
                      cy={toY(p.y)}
                      r={3.2}
                      fill={s.color}
                    />
                  ))}
                  {config.markPeak && (
                    <g transform={`translate(${toX(peak.x)}, ${toY(peak.y)})`}>
                      <polygon points="0,-7 7,0 0,7 -7,0" fill="#ffffff" stroke="#dc2626" strokeWidth={2.2} />
                      <circle cx={0} cy={0} r={2.2} fill={s.color} />
                    </g>
                  )}
                </g>
              );
            })}

            {nearest && (
              <g pointerEvents="none">
                <line
                  x1={toX(nearest.x)}
                  x2={toX(nearest.x)}
                  y1={margin.top}
                  y2={height - margin.bottom}
                  stroke={nearest.color}
                  strokeOpacity={0.45}
                  strokeDasharray="4 3"
                />
                <line
                  x1={margin.left}
                  x2={width - margin.right}
                  y1={toY(nearest.y)}
                  y2={toY(nearest.y)}
                  stroke={nearest.color}
                  strokeOpacity={0.45}
                  strokeDasharray="4 3"
                />
                <circle
                  cx={toX(nearest.x)}
                  cy={toY(nearest.y)}
                  r={6.5}
                  fill={nearest.color}
                  fillOpacity={0.22}
                  stroke={nearest.color}
                  strokeWidth={2}
                />
              </g>
            )}
          </>
        )}

        <text x={margin.left + plotW / 2} y={height - 8} textAnchor="middle" className="fill-slate-400 text-[11px] font-semibold">
          {config.xLabel}
        </text>
        <text
          x={16}
          y={margin.top + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 16 ${margin.top + plotH / 2})`}
          className="fill-slate-400 text-[11px] font-semibold"
        >
          {config.yLabel}
        </text>
      </svg>

      {/* Franja fija sin saltos de diseño al pasar el cursor */}
      <div className="mt-auto flex h-9 items-center gap-x-3 overflow-x-auto whitespace-nowrap rounded-lg border border-navy-800/80 bg-navy-900/60 px-3 font-mono text-[11px] tabular-nums">
        <span className="inline-flex items-center gap-1.5 font-sans font-bold text-slate-200">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: nearest ? nearest.color : 'rgb(var(--slate-500))' }}
            aria-hidden="true"
          />
          {nearest ? nearest.r.probeta : 'Probeta —'}
        </span>
        <span className={nearest ? 'text-slate-200' : 'text-slate-400'}>
          t: {nearest ? `${fmt2.format(nearest.r.tiempo_s)} s` : '—'}
        </span>
        <span className={nearest ? 'text-slate-200' : 'text-slate-400'}>
          σ1: {nearest ? `${fmt2.format(nearest.r.sigma1_MPa)} MPa` : '—'}
        </span>
        <span className={nearest ? 'text-slate-200' : 'text-slate-400'}>
          σ3: {nearest ? `${fmt2.format(nearest.r.sigma3_MPa)} MPa` : '—'}
        </span>
        <span className={nearest ? 'text-slate-200' : 'text-slate-400'}>
          q: {nearest && nearest.r.q_MPa !== null ? `${fmt2.format(nearest.r.q_MPa)} MPa` : '—'}
        </span>
        <span className={nearest ? 'text-slate-200' : 'text-slate-400'}>
          εa: {nearest && nearest.r.deform_axial_pct !== null ? `${fmt3.format(nearest.r.deform_axial_pct)}%` : '—'}
        </span>
      </div>
    </div>
  );
}

function TxSingleCurveCard({
  specimensOrder,
  groupedReadings,
  kind,
  hiddenSpecimens,
  hoveredSpecimen,
  sigma1ThresholdMpa,
  heightClass = 'h-72',
}: {
  specimensOrder: string[];
  groupedReadings: Map<string, ProcessedTxReading[]>;
  kind: TxCurveKind;
  hiddenSpecimens: Set<string>;
  hoveredSpecimen: string | null;
  sigma1ThresholdMpa?: number | null;
  heightClass?: string;
}) {
  const inlineSvgRef = useRef<SVGSVGElement>(null);
  const modalSvgRef = useRef<SVGSVGElement>(null);
  const titleId = useId();
  const modalTitleId = useId();
  const [fullscreen, setFullscreen] = useState(false);
  const config = TX_CURVE_CONFIGS[kind];

  return (
    <article className="flex h-full flex-col rounded-xl border border-navy-800 bg-navy-950 p-3.5 shadow-sm">
      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
        <h5 id={titleId} className="min-w-0 flex-1 text-xs font-bold leading-snug tracking-tight text-slate-100 sm:text-sm">
          {config.title}
        </h5>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            title="Exportar SVG"
            className="inline-flex h-7 items-center gap-1 rounded-md border border-navy-800 bg-navy-900 px-2 text-[11px] font-semibold text-slate-300 hover:bg-navy-850 hover:text-slate-100"
            onClick={() => downloadSvgElement(inlineSvgRef.current, `${kind}_triaxial.svg`)}
          >
            <Download size={12} aria-hidden="true" /> SVG
          </button>
          <button
            type="button"
            title="Pantalla completa"
            aria-label={'Abrir ' + config.title + ' en pantalla completa'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-navy-800 bg-navy-900 text-slate-300 hover:bg-navy-850 hover:text-slate-100"
            onClick={() => setFullscreen(true)}
          >
            <Maximize2 size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <TxCurvePlotBody
        specimensOrder={specimensOrder}
        groupedReadings={groupedReadings}
        config={config}
        hiddenSpecimens={hiddenSpecimens}
        hoveredSpecimen={hoveredSpecimen}
        sigma1ThresholdMpa={sigma1ThresholdMpa}
        titleId={titleId}
        heightClass={heightClass}
        svgRef={inlineSvgRef}
      />

      {fullscreen && (
        <ChartFullscreenModal title={config.title} onClose={() => setFullscreen(false)}>
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg border border-navy-800 bg-navy-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-navy-850 hover:text-slate-100"
              onClick={() => downloadSvgElement(modalSvgRef.current, `${kind}_triaxial.svg`)}
            >
              <Download size={13} aria-hidden="true" /> Exportar SVG
            </button>
          </div>
          <TxCurvePlotBody
            specimensOrder={specimensOrder}
            groupedReadings={groupedReadings}
            config={config}
            hiddenSpecimens={hiddenSpecimens}
            hoveredSpecimen={hoveredSpecimen}
            sigma1ThresholdMpa={sigma1ThresholdMpa}
            titleId={modalTitleId}
            heightClass="h-[62vh] min-h-[22rem]"
            svgRef={modalSvgRef}
          />
        </ChartFullscreenModal>
      )}
    </article>
  );
}

export function TxCurvesDeck({
  readings,
  sigma1ThresholdMpa,
}: {
  readings: ProcessedTxReading[];
  sigma1ThresholdMpa: number | null;
}) {
  const groupedReadings = useMemo(() => groupReadingsBySpecimen(readings), [readings]);
  const specimensOrder = useMemo(() => Array.from(groupedReadings.keys()), [groupedReadings]);
  const [hiddenSpecimens, setHiddenSpecimens] = useState<Set<string>>(new Set());
  const [hoveredSpecimen, setHoveredSpecimen] = useState<string | null>(null);
  const [focusedView, setFocusedView] = useState<'all' | 'sigma1_t' | 'q_eps_a'>('all');
  const [showComplementary, setShowComplementary] = useState(true);

  const hasAnyLatOrDisp = useMemo(
    () => readings.some(r => r.despl_axial_mm !== null || r.deform_lateral_pct !== null),
    [readings],
  );

  const toggleSpecimen = (probeta: string) => {
    setHiddenSpecimens(prev => {
      const next = new Set(prev);
      if (next.has(probeta)) next.delete(probeta);
      else if (next.size + 1 < specimensOrder.length) next.add(probeta);
      return next;
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-navy-800 bg-navy-900/50 p-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar probetas visibles">
          <span className="mr-1 text-xs font-semibold text-slate-400">Probetas:</span>
          {specimensOrder.map((probeta, idx) => {
            const hidden = hiddenSpecimens.has(probeta);
            return (
              <button
                key={probeta}
                type="button"
                aria-pressed={!hidden}
                onMouseEnter={() => setHoveredSpecimen(probeta)}
                onMouseLeave={() => setHoveredSpecimen(null)}
                onClick={() => toggleSpecimen(probeta)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition ${
                  hidden
                    ? 'border-navy-800 bg-navy-950 text-slate-400 line-through opacity-60'
                    : 'border-navy-700 bg-navy-950 text-slate-200 hover:border-sky-500/50'
                }`}
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: seriesColor(idx + 1) }} aria-hidden="true" />
                {probeta}
              </button>
            );
          })}
          {hiddenSpecimens.size > 0 && (
            <button
              type="button"
              onClick={() => setHiddenSpecimens(new Set())}
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold text-sky-700 hover:underline dark:text-sky-400"
            >
              <RotateCcw size={11} aria-hidden="true" /> Mostrar todas
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Modo de visualización de gráficos">
          <button
            type="button"
            onClick={() => setFocusedView('all')}
            aria-pressed={focusedView === 'all'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
              focusedView === 'all' ? 'bg-sky-600 text-white' : 'bg-navy-950 text-slate-300 hover:text-slate-100'
            }`}
          >
            <Grid2x2 size={12} aria-hidden="true" /> Principales
          </button>
          <button
            type="button"
            onClick={() => setFocusedView('sigma1_t')}
            aria-pressed={focusedView === 'sigma1_t'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
              focusedView === 'sigma1_t' ? 'bg-sky-600 text-white' : 'bg-navy-950 text-slate-300 hover:text-slate-100'
            }`}
          >
            <Expand size={12} aria-hidden="true" /> σ1 vs t
          </button>
          <button
            type="button"
            onClick={() => setFocusedView('q_eps_a')}
            aria-pressed={focusedView === 'q_eps_a'}
            className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
              focusedView === 'q_eps_a' ? 'bg-sky-600 text-white' : 'bg-navy-950 text-slate-300 hover:text-slate-100'
            }`}
          >
            <Expand size={12} aria-hidden="true" /> q vs εa
          </button>
        </div>
      </div>

      {focusedView === 'all' ? (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <TxSingleCurveCard
            specimensOrder={specimensOrder}
            groupedReadings={groupedReadings}
            kind="sigma1_t"
            hiddenSpecimens={hiddenSpecimens}
            hoveredSpecimen={hoveredSpecimen}
            sigma1ThresholdMpa={sigma1ThresholdMpa}
          />
          <TxSingleCurveCard
            specimensOrder={specimensOrder}
            groupedReadings={groupedReadings}
            kind="q_eps_a"
            hiddenSpecimens={hiddenSpecimens}
            hoveredSpecimen={hoveredSpecimen}
          />
        </div>
      ) : (
        <TxSingleCurveCard
          specimensOrder={specimensOrder}
          groupedReadings={groupedReadings}
          kind={focusedView}
          hiddenSpecimens={hiddenSpecimens}
          hoveredSpecimen={hoveredSpecimen}
          sigma1ThresholdMpa={focusedView === 'sigma1_t' ? sigma1ThresholdMpa : null}
          heightClass="h-96"
        />
      )}

      <div className="rounded-xl border border-navy-800 bg-navy-900/40 p-3">
        <button
          type="button"
          onClick={() => setShowComplementary(prev => !prev)}
          aria-expanded={showComplementary}
          className="flex w-full items-center justify-between text-xs font-bold text-slate-200 hover:text-sky-400"
        >
          <span>Gráficos complementarios ({hasAnyLatOrDisp ? 'σ3 vs t · σ1 vs δa · q vs εlat' : 'σ3 vs t · deformaciones'})</span>
          {showComplementary ? <ChevronUp size={15} aria-hidden="true" /> : <ChevronDown size={15} aria-hidden="true" />}
        </button>

        {showComplementary && (
          <div className="mt-3 grid grid-cols-1 gap-4 xl:grid-cols-3">
            <TxSingleCurveCard
              specimensOrder={specimensOrder}
              groupedReadings={groupedReadings}
              kind="sigma3_t"
              hiddenSpecimens={hiddenSpecimens}
              hoveredSpecimen={hoveredSpecimen}
              heightClass="h-64"
            />
            <TxSingleCurveCard
              specimensOrder={specimensOrder}
              groupedReadings={groupedReadings}
              kind="sigma1_da"
              hiddenSpecimens={hiddenSpecimens}
              hoveredSpecimen={hoveredSpecimen}
              heightClass="h-64"
            />
            <TxSingleCurveCard
              specimensOrder={specimensOrder}
              groupedReadings={groupedReadings}
              kind="q_eps_lat"
              hiddenSpecimens={hiddenSpecimens}
              hoveredSpecimen={hoveredSpecimen}
              heightClass="h-64"
            />
          </div>
        )}
      </div>
    </div>
  );
}
