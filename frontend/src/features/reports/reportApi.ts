import { useCallback } from 'react';
import { API_BASE, responseError, useAuth } from '../../auth/AuthContext';
import { downloadReport } from './downloadReport';
import { embedReportPhotos } from './reportPhotos';

export interface ReportAssaySelection {
  codigo_muestra: string;
  sondaje?: string;
  tipo_clave?: string;
}

export type ReportDocument = {
  id_reporte: number;
  codigo_muestra: string;
  codigo_reporte: string;
  fecha_reporte: string;
  html: string;
  sigla_ensayo: string;
};

export function formatReportDate(iso: string) {
  return iso.split('-').reverse().join('/');
}

export function reportSelectionParams({ codigo_muestra, sondaje, tipo_clave }: ReportAssaySelection) {
  const params = new URLSearchParams({ codigo_muestra });
  if (sondaje) params.set('sondaje', sondaje);
  if (tipo_clave) params.set('tipo_clave', tipo_clave);
  return params;
}

export const reportSecondaryClass = 'inline-flex items-center justify-center gap-2 rounded-xl border border-navy-800 bg-navy-950 px-4 py-2.5 text-sm font-semibold hover:bg-navy-900 disabled:opacity-50';

export function reportError(error: unknown) {
  return error instanceof Error ? error.message : 'No se pudo completar la operación.';
}

export function useReportApi() {
  const { authFetch } = useAuth();
  const request = useCallback(async <T,>(path: string, options?: RequestInit): Promise<T> => {
    const response = await authFetch(API_BASE + '/api/reportes' + path, options);
    if (!response.ok) throw await responseError(response, 'No se pudo completar la operación. Revisa los campos del reporte.');
    return response.json();
  }, [authFetch]);

  const loadPhoto = useCallback(async (path: string) => {
    const response = await authFetch(API_BASE + path);
    if (!response.ok) throw await responseError(response, 'No se pudo recuperar la fotografía del reporte.');
    return response;
  }, [authFetch]);

  async function download(id: number) {
    const result = await request<ReportDocument>('/' + id);
    await downloadReport(await embedReportPhotos(result.html, loadPhoto), result.codigo_reporte, result.codigo_muestra, result.sigla_ensayo);
  }

  return { request, loadPhoto, download };
}

