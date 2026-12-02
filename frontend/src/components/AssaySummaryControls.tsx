import { Activity, ChevronRight, Compass, FlaskConical, Scale, Scissors, TrendingUp } from 'lucide-react';
import { authFilledInputClass } from '../auth/AuthFields';
import { assayTypes } from '../config/registrationFormats';
import { summaryAssayPalette } from '../config/summaryAssayPalette';
import { summaryProjects, type SummaryProject } from '../features/assaySummary/useAssaySummary';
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

export function SummaryProjectSelect({ project, onChange }: {
  project: SummaryProject;
  onChange: (project: SummaryProject) => void;
}) {
  return (
    <label className="ml-auto flex items-center gap-2 text-sm font-semibold text-slate-300">
      <span>Proyecto</span>
      <select className={authFilledInputClass + ' min-w-32 font-semibold'} value={project}
        onChange={event => onChange(event.target.value as SummaryProject)}>
        {summaryProjects.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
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
