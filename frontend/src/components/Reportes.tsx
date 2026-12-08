import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, FilePlus, FileText, History, Search } from 'lucide-react';
import { authFilledInputClass, authPrimaryClass } from '../auth/AuthFields';
import ReportAssayPicker from '../features/reports/ReportAssayPicker';
import type { ReportAssayMatch } from '../features/reports/ReportAssayPicker';
import ReportEmissionForm from '../features/reports/ReportEmissionForm';
import { formatReportDate, reportError, reportSecondaryClass as secondary, useReportApi } from '../features/reports/reportApi';
import type { ReportDocument } from '../features/reports/reportApi';

const historyColumns = ['Código de Reporte', 'Código de muestra', 'Tipo de ensayo', 'Sondaje', 'Fecha de Reporte', 'Emitido por', 'PDF'];

type HistoryItem = Pick<ReportDocument, 'id_reporte' | 'codigo_muestra' | 'codigo_reporte' | 'fecha_reporte'> & {
  usuario_emisor: string; tipo_ensayo: string | null; sondaje: string | null;
};
type ReportHistory = { items: HistoryItem[]; hay_mas: boolean };

export default function Reportes() {
  const { request, download: downloadPdf } = useReportApi();
  const [tab, setTab] = useState<'new' | 'history'>('new');
  const [selection, setSelection] = useState<{ match: ReportAssayMatch; revision: number } | null>(null);
  const [formPending, setFormPending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [historyInput, setHistoryInput] = useState('');
  const [historyFilter, setHistoryFilter] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyResult, setHistoryResult] = useState<{ query: string; data?: ReportHistory; error?: string }>();
  const [downloadError, setDownloadError] = useState('');
  const selectedCode = selection?.match.codigo_muestra ?? null;
  const availability = selection?.match.estado_plantilla;
  const historyQuery = new URLSearchParams({ q: historyFilter, page: String(historyPage) }).toString();
  const currentHistory = historyResult?.query === historyQuery ? historyResult : undefined;
  const history = currentHistory?.data;
  const historyError = currentHistory?.error;

  useEffect(() => {
    if (tab !== 'history') return;
    const controller = new AbortController();
    void request<ReportHistory>('?' + historyQuery, { signal: controller.signal }).then(data => {
      if (!controller.signal.aborted) setHistoryResult({ query: historyQuery, data });
    }).catch(error => {
      if (!controller.signal.aborted) setHistoryResult({ query: historyQuery, error: reportError(error) });
    });
    return () => controller.abort();
  }, [request, tab, historyQuery]);

  async function download(id: number) {
    if (busy) return;
    setBusy(true);
    setDownloadError('');
    try {
      await downloadPdf(id);
    } catch (failure) {
      setDownloadError(reportError(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 text-slate-100">
      <h1 className="flex items-center gap-2 text-xl font-black"><FileText size={22} className="text-sky-600" aria-hidden="true" /> Reportes de ensayos</h1>
      <div aria-label="Vistas de reportes" className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={tab === 'new'} disabled={busy || formPending} onClick={() => setTab('new')} className={tab === 'new' ? authPrimaryClass : secondary}>
          <FilePlus size={16} aria-hidden="true" /> Nuevo reporte
        </button>
        <button type="button" aria-pressed={tab === 'history'} disabled={busy || formPending} onClick={() => { setDownloadError(''); setTab('history'); }} className={tab === 'history' ? authPrimaryClass : secondary}>
          <History size={16} aria-hidden="true" /> Historial
        </button>
      </div>
      <div hidden={tab !== 'new'} className="space-y-4">
        <div className="rounded-xl border border-navy-800 bg-navy-950 p-4">
          <ReportAssayPicker disabled={formPending} selectedCode={selectedCode}
            onSelect={match => setSelection(current => ({ match, revision: (current?.revision ?? 0) + 1 }))} />
        </div>
        {availability === 'pendiente' && (
          <p role="status" className="text-sm text-slate-400">Este tipo de ensayo todavía no tiene plantilla para emitir reportes.</p>
        )}
        {availability === 'revisar' && (
          <p role="status" className="text-sm text-slate-400">Revisa el tipo de ensayo y el sondaje de este código en el Registro Maestro antes de emitir.</p>
        )}
        {selection && availability === 'disponible' && (
          <ReportEmissionForm key={selection.revision} selection={{ codigo_muestra: selection.match.codigo_muestra }}
            onPendingChange={setFormPending} />
        )}
      </div>
      {tab === 'history' && (
        <div className="space-y-3 rounded-xl border border-navy-800 bg-navy-950 p-4">
          <form onSubmit={event => { event.preventDefault(); setHistoryPage(1); setHistoryFilter(historyInput.trim()); }} className="flex flex-wrap gap-2">
            <input aria-label="Filtrar historial" placeholder="Código de reporte o de muestra" maxLength={150} value={historyInput}
              onChange={event => setHistoryInput(event.target.value)} className={authFilledInputClass + ' sm:max-w-md'} />
            <button type="submit" disabled={busy} className={secondary}><Search size={16} aria-hidden="true" /> Buscar</button>
          </form>
          {downloadError && <p role="alert" className="text-sm text-rose-800 dark:text-rose-200">{downloadError}</p>}
          {historyError && <p role="alert" className="text-sm text-rose-800 dark:text-rose-200">{historyError}</p>}
          {!history && !historyError && <p role="status" className="text-sm text-slate-400">Cargando historial…</p>}
          {history && (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-navy-900"><tr>{historyColumns.map(label => <th key={label} scope="col" className="px-3 py-2">{label}</th>)}</tr></thead>
                  <tbody className="divide-y divide-navy-800">
                    {history.items.map(item => (
                      <tr key={item.id_reporte}>
                        <td className="px-3 py-2 font-semibold">{item.codigo_reporte}</td><td className="px-3 py-2">{item.codigo_muestra}</td>
                        <td className="px-3 py-2">{item.tipo_ensayo || '—'}</td>
                        <td className="px-3 py-2">{item.sondaje || '—'}</td>
                        <td className="px-3 py-2">{formatReportDate(item.fecha_reporte)}</td><td className="px-3 py-2">{item.usuario_emisor}</td>
                        <td className="px-3 py-2"><button type="button" disabled={busy} onClick={() => void download(item.id_reporte)} className={secondary}><Download size={15} aria-hidden="true" /> Descargar</button></td>
                      </tr>
                    ))}
                    {!history.items.length && <tr><td colSpan={historyColumns.length} className="px-3 py-3 text-slate-400">No hay reportes para mostrar.</td></tr>}
                  </tbody>
                </table>
              </div>
              {(historyPage > 1 || history.hay_mas) && (
                <div className="flex gap-2">
                  <button type="button" disabled={historyPage === 1 || busy} onClick={() => setHistoryPage(page => page - 1)} className={secondary}><ChevronLeft size={16} aria-hidden="true" /> Anterior</button>
                  <button type="button" disabled={!history.hay_mas || busy} onClick={() => setHistoryPage(page => page + 1)} className={secondary}>Siguiente <ChevronRight size={16} aria-hidden="true" /></button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
}
