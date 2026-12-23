import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Activity, Check, ChevronDown, ChevronRight, Compass, FlaskConical, Scale, Scissors, TrendingUp } from 'lucide-react';
import { assayTypes } from '../config/registrationFormats';
import { summaryAssayPalette } from '../config/summaryAssayPalette';
import { summaryProjects, type SummaryFilters } from '../features/assaySummary/useAssaySummary';
import type { AssayCount } from './DashboardDistributions';

const assayCards = [
  {
    id: 'ucs', assay: 'UCS', label: 'Compresión uniaxial', icon: FlaskConical,
    detail: 'Diámetro del testigo, carga de rotura y resistencia a compresión.',
  },
  {
    id: 'elasticas', assay: 'CE', label: assayTypes.CE, icon: Activity, short: 'Young / Poisson',
    detail: 'Módulo de Young y relación de Poisson.',
  },
  {
    id: 'traccion', assay: 'TI', label: assayTypes.TI, icon: TrendingUp, short: 'Brasileño',
    detail: 'Carga de rotura y resistencia a tracción del ensayo brasileño.',
  },
  {
    id: 'corte', assay: 'CD', label: assayTypes.CD, icon: Scissors, short: 'Discontinuidades',
    detail: 'Esfuerzos normal y cortante, cohesión y ángulo de fricción.',
  },
  {
    id: 'triaxial', assay: 'TX', label: assayTypes.TX, icon: Compass, short: 'Hoek-Brown',
    detail: 'Esfuerzo de confinamiento, esfuerzo máximo y parámetros de resistencia.',
  },
  {
    id: 'propiedades', assay: 'PF', label: 'Propiedades Físicas', icon: Scale,
    detail: 'Peso unitario geométrico de la muestra.',
  },
] as const;

