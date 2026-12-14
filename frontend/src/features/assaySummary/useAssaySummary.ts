import { useEffect, useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import type { AssayCount, StackedAssayCount } from '../../components/DashboardDistributions';

export const summaryProjects = [
  { value: '', label: 'Todos' },
  { value: 'ferro', label: 'Ferrobamba' },
  { value: 'chalco', label: 'Chalcobamba' },
  { value: 'charcas', label: 'Charcas' },
] as const;

export type SummaryProject = typeof summaryProjects[number]['value'];

interface SummaryData {
  total_ensayos: number;
  por_tipo: AssayCount[];
  por_campana: StackedAssayCount[];
  por_laboratorio: StackedAssayCount[];
  recent: Record<string, any>[];
}

export function useAssaySummary(apiBase: string, project: SummaryProject) {
  const { authFetch } = useAuth();
  const [result, setResult] = useState<{ url: string; data: SummaryData | null } | null>(null);
  const [recent, setRecent] = useState<SummaryData['recent']>([]);
  const query = project ? '?' + new URLSearchParams({ proyecto: project }) : '';
  const url = apiBase + '/api/ensayos/resumen' + query;

  useEffect(() => {
    const request = new AbortController();
    authFetch(url, { signal: request.signal })
      .then(response => {
        if (!response.ok) throw new Error('No se pudo cargar el resumen de ensayos.');
        return response.json() as Promise<SummaryData>;
      })
      .then(data => {
        if (request.signal.aborted) return;
        setResult({ url, data });
        setRecent(data.recent);
      })
      .catch(error => {
        if (request.signal.aborted) return;
        console.warn('No se pudo cargar el resumen de ensayos.', error);
        setResult({ url, data: null });
      });
    return () => request.abort();
  }, [authFetch, url]);

  const current = result?.url === url ? result : null;
  return { summary: current?.data ?? null, loading: current === null, recent };
}
