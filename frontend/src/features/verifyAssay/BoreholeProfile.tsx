import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Layers3, LoaderCircle, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { API_BASE, responseError, useAuth } from '../../auth/AuthContext';
import { summaryAssayPalette } from '../../config/summaryAssayPalette';
import { isSameAssay, layoutBoreholeProfile, overlapsDepthRange, plotTop, type AssayIdentity, type AssayInterval, type DepthRange } from './profileLayout';
import './BoreholeProfile.css';

interface ProfileData {
  profundidad_total: number | null;
  intervalos: AssayInterval[];
}

const plotWidth = 610;
const axisX = 70;
const columnX = 95;
const columnWidth = 98;
const labelX = 248;
const labelTextX = labelX + 9;
const depthFormat = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 6 });

function paletteFor(kind: string | null) {
  return kind && Object.hasOwn(summaryAssayPalette, kind)
    ? summaryAssayPalette[kind as keyof typeof summaryAssayPalette]
    : { bar: 'bg-slate-500', fill: 'fill-slate-500' };
}

function formatDepth(depth: number) {
  return depthFormat.format(depth) + ' m';
}

function fitLabel(value: string, length: number) {
  return value.length > length ? value.slice(0, length - 1) + '…' : value;
}

function visibleLithologies(interval: AssayInterval, limit: number) {
  const labels: { lithology: string; label: string; color: string | undefined }[] = [];
  let available = limit;
  for (const lithology of interval.litologias) {
    const color = interval.colores_litologias?.[lithology];
    const prefix = color ? 4 : 2;
    const hasMore = labels.length < interval.litologias.length - 1;
    const textLimit = available - prefix - (hasMore ? 1 : 0);
    if (textLimit < 2) break;
    const label = fitLabel(lithology, textLimit);
    labels.push({ lithology, label, color });
    available -= label.length + prefix;
    if (label !== lithology) break;
  }
  const last = labels.at(-1);
  if (last && last.label === last.lithology && labels.length < interval.litologias.length) last.label += '…';
  return labels;
}

interface IntervalAnchor {
  interval: AssayInterval;
  x: number;
  y: number;
}

function IntervalTooltip({ id, anchor, onEnter, onLeave }: {
  id: string;
  anchor: IntervalAnchor;
  onEnter: () => void;
  onLeave: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const { interval, x, y } = anchor;

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const inset = 12;
    const gap = 14;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const preferredX = x + gap + width <= window.innerWidth - inset ? x + gap : x - width - gap;
    card.style.left = Math.max(inset, Math.min(preferredX, window.innerWidth - width - inset)) + 'px';
    card.style.top = Math.max(inset, Math.min(y - 18, window.innerHeight - height - inset)) + 'px';
  }, [interval, x, y]);

  return createPortal(
    <div id={id} ref={cardRef} role="tooltip" onPointerEnter={onEnter} onPointerLeave={onLeave}
      className="assay-profile-tooltip fixed z-[80] w-64 max-w-[calc(100vw-1.5rem)] overflow-hidden rounded-xl border border-navy-800 bg-navy-950 text-left shadow-2xl">
      <div className="flex items-start gap-2 border-b border-navy-800 bg-navy-900 px-3.5 py-2.5">
        <span className={'mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ' + paletteFor(interval.tipo_clave).bar} aria-hidden="true" />
        <div className="min-w-0">
          <p className="break-words font-mono text-xs font-bold text-slate-100">{interval.codigo}</p>
          <p className="mt-0.5 text-[11px] font-semibold text-slate-400">{interval.tipo_clave ?? 'Sin tipo registrado'}</p>
        </div>
      </div>
      <div className="max-h-[50svh] space-y-2.5 overflow-auto p-3.5">
        <dl className="grid grid-cols-2 gap-2">
          <div className="rounded-lg border border-navy-800 bg-navy-900/65 p-2">
            <dt className="text-[11px] font-medium text-slate-400">Desde</dt>
            <dd className="mt-0.5 text-sm font-bold tabular-nums text-slate-100">{formatDepth(interval.desde)}</dd>
          </div>
          <div className="rounded-lg border border-navy-800 bg-navy-900/65 p-2">
            <dt className="text-[11px] font-medium text-slate-400">Hasta</dt>
            <dd className="mt-0.5 text-sm font-bold tabular-nums text-slate-100">{formatDepth(interval.hasta)}</dd>
          </div>
        </dl>
        <dl className="rounded-lg border border-navy-800 bg-navy-900/65 p-2">
          <dt className="text-[11px] font-medium text-slate-400">Litología</dt>
          <dd className="mt-0.5 space-y-1 break-words text-xs font-semibold text-slate-100">
            {interval.litologias.length ? interval.litologias.map(lithology => {
              const color = interval.colores_litologias?.[lithology];
              return (
                <div key={lithology} className="flex items-start gap-1.5">
                  {color && <span aria-hidden="true" className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-sm border border-slate-500"
                    style={{ backgroundColor: color }} />}
                  <span className="min-w-0">{lithology}</span>
                </div>
              );
            }) : 'Sin litología registrada'}
          </dd>
        </dl>
      </div>
    </div>,
    document.body,
  );
}

