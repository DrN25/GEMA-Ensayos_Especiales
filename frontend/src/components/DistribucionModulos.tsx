import { ListFilter } from 'lucide-react';
import { AssayTypeCards, SummaryFilterControls } from './AssaySummaryControls';
import { useAssaySummary, type SummaryFilters } from '../features/assaySummary/useAssaySummary';

interface DistribucionModulosProps {
  onNavigateTab: (tabName: string) => void;
  apiBase?: string;
  filters: SummaryFilters;
}

export default function DistribucionModulos({
  onNavigateTab,
  apiBase = '',
  filters,
}: DistribucionModulosProps) {
  const { summary, campaigns, loading } = useAssaySummary(apiBase, filters.project, filters.campaign);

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
        <SummaryFilterControls {...filters} campaigns={campaigns} />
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
