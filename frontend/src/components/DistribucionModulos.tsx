import { ListFilter } from 'lucide-react';
import { AssayTypeCards, SummaryProjectSelect } from './AssaySummaryControls';
import { useAssaySummary, type SummaryProject } from '../features/assaySummary/useAssaySummary';

interface DistribucionModulosProps {
  onNavigateTab: (tabName: string) => void;
  apiBase?: string;
  project: SummaryProject;
  onProjectChange: (project: SummaryProject) => void;
}

export default function DistribucionModulos({
  onNavigateTab,
  apiBase = '',
  project,
  onProjectChange,
}: DistribucionModulosProps) {
  const { summary, loading } = useAssaySummary(apiBase, project);

  return (
    <div className="view-dashboard animate-fade-in space-y-5 text-left">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="shrink-0 rounded-lg border border-sky-500/30 bg-sky-500/10 p-2.5 text-sky-700 dark:text-sky-300">
            <ListFilter size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl font-black tracking-wide text-slate-100">Distribución de ensayos por tipo</h2>
            <p role="status" className="mt-1 text-sm text-slate-400">
              {loading ? 'Cargando distribución…'
                : summary ? summary.total_ensayos.toLocaleString('es-PE') + ' ensayos en total'
                  : 'No se pudo cargar la distribución.'}
            </p>
          </div>
        </div>
        <SummaryProjectSelect project={project} onChange={onProjectChange} />
      </header>

      <AssayTypeCards
        totals={summary?.por_tipo}
        total={summary?.total_ensayos}
        onNavigateTab={onNavigateTab}
        detailed
      />
    </div>
  );
}