interface AssaySelectionProps {
  selectedAssay: AssayIdentity | null;
  onSelectAssay: (assay: AssayIdentity) => void;
}

function DepthDiagram({ intervals, maxDepth, range, onZoom, selectedAssay, onSelectAssay }: AssaySelectionProps & {
  intervals: AssayInterval[];
  maxDepth: number;
  range: DepthRange | null;
  onZoom: (range: DepthRange) => void;
}) {
  const id = useId();
  const tooltipId = id + '-intervalo';
  const [pointed, setPointed] = useState<IntervalAnchor | null>(null);
  const [focused, setFocused] = useState<IntervalAnchor | null>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const active = pointed ?? focused;
  const { plotBottom, marks, ticks, lanes } = layoutBoreholeProfile(intervals, maxDepth, range ?? undefined);
  const hasVisibleSelection = marks.some(({ interval }) => isSameAssay(selectedAssay, interval));
  const laneWidth = (columnWidth - 10) / lanes;
  const columnRight = columnX + columnWidth;

  function keepTooltip() {
    window.clearTimeout(hideTimer.current);
  }

  function leaveTooltip() {
    keepTooltip();
    hideTimer.current = window.setTimeout(() => setPointed(null), 140);
  }

  useEffect(() => {
    function dismissOnScroll(event: Event) {
      if (event.target instanceof Element && event.target.closest('[role="tooltip"]')) return;
      window.clearTimeout(hideTimer.current);
      setPointed(null);
      setFocused(null);
    }
    function dismissOnEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') dismissOnScroll(event);
    }
    window.addEventListener('scroll', dismissOnScroll, true);
    window.addEventListener('resize', dismissOnScroll);
    window.addEventListener('keydown', dismissOnEscape);
    return () => {
      window.clearTimeout(hideTimer.current);
      window.removeEventListener('scroll', dismissOnScroll, true);
      window.removeEventListener('resize', dismissOnScroll);
      window.removeEventListener('keydown', dismissOnEscape);
    };
  }, []);

  return (
    <>
      <div className="overflow-x-auto overscroll-x-contain focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-500"
        role="region" aria-label="Perfil de profundidad" tabIndex={0}>
        <svg className="mx-auto block h-[clamp(19.5rem,58.5svh,31.5rem)] w-full min-w-[29rem] max-w-[46rem]"
          viewBox={'0 0 ' + plotWidth + ' ' + (plotBottom + 18)} role="group"
          aria-label="Intervalos de ensayo por profundidad" aria-describedby={id + '-desc'}>
          <desc id={id + '-desc'}>
            Perfil de {formatDepth(range?.desde ?? 0)} a {formatDepth(range?.hasta ?? maxDepth)}.
            Enfoca una banda para consultar sus profundidades y litología.
          </desc>
          <defs>
            <linearGradient id={id + '-cuerpo'}>
              <stop offset="0%" stopColor="#c9c3b7" />
              <stop offset="29%" stopColor="#f7f3e9" />
              <stop offset="73%" stopColor="#ebe6d9" />
              <stop offset="100%" stopColor="#c7c1b5" />
            </linearGradient>
            <linearGradient id={id + '-banda'}>
              <stop offset="0%" stopColor="#fff" stopOpacity="0" />
              <stop offset="34%" stopColor="#fff" stopOpacity=".29" />
              <stop offset="75%" stopColor="#fff" stopOpacity=".05" />
              <stop offset="100%" stopColor="#000" stopOpacity=".12" />
            </linearGradient>
          </defs>

          <path d={'M ' + columnX + ' ' + plotTop + ' V ' + plotBottom + ' a ' + (columnWidth / 2)
            + ' 6 0 0 0 ' + columnWidth + ' 0 V ' + plotTop + ' Z'}
            fill={'url(#' + id + '-cuerpo)'} stroke="#a39e94" />
          <ellipse cx={columnX + columnWidth / 2} cy={plotTop} rx={columnWidth / 2} ry={6}
            fill="#f7f4eb" stroke="#a39e94" />
          {!range && ticks.length > 2 && (
            <g role="group" aria-label="Tramos de profundidad sugeridos">
              {ticks.slice(0, -1).map((tick, index) => {
                const next = ticks[index + 1];
                const targetRange = { desde: tick.depth, hasta: next.depth };
                const segmentHeight = next.y - tick.y;
                return (
                  <g key={tick.depth} role="button" tabIndex={0} className="assay-depth-segment group"
                    aria-label={'Acercar de ' + formatDepth(tick.depth) + ' a ' + formatDepth(next.depth)}
                    onClick={() => onZoom(targetRange)}
                    onKeyDown={event => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onZoom(targetRange);
                      }
                    }}>
                    <rect x={9} y={tick.y + 1} width={82} height={segmentHeight - 2} rx={5}
                      className="fill-transparent group-hover:fill-sky-500/10 group-focus-visible:fill-sky-500/15" />
                  </g>
                );
              })}
            </g>
          )}
          <line x1={axisX} x2={axisX} y1={plotTop} y2={plotBottom} className="stroke-slate-500" pointerEvents="none" />
          {ticks.map(tick => (
            <g key={tick.depth} pointerEvents="none">
              <line x1={axisX - 5} x2={axisX + 5} y1={tick.y} y2={tick.y} className="stroke-slate-500" />
              <line x1={axisX + 5} x2={columnX} y1={tick.y} y2={tick.y} className="stroke-navy-800" />
              <text x={axisX - 9} y={tick.y} textAnchor="end" dominantBaseline="central"
                className="fill-slate-400 text-[12px] tabular-nums">
                {formatDepth(tick.depth)}
              </text>
            </g>
          ))}

          <g className="assay-profile-marks">
            {marks.map(({ interval, lane, startY, endY, middleY, labelY }) => {
              const trackX = columnX + 5 + lane * laneWidth;
              const trackWidth = laneWidth - Math.min(4, laneWidth / 4);
              const capX = trackX + trackWidth / 2;
              const bandHeight = Math.max(1.6, endY - startY);
              const bandStart = middleY - bandHeight / 2;
              const capHeight = Math.min(2.4, Math.max(1.4, bandHeight / 3));
              const { fill } = paletteFor(interval.tipo_clave);
              const exposed = active?.interval === interval;
              const selected = isSameAssay(selectedAssay, interval);
              const guide = labelY === null ? undefined : 'M ' + columnRight + ',' + middleY
                + ' H 218 L 236,' + labelY + ' H ' + (labelX - 6);
              const lithology = interval.litologias.join(' · ');
              const codeLabel = fitLabel(interval.codigo, 33);
              // Reserve space for the separator and the full visible code before shortening the lithology.
              const lithologyLimit = Math.floor((plotWidth - labelTextX - 25 - codeLabel.length * 8) / 7);
              return (
                <g key={JSON.stringify([interval.codigo, interval.tipo_clave, interval.desde, interval.hasta])}
                  role="button" tabIndex={0} aria-pressed={selected} className="assay-profile-mark"
                  data-active={exposed} data-muted={hasVisibleSelection && !selected}
                  aria-describedby={exposed ? tooltipId : undefined}
                  aria-label={interval.codigo + ' · ' + (interval.tipo_clave ?? 'Sin tipo') + ' · Desde '
                    + formatDepth(interval.desde) + ' hasta ' + formatDepth(interval.hasta) + ' · '
                    + (lithology || 'Sin litología registrada')}
                  onClick={() => onSelectAssay(interval)}
                  onKeyDown={event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelectAssay(interval);
                    }
                  }}
                  onPointerEnter={event => {
                    keepTooltip();
                    setPointed({ interval, x: event.clientX, y: event.clientY });
                  }} onPointerLeave={leaveTooltip}
                  onFocus={event => {
                    const bounds = event.currentTarget.getBoundingClientRect();
                    setFocused({ interval, x: bounds.right, y: bounds.top + bounds.height / 2 });
                  }} onBlur={() => setFocused(null)}>
                  {labelY !== null && (
                    <>
                      <path d={guide} fill="none" stroke="transparent" strokeWidth={9} pointerEvents="stroke" />
                      <path d={guide} fill="none" className="assay-profile-guide stroke-slate-500" />
                      <rect x={labelX - 5} y={labelY - 8} width={plotWidth - labelX} height={16} fill="transparent" />
                      <circle cx={labelX} cy={labelY} r={2.8} className={fill} />
                      <text x={labelTextX} y={labelY} dominantBaseline="central" className="font-mono">
                        <tspan className="assay-profile-code fill-slate-100 text-[13px] font-semibold">{codeLabel}</tspan>
                        {visibleLithologies(interval, lithologyLimit).map(({ lithology: name, label, color }) => (
                          <tspan key={name} dx={7} className="assay-profile-lithology fill-slate-500 text-[11px] font-medium dark:fill-slate-400">
                            {color && <tspan aria-hidden="true" fill={color} strokeWidth={0.6} className="stroke-slate-500 dark:stroke-slate-400">■</tspan>}
                            {(color ? ' ' : '· ') + label}
                          </tspan>
                        ))}
                      </text>
                    </>
                  )}
                  <rect x={trackX} y={middleY - Math.max(3.5, bandHeight / 2)} width={trackWidth}
                    height={Math.max(7, bandHeight)} fill="transparent" />
                  <g className="assay-profile-band">
                    <ellipse cx={capX} cy={bandStart + bandHeight} rx={trackWidth / 2} ry={capHeight}
                      className={fill + ' brightness-[0.86]'} />
                    <rect x={trackX} y={bandStart} width={trackWidth} height={bandHeight} className={fill} />
                    <rect x={trackX} y={bandStart} width={trackWidth} height={bandHeight} fill={'url(#' + id + '-banda)'} />
                    <ellipse cx={capX} cy={bandStart} rx={trackWidth / 2} ry={capHeight} className={fill + ' brightness-110'} />
                    <ellipse cx={capX - trackWidth / 12} cy={bandStart - capHeight / 5}
                      rx={trackWidth / 3} ry={capHeight / 3} fill="white" opacity=".29" />
                  </g>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      {active && <IntervalTooltip id={tooltipId} anchor={active} onEnter={keepTooltip} onLeave={leaveTooltip} />}
    </>
  );
}