function SummaryFilterSelect<Value extends string>({ label, accessibleLabel, value, options, onChange }: {
  label: string;
  accessibleLabel?: string;
  value: Value;
  options: readonly { value: Value; label: string }[];
  onChange: (value: Value) => void;
}) {
  const listId = useId();
  const container = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState<Value>(value);
  const selected = options.find(option => option.value === value);
  const activeIndex = Math.max(0, options.findIndex(option => option.value === highlighted));
  const activeId = open ? listId + '-' + activeIndex : undefined;

  useEffect(() => {
    if (!open) return;
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [open]);

  useEffect(() => {
    const menu = list.current;
    const option = menu?.children[activeIndex];
    if (!open || !menu || !(option instanceof HTMLElement)) return;
    const top = option.offsetTop;
    const bottom = top + option.offsetHeight;
    if (top < menu.scrollTop) menu.scrollTop = top;
    if (bottom > menu.scrollTop + menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight;
  }, [open, activeIndex]);

  function openList() {
    setHighlighted(value);
    setOpen(true);
  }

  function select(next: Value) {
    setOpen(false);
    onChange(next);
  }

  function handleKey(event: KeyboardEvent<HTMLButtonElement>) {
    switch (event.key) {
      case 'Escape':
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        break;
      case 'ArrowDown':
      case 'ArrowUp': {
        event.preventDefault();
        if (!open) {
          openList();
          break;
        }
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setHighlighted(options[Math.max(0, Math.min(options.length - 1, activeIndex + step))].value);
        break;
      }
      case 'Home':
      case 'End':
        if (open) {
          event.preventDefault();
          setHighlighted(options[event.key === 'Home' ? 0 : options.length - 1].value);
        }
        break;
      case 'Enter':
      case ' ':
        if (open) {
          event.preventDefault();
          select(options[activeIndex].value);
        }
        break;
    }
  }

  return (
    <div ref={container} className="flex items-center gap-2 text-xs font-semibold"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
      <span className="text-slate-300" aria-hidden="true">{label}</span>
      <div className="relative">
        <button type="button" role="combobox" aria-label={accessibleLabel ?? label}
          aria-expanded={open} aria-controls={open ? listId : undefined} aria-activedescendant={activeId}
          aria-describedby={listId + '-value'}
          onClick={() => open ? setOpen(false) : openList()} onKeyDown={handleKey}
          title={selected?.label}
          className="flex h-8 w-32 items-center justify-between gap-1.5 rounded-lg border border-navy-800 bg-navy-900 px-2.5 text-left text-slate-100 shadow-sm outline-none hover:border-sky-500/60 focus-visible:ring-2 focus-visible:ring-sky-500/60 aria-expanded:border-sky-500/70 motion-safe:transition-colors">
          <span id={listId + '-value'} className="truncate">{selected?.label}</span>
          <ChevronDown size={13} aria-hidden="true"
            className={'shrink-0 text-slate-400 motion-safe:transition-transform ' + (open ? 'rotate-180' : '')} />
        </button>
        {open && (
          <ul ref={list} id={listId} role="listbox" aria-label={accessibleLabel ?? label}
            className="summary-filter-menu absolute right-0 top-full z-30 mt-1.5 max-h-56 w-max min-w-full max-w-56 overflow-y-auto overscroll-contain rounded-xl border border-navy-800 bg-navy-950 p-1 text-left shadow-xl">
            {options.map((option, index) => (
              <li key={option.value} id={listId + '-' + index} role="option" aria-selected={option.value === value}
                className={'flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-slate-100 motion-safe:transition-colors ' +
                  (index === activeIndex ? 'bg-sky-500/15 ' : '') +
                  (option.value === value ? 'font-bold text-sky-700 dark:text-sky-300' : '')}
                onMouseEnter={() => setHighlighted(option.value)}
                onMouseDown={event => event.preventDefault()}
                onClick={() => select(option.value)}>
                <span className="min-w-0 break-words">{option.label}</span>
                {option.value === value && <Check size={13} className="shrink-0 text-sky-600 dark:text-sky-300" aria-hidden="true" />}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function SummaryFilterControls({ project, campaign, onProjectChange, onCampaignChange, campaigns }:
SummaryFilters & { campaigns: string[] }) {
  const years = campaigns.includes(campaign) || !campaign ? campaigns : [...campaigns, campaign];
  const yearOptions = [{ value: '', label: 'Todos' },
    ...[...years].sort((a, b) => b.localeCompare(a, 'es', { numeric: true })).map(value => ({ value, label: value }))];
  return (
    <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-x-4 gap-y-2">
      <SummaryFilterSelect label="Proyecto" value={project} options={summaryProjects} onChange={onProjectChange} />
      <SummaryFilterSelect label="Año" accessibleLabel="Año de campaña de perforación"
        value={campaign} options={yearOptions} onChange={onCampaignChange} />
    </div>
  );
}

export function AssayTypeCards({ totals, total, onNavigateTab, detailed = false }: {
  totals?: AssayCount[];
  total?: number;
  onNavigateTab: (tabName: string) => void;
  detailed?: boolean;
}) {
  const counts = new Map(totals?.map(entry => [entry.etiqueta, entry.ensayos]));

  return (
    <div className={detailed ? 'grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3' : 'grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6'}>
      {assayCards.map(item => {
        const { icon: Icon, label, assay, id } = item;
        const palette = summaryAssayPalette[assay];
        const count = counts.get(assay) ?? 0;
        const share = total ? Math.round(count / total * 100) : 0;
        const canNavigate = detailed || assay !== 'PF';
        const Card = canNavigate ? 'button' : 'article';
        const hasData = total !== undefined;

        return (
          <Card
            key={id}
            {...(canNavigate ? { type: 'button' as const, onClick: () => onNavigateTab(id) } : {})}
            className={'glass-panel group flex flex-col justify-between border border-navy-800 bg-navy-950/25 text-left '
              + (detailed ? 'min-h-56 gap-4 rounded-2xl p-5 ' : 'min-h-36 gap-2 rounded-xl p-4 ')
              + (canNavigate ? 'cursor-pointer transition-all hover:border-sky-500/40 hover:bg-navy-900/30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-600 active:scale-[0.98]' : '')}
          >
            <span className="flex w-full items-center justify-between gap-2">
              <span className={'inline-flex shrink-0 items-center gap-1.5 rounded-lg font-extrabold '
                + (detailed ? 'px-2.5 py-2 text-sm ' : 'px-2 py-1.5 text-xs ') + palette.badge}>
                <Icon size={detailed ? 18 : 15} aria-hidden="true" /> {assay}
              </span>
              <span className={'font-mono font-bold text-slate-400 ' + (detailed ? 'text-sm' : 'text-xs')}
                title="Porcentaje de ensayos del total">
                {hasData ? share + '%' : '—'}
              </span>
            </span>

            <span className="block">
              <span className={'block font-mono font-black leading-tight text-slate-100 ' + (detailed ? 'text-3xl' : 'text-2xl')}>
                {hasData ? count.toLocaleString('es-PE') : '—'}
              </span>
              <span className={'mt-1 block font-bold leading-snug text-slate-200 ' + (detailed ? 'text-base' : 'text-[13px] sm:text-sm')}>
                {label}
              </span>
              {detailed ? (
                <span className="mt-1 block text-xs leading-relaxed text-slate-400">{item.detail}</span>
              ) : 'short' in item && (
                <span className="mt-0.5 block text-[10px] text-slate-400">{item.short}</span>
              )}
            </span>

            <span className="block w-full">
              <span className="block h-1.5 w-full overflow-hidden rounded-full bg-navy-900" aria-hidden="true">
                <span className={'block h-full rounded-full transition-all duration-500 ' + palette.bar}
                  style={{ width: Math.min(100, share) + '%' }} />
              </span>
              {detailed && (
                <span className="mt-3 flex items-center justify-between border-t border-navy-800 pt-3 text-xs font-semibold text-slate-400">
                  Ver grilla
                  <ChevronRight size={15} className="text-sky-700 transition-transform group-hover:translate-x-0.5 dark:text-sky-300"
                    aria-hidden="true" />
                </span>
              )}
            </span>
          </Card>
        );
      })}
    </div>
  );
}
