import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Download, Expand, Grid2x2, Maximize2, RotateCcw, X } from 'lucide-react';
import { buttonClass } from '../proposalUtils';
import {
  groupByStage,
  niceAxisBounds,
  type MohrCoulombFit,
  type ProcessedReading,
} from './directShearMath';

const STAGE_COLORS = [
  '#0284c7', // sky-600
  '#ea580c', // orange-600
  '#059669', // emerald-600
  '#dc2626', // red-600
  '#7c3aed', // violet-600
  '#0d9488', // teal-600
  '#ca8a04', // yellow-600
  '#db2777', // pink-600
] as const;

function stageColor(stage: number) {
  return STAGE_COLORS[(Math.max(1, stage) - 1) % STAGE_COLORS.length];
}

const fmt3 = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 });
const fmt2 = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 });

function formatTick(val: number) {
  if (Math.abs(val) < 1e-9) return '0';
  return Number.isInteger(val) ? String(val) : fmt3.format(val);
}

function downloadSvgElement(svgEl: SVGSVGElement | null, filename: string) {
  if (!svgEl) return;
  const clone = svgEl.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

  const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
  const cs = getComputedStyle(document.documentElement);
  const bg = cs.getPropertyValue('--bg-app').trim() || '#ffffff';
  const textPrimary = `rgb(${cs.getPropertyValue('--slate-100').trim() || '15, 23, 42'})`;
  const textMuted = `rgb(${cs.getPropertyValue('--slate-400').trim() || '71, 85, 105'})`;
  const borderCol = `rgb(${cs.getPropertyValue('--navy-800').trim() || '203, 213, 225'})`;
  style.textContent = `
    svg { background: ${bg}; font-family: Inter, system-ui, sans-serif; }
    .fill-slate-100 { fill: ${textPrimary}; }
    .fill-slate-400 { fill: ${textMuted}; }
    .stroke-navy-800 { stroke: ${borderCol}; }
    .stroke-slate-400\\/50 { stroke: ${borderCol}; }
  `;
  clone.insertBefore(style, clone.firstChild);

  const serializer = new XMLSerializer();
  const content = serializer.serializeToString(clone);
  const blob = new Blob([content], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function ChartFullscreenModal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const headingId = useId();
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-navy-950/85 p-3 backdrop-blur-sm sm:p-6"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-navy-800 bg-navy-950 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-navy-800 bg-navy-900 px-4 py-3 sm:px-5">
          <h4 id={headingId} className="truncate text-sm font-bold text-slate-100 sm:text-base">
            {title}
          </h4>
          <button
            ref={closeButtonRef}
            type="button"
            aria-label="Cerrar pantalla completa"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-navy-800 bg-navy-950 text-slate-300 hover:bg-navy-850 hover:text-slate-100"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        <div className="overflow-y-auto p-4 sm:p-5">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

type CurveMetricKey = 'tau_MPa' | 'despl_normal_mm' | 'sigma_MPa';

interface SingleCurveCardProps {
  readings: ProcessedReading[];
  metric: CurveMetricKey;
  title: string;
  yLabel: string;
  markPeaks?: boolean;
  shearThresholdMpa?: number | null;
  hiddenStages: Set<number>;
  hoveredStage: number | null;
  heightClass?: string;
}

function CurvePlotBody({
  readings,
  metric,
  titleId,
  yLabel,
  markPeaks = false,
  shearThresholdMpa = null,
  hiddenStages,
  hoveredStage,
  heightClass,
  svgRef,
}: Omit<SingleCurveCardProps, 'title'> & {
  titleId: string;
  heightClass: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
}) {
  const [nearest, setNearest] = useState<ProcessedReading | null>(null);

  const width = 680;
  const height = 320;
  const margin = { top: 20, right: 24, bottom: 44, left: 62 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const grouped = useMemo(() => groupByStage(readings), [readings]);
  const visibleReadings = useMemo(
    () => readings.filter(r => !hiddenStages.has(r.etapa)),
    [readings, hiddenStages],
  );

  const { xBounds, yBounds } = useMemo(() => {
    const xs = visibleReadings.map(r => r.despl_cortante_mm);
    const ys = visibleReadings.map(r => r[metric]);
    if (shearThresholdMpa !== null && metric === 'tau_MPa') {
      ys.push(shearThresholdMpa);
    }
    return {
      xBounds: niceAxisBounds(xs, true, 0.04),
      yBounds: niceAxisBounds(ys, metric !== 'despl_normal_mm', 0.08),
    };
  }, [visibleReadings, metric, shearThresholdMpa]);

  const toX = (val: number) =>
    margin.left + ((val - xBounds.min) / Math.max(1e-9, xBounds.max - xBounds.min)) * plotW;
  const toY = (val: number) =>
    margin.top + plotH - ((val - yBounds.min) / Math.max(1e-9, yBounds.max - yBounds.min)) * plotH;

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (visibleReadings.length === 0 || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const sx = ((event.clientX - rect.left) / rect.width) * width;
    const sy = ((event.clientY - rect.top) / rect.height) * height;
    let best: ProcessedReading | null = null;
    let bestDist = Infinity;
    for (const r of visibleReadings) {
      const dx = toX(r.despl_cortante_mm) - sx;
      const dy = toY(r[metric]) - sy;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = r;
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
              <text
                x={margin.left - 8}
                y={y + 4}
                textAnchor="end"
                className="fill-slate-400 text-[11px] font-mono"
              >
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
                strokeWidth={1}
              />
              <text
                x={x}
                y={height - margin.bottom + 16}
                textAnchor="middle"
                className="fill-slate-400 text-[11px] font-mono"
              >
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

        {metric === 'tau_MPa' &&
          shearThresholdMpa !== null &&
          shearThresholdMpa >= yBounds.min &&
          shearThresholdMpa <= yBounds.max && (
            <g>
              <line
                x1={margin.left}
                x2={width - margin.right}
                y1={toY(shearThresholdMpa)}
                y2={toY(shearThresholdMpa)}
                stroke="#ef4444"
                strokeWidth={1.5}
                strokeDasharray="6 4"
              />
              <text
                x={width - margin.right - 6}
                y={toY(shearThresholdMpa) - 5}
                textAnchor="end"
                fill="#ef4444"
                className="text-[10px] font-bold"
              >
                Umbral {fmt2.format(shearThresholdMpa)} MPa
              </text>
            </g>
          )}

        {Array.from(grouped.entries()).map(([stage, pts]) => {
          if (hiddenStages.has(stage) || pts.length === 0) return null;
          const color = stageColor(stage);
          const dimmed = hoveredStage !== null && hoveredStage !== stage;
          const dAttr = pts
            .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${toX(p.despl_cortante_mm).toFixed(2)} ${toY(p[metric]).toFixed(2)}`)
            .join(' ');
          let peak = pts[0];
          for (let i = 1; i < pts.length; i += 1) {
            if (pts[i].tau_MPa > peak.tau_MPa) peak = pts[i];
          }

          return (
            <g key={stage} opacity={dimmed ? 0.2 : 1} style={{ transition: 'opacity 150ms ease' }}>
              <path d={dAttr} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />
              {pts.map(p => (
                <circle
                  key={`${stage}-${p.tiempo_s}`}
                  cx={toX(p.despl_cortante_mm)}
                  cy={toY(p[metric])}
                  r={3.2}
                  fill={color}
                />
              ))}
              {markPeaks && (
                <g transform={`translate(${toX(peak.despl_cortante_mm)}, ${toY(peak[metric])})`}>
                  <polygon points="0,-7 7,0 0,7 -7,0" fill="#ffffff" stroke="#dc2626" strokeWidth={2.2} />
                  <circle cx={0} cy={0} r={2.2} fill={color} />
                </g>
              )}
            </g>
          );
        })}

        {nearest && (
          <g pointerEvents="none">
            <line
              x1={toX(nearest.despl_cortante_mm)}
              x2={toX(nearest.despl_cortante_mm)}
              y1={margin.top}
              y2={height - margin.bottom}
              stroke={stageColor(nearest.etapa)}
              strokeOpacity={0.45}
              strokeDasharray="4 3"
            />
            <line
              x1={margin.left}
              x2={width - margin.right}
              y1={toY(nearest[metric])}
              y2={toY(nearest[metric])}
              stroke={stageColor(nearest.etapa)}
              strokeOpacity={0.45}
              strokeDasharray="4 3"
            />
            <circle
              cx={toX(nearest.despl_cortante_mm)}
              cy={toY(nearest[metric])}
              r={6.5}
              fill={stageColor(nearest.etapa)}
              fillOpacity={0.22}
              stroke={stageColor(nearest.etapa)}
              strokeWidth={2}
            />
          </g>
        )}

        <text
          x={margin.left + plotW / 2}
          y={height - 8}
          textAnchor="middle"
          className="fill-slate-400 text-[11px] font-semibold"
        >
          Desplazamiento horizontal (mm)
        </text>
        <text
          x={16}
          y={margin.top + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 16 ${margin.top + plotH / 2})`}
          className="fill-slate-400 text-[11px] font-semibold"
        >
          {yLabel}
        </text>
      </svg>

      {/* Franja fija sin saltos de diseño al pasar el cursor */}
      <div className="mt-2 flex h-9 items-center gap-x-3 overflow-x-auto whitespace-nowrap rounded-lg border border-navy-800/80 bg-navy-900/60 px-3 font-mono text-[11px] tabular-nums">
        <span className="inline-flex items-center gap-1.5 font-sans font-bold text-slate-200">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: nearest ? stageColor(nearest.etapa) : 'rgb(var(--slate-500))' }}
            aria-hidden="true"
          />
          {nearest ? `Etapa ${nearest.etapa}` : 'Etapa —'}
        </span>
        <span className={nearest ? 'text-slate-200' : 'text-slate-400'}>t: {nearest ? `${fmt2.format(nearest.tiempo_s)} s` : '—'}</span>
        <span className={nearest ? 'text-slate-200' : 'text-slate-400'}>δh: {nearest ? `${fmt3.format(nearest.despl_cortante_mm)} mm` : '—'}</span>
        <span className={nearest ? 'text-slate-200' : 'text-slate-400'}>τ: {nearest ? `${fmt3.format(nearest.tau_MPa)} MPa` : '—'}</span>
        <span className={nearest ? 'text-slate-200' : 'text-slate-400'}>σn: {nearest ? `${fmt3.format(nearest.sigma_MPa)} MPa` : '—'}</span>
        <span className={nearest ? 'text-slate-200' : 'text-slate-400'}>δv: {nearest ? `${fmt3.format(nearest.despl_normal_mm)} mm` : '—'}</span>
      </div>
    </div>
  );
}

function SingleCurveChart(props: SingleCurveCardProps) {
  const inlineSvgRef = useRef<SVGSVGElement>(null);
  const modalSvgRef = useRef<SVGSVGElement>(null);
  const titleId = useId();
  const modalTitleId = useId();
  const [fullscreen, setFullscreen] = useState(false);

  return (
    <article className="flex flex-col rounded-xl border border-navy-800 bg-navy-950 p-3.5 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h5 id={titleId} className="text-xs font-bold tracking-tight text-slate-100 sm:text-sm">
          {props.title}
        </h5>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-md border border-navy-800 bg-navy-900 px-2 py-1 text-[11px] font-semibold text-slate-300 hover:bg-navy-850 hover:text-slate-100"
            onClick={() => downloadSvgElement(inlineSvgRef.current, `${props.metric}_corte_directo.svg`)}
          >
            <Download size={12} aria-hidden="true" /> SVG
          </button>
          <button
            type="button"
            title="Pantalla completa"
            aria-label={'Abrir ' + props.title + ' en pantalla completa'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-navy-800 bg-navy-900 text-slate-300 hover:bg-navy-850 hover:text-slate-100"
            onClick={() => setFullscreen(true)}
          >
            <Maximize2 size={13} aria-hidden="true" />
          </button>
        </div>
      </div>

      <CurvePlotBody
        {...props}
        titleId={titleId}
        heightClass={props.heightClass ?? 'h-72'}
        svgRef={inlineSvgRef}
      />

      {fullscreen && (
        <ChartFullscreenModal title={props.title} onClose={() => setFullscreen(false)}>
          <div className="mb-3 flex justify-end">
            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-lg border border-navy-800 bg-navy-900 px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-navy-850 hover:text-slate-100"
              onClick={() => downloadSvgElement(modalSvgRef.current, `${props.metric}_corte_directo.svg`)}
            >
              <Download size={13} aria-hidden="true" /> Exportar SVG
            </button>
          </div>
          <CurvePlotBody
            {...props}
            titleId={modalTitleId}
            heightClass="h-[62vh] min-h-[22rem]"
            svgRef={modalSvgRef}
          />
        </ChartFullscreenModal>
      )}
    </article>
  );
}

export function StageCurvesDeck({
  readings,
  shearThresholdMpa,
}: {
  readings: ProcessedReading[];
  shearThresholdMpa: number | null;
}) {
  const stages = useMemo(
    () => Array.from(new Set(readings.map(r => r.etapa))).sort((a, b) => a - b),
    [readings],
  );
  const [hiddenStages, setHiddenStages] = useState<Set<number>>(new Set());
  const [hoveredStage, setHoveredStage] = useState<number | null>(null);
  const [focusedView, setFocusedView] = useState<CurveMetricKey | 'all'>('all');

  const toggleStage = (stage: number) => {
    setHiddenStages(previous => {
      const next = new Set(previous);
      if (next.has(stage)) next.delete(stage);
      else if (next.size + 1 < stages.length) next.add(stage);
      return next;
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-navy-800 bg-navy-900/50 p-2.5">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar etapas visibles">
          <span className="mr-1 text-xs font-semibold text-slate-400">Etapas:</span>
          {stages.map(stage => {
            const hidden = hiddenStages.has(stage);
            return (
              <button
                key={stage}
                type="button"
                aria-pressed={!hidden}
                onMouseEnter={() => setHoveredStage(stage)}
                onMouseLeave={() => setHoveredStage(null)}
                onClick={() => toggleStage(stage)}
                className={
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-opacity ' +
                  (hidden
                    ? 'border-navy-800 bg-navy-950 text-slate-400 opacity-50'
                    : 'border-navy-800 bg-navy-950 text-slate-100 hover:border-sky-500/50')
                }
              >
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: stageColor(stage) }} aria-hidden="true" />
                E{stage}
              </button>
            );
          })}
          {hiddenStages.size > 0 && (
            <button
              type="button"
              className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold text-sky-600 hover:underline dark:text-sky-400"
              onClick={() => setHiddenStages(new Set())}
            >
              <RotateCcw size={11} aria-hidden="true" /> Todas
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-navy-800 bg-navy-950 p-0.5 text-xs">
          <button
            type="button"
            className={'inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold ' + (focusedView === 'all' ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'text-slate-400 hover:text-slate-200')}
            onClick={() => setFocusedView('all')}
          >
            <Grid2x2 size={13} aria-hidden="true" /> Todos
          </button>
          <button
            type="button"
            className={'inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold ' + (focusedView === 'tau_MPa' ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'text-slate-400 hover:text-slate-200')}
            onClick={() => setFocusedView('tau_MPa')}
          >
            <Expand size={12} aria-hidden="true" /> τ vs δh
          </button>
          <button
            type="button"
            className={'rounded-md px-2.5 py-1 font-semibold ' + (focusedView === 'despl_normal_mm' ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'text-slate-400 hover:text-slate-200')}
            onClick={() => setFocusedView('despl_normal_mm')}
          >
            δv vs δh
          </button>
          <button
            type="button"
            className={'rounded-md px-2.5 py-1 font-semibold ' + (focusedView === 'sigma_MPa' ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300' : 'text-slate-400 hover:text-slate-200')}
            onClick={() => setFocusedView('sigma_MPa')}
          >
            σn vs δh
          </button>
        </div>
      </div>

      {focusedView === 'all' ? (
        <div className="grid gap-4 xl:grid-cols-2">
          <div className="xl:col-span-2">
            <SingleCurveChart
              readings={readings}
              metric="tau_MPa"
              title="Esfuerzo cortante vs. desplazamiento horizontal"
              yLabel="Esfuerzo cortante τ (MPa)"
              markPeaks
              shearThresholdMpa={shearThresholdMpa}
              hiddenStages={hiddenStages}
              hoveredStage={hoveredStage}
              heightClass="h-80"
            />
          </div>
          <SingleCurveChart
            readings={readings}
            metric="despl_normal_mm"
            title="Desplazamiento vertical vs. horizontal (dilatancia)"
            yLabel="Desplazamiento vertical δv (mm)"
            hiddenStages={hiddenStages}
            hoveredStage={hoveredStage}
            heightClass="h-64"
          />
          <SingleCurveChart
            readings={readings}
            metric="sigma_MPa"
            title="Esfuerzo normal vs. desplazamiento horizontal"
            yLabel="Esfuerzo normal σn (MPa)"
            hiddenStages={hiddenStages}
            hoveredStage={hoveredStage}
            heightClass="h-64"
          />
        </div>
      ) : (
        <SingleCurveChart
          readings={readings}
          metric={focusedView}
          title={
            focusedView === 'tau_MPa'
              ? 'Esfuerzo cortante vs. desplazamiento horizontal'
              : focusedView === 'despl_normal_mm'
                ? 'Desplazamiento vertical vs. desplazamiento horizontal'
                : 'Esfuerzo normal vs. desplazamiento horizontal'
          }
          yLabel={
            focusedView === 'tau_MPa'
              ? 'Esfuerzo cortante τ (MPa)'
              : focusedView === 'despl_normal_mm'
                ? 'Desplazamiento vertical δv (mm)'
                : 'Esfuerzo normal σn (MPa)'
          }
          markPeaks={focusedView === 'tau_MPa'}
          shearThresholdMpa={focusedView === 'tau_MPa' ? shearThresholdMpa : null}
          hiddenStages={hiddenStages}
          hoveredStage={hoveredStage}
          heightClass="h-96"
        />
      )}
    </div>
  );
}

export interface MohrPointItem {
  etapa: number | string;
  sigma: number;
  tau: number;
  series: 'pico' | 'residual';
  included: boolean;
}

function MohrPlotBody({
  points,
  peakFit,
  residualFit,
  peakLabel,
  residualLabel,
  equalScale,
  titleId,
  svgClassName,
  svgRef,
}: {
  points: MohrPointItem[];
  peakFit: MohrCoulombFit | null;
  residualFit?: MohrCoulombFit | null;
  peakLabel: string;
  residualLabel: string;
  equalScale: boolean;
  titleId: string;
  svgClassName: string;
  svgRef: React.RefObject<SVGSVGElement | null>;
}) {
  const [hovered, setHovered] = useState<MohrPointItem | null>(null);

  const width = 680;
  const height = 420;
  const margin = { top: 24, right: 28, bottom: 50, left: 66 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const { xBounds, yBounds } = useMemo(() => {
    const xs = points.map(p => p.sigma).filter(Number.isFinite);
    const ys = points.map(p => p.tau).filter(Number.isFinite);
    if (peakFit) {
      const maxX = xs.length ? Math.max(...xs) : 1;
      ys.push(peakFit.c, peakFit.c + peakFit.m * maxX);
    }
    if (residualFit) {
      const maxX = xs.length ? Math.max(...xs) : 1;
      ys.push(residualFit.c, residualFit.c + residualFit.m * maxX);
    }

    if (equalScale) {
      const maxAll = Math.max(0.5, ...xs, ...ys);
      const shared = niceAxisBounds([0, maxAll], true, 0.1);
      return { xBounds: shared, yBounds: shared };
    }
    return {
      xBounds: niceAxisBounds(xs, true, 0.12),
      yBounds: niceAxisBounds(ys, true, 0.12),
    };
  }, [points, peakFit, residualFit, equalScale]);

  const effectivePlot = useMemo(() => {
    if (!equalScale) return { left: margin.left, top: margin.top, w: plotW, h: plotH };
    const size = Math.min(plotW, plotH);
    const left = margin.left + (plotW - size) / 2;
    return { left, top: margin.top, w: size, h: size };
  }, [equalScale, margin.left, margin.top, plotW, plotH]);

  const toX = (val: number) =>
    effectivePlot.left + ((val - xBounds.min) / Math.max(1e-9, xBounds.max - xBounds.min)) * effectivePlot.w;
  const toY = (val: number) =>
    effectivePlot.top + effectivePlot.h - ((val - yBounds.min) / Math.max(1e-9, yBounds.max - yBounds.min)) * effectivePlot.h;

  const handlePointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current || points.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const sx = ((event.clientX - rect.left) / rect.width) * width;
    const sy = ((event.clientY - rect.top) / rect.height) * height;
    let best: MohrPointItem | null = null;
    let bestDist = Infinity;
    for (const p of points) {
      const dx = toX(p.sigma) - sx;
      const dy = toY(p.tau) - sy;
      const d = dx * dx + dy * dy;
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    setHovered(bestDist <= 34 * 34 ? best : null);
  };

  const renderFitLine = (fit: MohrCoulombFit | null, color: string, dashed = false) => {
    if (!fit) return null;
    const x0 = xBounds.min;
    const x1 = xBounds.max;
    const y0 = fit.c + fit.m * x0;
    const y1 = fit.c + fit.m * x1;
    return (
      <line
        x1={toX(x0)}
        y1={toY(y0)}
        x2={toX(x1)}
        y2={toY(y1)}
        stroke={color}
        strokeWidth={2.3}
        strokeDasharray={dashed ? '7 4' : undefined}
        clipPath={`url(#mc-clip-${titleId})`}
      />
    );
  };

  const hoveredError = hovered
    ? (() => {
        const fit = hovered.series === 'residual' ? residualFit : peakFit;
        if (!fit) return null;
        const pred = fit.c + fit.m * hovered.sigma;
        return { pred, err: hovered.tau - pred };
      })()
    : null;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-labelledby={titleId}
          className={svgClassName}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setHovered(null)}
        >
          <defs>
            <clipPath id={`mc-clip-${titleId}`}>
              <rect x={effectivePlot.left} y={effectivePlot.top} width={effectivePlot.w} height={effectivePlot.h} />
            </clipPath>
          </defs>

          {yBounds.ticks.map(t => {
            const y = toY(t);
            return (
              <g key={`mc-y-${t}`}>
                <line
                  x1={effectivePlot.left}
                  x2={effectivePlot.left + effectivePlot.w}
                  y1={y}
                  y2={y}
                  className="stroke-navy-800"
                  strokeDasharray="3 3"
                />
                <text
                  x={effectivePlot.left - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[11px] font-mono"
                >
                  {formatTick(t)}
                </text>
              </g>
            );
          })}

          {xBounds.ticks.map(t => {
            const x = toX(t);
            return (
              <g key={`mc-x-${t}`}>
                <line
                  x1={x}
                  x2={x}
                  y1={effectivePlot.top}
                  y2={effectivePlot.top + effectivePlot.h}
                  className="stroke-navy-800"
                  strokeDasharray="3 3"
                />
                <text
                  x={x}
                  y={effectivePlot.top + effectivePlot.h + 17}
                  textAnchor="middle"
                  className="fill-slate-400 text-[11px] font-mono"
                >
                  {formatTick(t)}
                </text>
              </g>
            );
          })}

          <rect
            x={effectivePlot.left}
            y={effectivePlot.top}
            width={effectivePlot.w}
            height={effectivePlot.h}
            fill="none"
            className="stroke-navy-800"
            strokeWidth={1.3}
          />

          {renderFitLine(peakFit, '#0284c7', false)}
          {renderFitLine(residualFit ?? null, '#ea580c', true)}

          {points.map((p, idx) => {
            const x = toX(p.sigma);
            const y = toY(p.tau);
            const color = p.series === 'residual' ? '#ea580c' : '#0284c7';
            if (!p.included) {
              return (
                <g key={`${p.series}-${p.etapa}-${idx}`} transform={`translate(${x}, ${y})`} opacity={0.65}>
                  <line x1={-4.5} y1={-4.5} x2={4.5} y2={4.5} stroke="#94a3b8" strokeWidth={2} />
                  <line x1={-4.5} y1={4.5} x2={4.5} y2={-4.5} stroke="#94a3b8" strokeWidth={2} />
                </g>
              );
            }

            return (
              <g key={`${p.series}-${p.etapa}-${idx}`}>
                {p.series === 'residual' ? (
                  <rect x={x - 4.5} y={y - 4.5} width={9} height={9} fill={color} stroke="#ffffff" strokeWidth={1.5} />
                ) : (
                  <circle cx={x} cy={y} r={5} fill={color} stroke="#ffffff" strokeWidth={1.5} />
                )}
                <text
                  x={x + 8}
                  y={p.series === 'residual' ? y + 12 : y - 7}
                  className="fill-slate-100 text-[11px] font-bold"
                >
                  E{p.etapa}
                </text>
              </g>
            );
          })}

          {hovered && (
            <circle
              cx={toX(hovered.sigma)}
              cy={toY(hovered.tau)}
              r={9}
              fill="none"
              stroke={hovered.series === 'residual' ? '#ea580c' : '#0284c7'}
              strokeWidth={2}
            />
          )}

          <text
            x={effectivePlot.left + effectivePlot.w / 2}
            y={height - 10}
            textAnchor="middle"
            className="fill-slate-400 text-[11px] font-semibold"
          >
            Esfuerzo normal σn (MPa)
          </text>
          <text
            x={18}
            y={effectivePlot.top + effectivePlot.h / 2}
            textAnchor="middle"
            transform={`rotate(-90 18 ${effectivePlot.top + effectivePlot.h / 2})`}
            className="fill-slate-400 text-[11px] font-semibold"
          >
            Esfuerzo cortante τ (MPa)
          </text>
        </svg>

        {/* Franja fija sin saltos de diseño al pasar el cursor */}
        <div className="mt-2 flex h-9 items-center gap-x-3 overflow-x-auto whitespace-nowrap rounded-lg border border-navy-800/80 bg-navy-900/60 px-3 font-mono text-xs tabular-nums">
          <span className="font-sans font-bold text-slate-200">
            {hovered
              ? `E${hovered.etapa} · ${hovered.series === 'residual' ? residualLabel : peakLabel}${!hovered.included ? ' (Excluido)' : ''}`
              : 'Punto —'}
          </span>
          <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>σn: {hovered ? `${fmt3.format(hovered.sigma)} MPa` : '—'}</span>
          <span className={hovered ? 'text-slate-200' : 'text-slate-400'}>τ: {hovered ? `${fmt3.format(hovered.tau)} MPa` : '—'}</span>
          <span className={hoveredError ? 'text-slate-200' : 'text-slate-400'}>
            τ aj.: {hoveredError ? `${fmt3.format(hoveredError.pred)} MPa` : '—'}
          </span>
          <span className={hoveredError ? 'text-slate-200' : 'text-slate-400'}>
            Δ: {hoveredError ? `${hoveredError.err >= 0 ? '+' : ''}${fmt3.format(hoveredError.err)} MPa` : '—'}
          </span>
        </div>
      </div>

      <aside className="space-y-3 rounded-xl border border-navy-800 bg-navy-900/60 p-3.5 text-xs">
        <div>
          <h5 className="font-bold uppercase tracking-wider text-slate-400 text-[11px]">Leyenda</h5>
          <ul className="mt-2 space-y-1.5 text-slate-200">
            <li className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-sky-600" aria-hidden="true" />
              <span>{peakLabel} incluido</span>
            </li>
            {points.some(p => p.series === 'residual') && (
              <li className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-orange-600" aria-hidden="true" />
                <span>{residualLabel} incluido</span>
              </li>
            )}
            <li className="flex items-center gap-2 text-slate-400">
              <span className="inline-block w-2.5 text-center font-bold">✕</span>
              <span>Excluido del ajuste</span>
            </li>
          </ul>
        </div>

        <div className="border-t border-navy-800 pt-3">
          <h5 className="font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400 text-[11px]">
            Ajuste {peakLabel}
          </h5>
          {peakFit ? (
            <dl className="mt-2 space-y-1 font-mono tabular-nums">
              <div className="flex justify-between"><dt className="text-slate-400">c:</dt><dd className="font-bold text-slate-100">{peakFit.c.toFixed(3)} MPa</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">φ:</dt><dd className="font-bold text-slate-100">{peakFit.phi.toFixed(2)}°</dd></div>
              <div className="flex justify-between"><dt className="text-slate-400">R²:</dt><dd className="font-bold text-slate-100">{peakFit.r2 === null ? '—' : peakFit.r2.toFixed(4)}</dd></div>
              <div className="pt-1 text-[11px] text-slate-400">
                τ = {peakFit.m.toFixed(4)}·σn {peakFit.c >= 0 ? '+' : '−'} {Math.abs(peakFit.c).toFixed(4)}
              </div>
            </dl>
          ) : (
            <p className="mt-1.5 text-slate-400">Requiere ≥ 3 σn distintos.</p>
          )}
        </div>

        {residualFit !== undefined && (
          <div className="border-t border-navy-800 pt-3">
            <h5 className="font-bold uppercase tracking-wider text-orange-600 dark:text-orange-400 text-[11px]">
              Ajuste {residualLabel}
            </h5>
            {residualFit ? (
              <dl className="mt-2 space-y-1 font-mono tabular-nums">
                <div className="flex justify-between"><dt className="text-slate-400">c:</dt><dd className="font-bold text-slate-100">{residualFit.c.toFixed(3)} MPa</dd></div>
                <div className="flex justify-between"><dt className="text-slate-400">φ:</dt><dd className="font-bold text-slate-100">{residualFit.phi.toFixed(2)}°</dd></div>
                <div className="flex justify-between"><dt className="text-slate-400">R²:</dt><dd className="font-bold text-slate-100">{residualFit.r2 === null ? '—' : residualFit.r2.toFixed(4)}</dd></div>
                <div className="pt-1 text-[11px] text-slate-400">
                  τ = {residualFit.m.toFixed(4)}·σn {residualFit.c >= 0 ? '+' : '−'} {Math.abs(residualFit.c).toFixed(4)}
                </div>
              </dl>
            ) : (
              <p className="mt-1.5 text-slate-400">Confirma ≥ 3 etapas residuales válidas.</p>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}

export function MohrCoulombChart({
  title = 'Envolvente de Mohr-Coulomb',
  points,
  peakFit,
  residualFit,
  peakLabel = 'Pico',
  residualLabel = 'Residual',
}: {
  title?: string;
  points: MohrPointItem[];
  peakFit: MohrCoulombFit | null;
  residualFit?: MohrCoulombFit | null;
  peakLabel?: string;
  residualLabel?: string;
}) {
  const inlineSvgRef = useRef<SVGSVGElement>(null);
  const modalSvgRef = useRef<SVGSVGElement>(null);
  const titleId = useId();
  const modalTitleId = useId();
  const [equalScale, setEqualScale] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);

  const controlsBar = (svgRef: React.RefObject<SVGSVGElement | null>, compact: boolean) => (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        aria-pressed={equalScale}
        onClick={() => setEqualScale(prev => !prev)}
        className={buttonClass + (equalScale ? ' ring-1 ring-sky-500/40' : '')}
      >
        {equalScale ? 'Escala 1:1 (φ real)' : 'Escala automática'}
      </button>
      <button
        type="button"
        className="inline-flex items-center gap-1.5 rounded-lg border border-navy-800 bg-navy-900 px-2.5 py-2 text-xs font-semibold text-slate-300 hover:bg-navy-850 hover:text-slate-100"
        onClick={() => downloadSvgElement(svgRef.current, 'Mohr_Coulomb.svg')}
      >
        <Download size={13} aria-hidden="true" /> Exportar SVG
      </button>
      {compact && (
        <button
          type="button"
          title="Pantalla completa"
          aria-label={'Abrir ' + title + ' en pantalla completa'}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-navy-800 bg-navy-900 text-slate-300 hover:bg-navy-850 hover:text-slate-100"
          onClick={() => setFullscreen(true)}
        >
          <Maximize2 size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );

  return (
    <div className="space-y-3 rounded-xl border border-navy-800 bg-navy-950 p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id={titleId} className="text-sm font-bold text-slate-100">{title}</h4>
        {controlsBar(inlineSvgRef, true)}
      </div>

      <MohrPlotBody
        points={points}
        peakFit={peakFit}
        residualFit={residualFit}
        peakLabel={peakLabel}
        residualLabel={residualLabel}
        equalScale={equalScale}
        titleId={titleId}
        svgClassName="h-auto max-h-[27rem] w-full select-none"
        svgRef={inlineSvgRef}
      />

      {fullscreen && (
        <ChartFullscreenModal title={title} onClose={() => setFullscreen(false)}>
          <div className="mb-3 flex justify-end">{controlsBar(modalSvgRef, false)}</div>
          <MohrPlotBody
            points={points}
            peakFit={peakFit}
            residualFit={residualFit}
            peakLabel={peakLabel}
            residualLabel={residualLabel}
            equalScale={equalScale}
            titleId={modalTitleId}
            svgClassName="h-[64vh] min-h-[24rem] w-full select-none"
            svgRef={modalSvgRef}
          />
        </ChartFullscreenModal>
      )}
    </div>
  );
}