export default function BoreholeProfile({ borehole, filter, selectedAssay, onSelectAssay }: AssaySelectionProps & {
  borehole: string;
  filter: string;
}) {
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const zoomReset = useRef<HTMLButtonElement>(null);
  const { authFetch } = useAuth();
  const [data, setData] = useState<ProfileData | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [range, setRange] = useState<DepthRange | null>(null);

  useEffect(() => {
    if (range) zoomReset.current?.focus({ preventScroll: true });
  }, [range]);

  useEffect(() => {
    const controller = new AbortController();
    void (async () => {
      try {
        const url = API_BASE + '/api/ensayos/verificar/perfil?' + new URLSearchParams({ sondaje: borehole });
        const response = await authFetch(url, { signal: controller.signal });
        if (!response.ok) throw await responseError(response, 'No se pudo cargar el perfil de profundidad.');
        const profile: ProfileData = await response.json();
        if (!controller.signal.aborted) setData(profile);
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(cause instanceof Error ? cause.message : 'No se pudo cargar el perfil de profundidad.');
        }
      }
    })();
    return () => controller.abort();
  }, [attempt, authFetch, borehole]);

  const maxDepth = data?.profundidad_total ?? null;
  const intervals = data?.intervalos.filter(interval =>
    (!filter || interval.tipo_clave === (filter.slice(1) || null)) && (!range || overlapsDepthRange(interval, range))) ?? [];
  const types = [...new Set(intervals.map(interval => interval.tipo_clave))].sort();

  return (
    <figure aria-labelledby={titleId} className="glass-panel overflow-hidden rounded-xl border border-navy-800">
      <figcaption className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-navy-800 px-4 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="shrink-0 rounded-lg bg-sky-500/10 p-2 text-sky-700 dark:text-sky-300">
            <Layers3 size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id={titleId} ref={heading} tabIndex={-1} className="font-bold text-slate-100">Distribución de ensayos</h2>
            <p className="break-words font-mono text-xs font-semibold text-slate-400">{borehole}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {types.length > 0 && (
            <ul aria-label="Tipos de ensayo del perfil" className="flex flex-wrap gap-x-3 gap-y-1.5">
              {types.map(type => (
                <li key={type ?? ''} className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                  <span className={'h-2.5 w-2.5 rounded-sm ' + paletteFor(type).bar} aria-hidden="true" />
                  {type ?? 'Sin tipo'}
                </li>
              ))}
            </ul>
          )}
          {range ? (
            <div className="flex flex-wrap items-center gap-2">
              <p role="status" className="rounded-md bg-sky-500/10 px-2 py-1 text-xs font-semibold text-sky-800 dark:text-sky-300">
                Tramo {formatDepth(range.desde)} – {formatDepth(range.hasta)}
              </p>
              <button ref={zoomReset} type="button"
                onClick={() => { setRange(null); heading.current?.focus({ preventScroll: true }); }}
                className="inline-flex items-center gap-1.5 rounded-md border border-navy-800 px-2 py-1 text-xs font-semibold text-slate-300 hover:bg-navy-850">
                <ZoomOut size={14} aria-hidden="true" /> Profundidad completa
              </button>
            </div>
          ) : maxDepth !== null && (
            <p className="flex items-center gap-1.5 text-xs text-slate-400">
              <ZoomIn size={14} aria-hidden="true" /> Selecciona un tramo en la escala izquierda
            </p>
          )}
        </div>
      </figcaption>
      {error ? (
        <div className="flex flex-wrap items-center justify-center gap-3 px-4 py-9">
          <p role="alert" className="text-sm text-slate-300">{error}</p>
          <button type="button" onClick={() => { setError(''); setAttempt(value => value + 1); }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-navy-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-navy-850">
            <RotateCcw size={14} aria-hidden="true" /> Volver a intentar
          </button>
        </div>
      ) : !data ? (
        <p role="status" className="flex items-center justify-center gap-2 px-4 py-9 text-sm text-slate-400">
          <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" /> Cargando perfil…
        </p>
      ) : (
        <>
          {intervals.length === 0 && (
            <p role="status" className="px-4 py-5 text-center text-sm text-slate-400">
              {range ? 'No hay ensayos visibles en este tramo.'
                : filter ? 'No hay intervalos para el tipo de ensayo seleccionado.' : 'No hay ensayos con un intervalo de profundidad válido.'}
            </p>
          )}
          {maxDepth !== null && (
            <DepthDiagram key={JSON.stringify([filter, range])} intervals={intervals} maxDepth={maxDepth}
              range={range} onZoom={setRange} selectedAssay={selectedAssay} onSelectAssay={onSelectAssay} />
          )}
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-navy-800 bg-navy-900/50 px-4 py-2.5 sm:px-5">
            <p className="text-xs font-semibold text-slate-300">Profundidad total graficada</p>
            <p className="text-base font-bold tabular-nums text-slate-100">{maxDepth === null ? '—' : formatDepth(maxDepth)}</p>
          </div>
        </>
      )}
    </figure>
  );
}
