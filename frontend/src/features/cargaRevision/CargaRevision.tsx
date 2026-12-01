import { useEffect, useState } from 'react';
import {
  CheckCircle2, ClipboardCheck, Download, LoaderCircle,
} from 'lucide-react';
import { API_BASE, responseError, useAuth } from '../../auth/AuthContext';
import { authPrimaryClass } from '../../auth/AuthFields';
import ReviewAssistant, { type Project } from './ReviewAssistant';

const endpoint = API_BASE + '/api/carga-revision';
const storageKey = 'gema.carga-revision.activa';
const number = new Intl.NumberFormat('es-PE');
const clock = new Intl.DateTimeFormat('es-PE', { hour: 'numeric', minute: '2-digit' });
type Control = {
  id: string;
  category: string;
  title: string;
  criterion: string;
  unit: string;
  alerts: number;
  warnings: number;
  findings: number;
  pending: number;
  status: string;
};
type Summary = {
  project_name: string;
  rows: number;
  assays: number;
  affected_rows: number;
  alerts: number;
  warnings: number;
  findings: number;
  controls: Control[];
};
type Phase = 'recibiendo' | 'validando' | 'agrupando' | 'generando' | 'listo' | 'error';
type Job = {
  id: string;
  project: Project;
  filename: string;
  phase: Phase;
  processed: number;
  summary: Summary | null;
  expires_at: string | null;
  download_filename: string | null;
  error: string | null;
};

const phases = {
  recibiendo: 'Recibiendo el archivo…',
  validando: 'Verificando el proyecto y evaluando las filas…',
  agrupando: 'Revisando ensayos con varias etapas…',
  generando: 'Generando el Excel de resultados…',
};
const secondary = 'inline-flex items-center gap-2 rounded-lg border border-navy-800 bg-navy-900 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-navy-850 disabled:opacity-50';
const errorClass = 'rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-400/40 dark:bg-navy-900 dark:text-rose-200';

function running(job: Job | null): job is Job & { phase: keyof typeof phases } {
  return job !== null && job.phase !== 'listo' && job.phase !== 'error';
}

function remember(id: string | null) {
  if (id) sessionStorage.setItem(storageKey, id);
  else sessionStorage.removeItem(storageKey);
}

function SummaryPanel({ summary }: { summary: Summary }) {
  const [onlyFindings, setOnlyFindings] = useState(false);
  const cards = [
    ['Filas revisadas', summary.rows], ['Ensayos identificados', summary.assays],
    ['Filas afectadas', summary.affected_rows], ['Hallazgos', summary.findings], ['Alertas', summary.alerts], ['Advertencias', summary.warnings],
  ] as const;
  const controls = onlyFindings ? summary.controls.filter(control => control.findings > 0) : summary.controls;
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-6">
        {cards.map(([title, value]) => (
          <div className="rounded-lg border border-navy-800 bg-navy-900 p-3" key={title}>
            <dt className="text-xs font-semibold text-slate-400">{title}</dt>
            <dd className="mt-1 text-xl font-black tabular-nums">{number.format(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bold">Controles evaluados</h3>
        <label className="flex items-center gap-2 text-sm text-slate-300">
          <input type="checkbox" className="accent-sky-600" checked={onlyFindings}
            onChange={event => setOnlyFindings(event.target.checked)} />
          Solo controles con hallazgos
        </label>
      </div>
      <div className="overflow-auto rounded-lg border border-navy-800">
        <table className="w-full min-w-[48rem] text-left text-sm" aria-label="Controles de la revisión">
          <thead className="bg-navy-900 text-slate-300">
            <tr>
              {['Control', 'Unidad', 'Alertas', 'Advertencias', 'No evaluables', 'Estado'].map(title =>
                <th scope="col" className="px-3 py-2" key={title}>{title}</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-navy-800">
            {controls.map(control => (
              <tr key={control.id}>
                <th scope="row" className="px-3 py-2 font-semibold" title={control.criterion}>
                  <span className="mr-2 text-xs text-slate-400">{control.id}</span>{control.title}
                </th>
                <td className="px-3 py-2">{control.unit}</td>
                <td className="px-3 py-2 tabular-nums">{number.format(control.alerts)}</td>
                <td className="px-3 py-2 tabular-nums">{number.format(control.warnings)}</td>
                <td className="px-3 py-2 tabular-nums">{number.format(control.pending)}</td>
                <td className="px-3 py-2">
                  <span className={control.findings ? 'font-semibold text-amber-800 dark:text-amber-300' : 'text-slate-400'}>
                    {control.status}
                  </span>
                </td>
              </tr>
            ))}
            {controls.length === 0 && <tr><td colSpan={6} className="p-4">La revisión terminó sin alertas ni advertencias.</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function CargaRevision() {
  const { authFetch } = useAuth();
  const [jobId, setJobId] = useState<string | null>(() => sessionStorage.getItem(storageKey));
  const [job, setJob] = useState<Job | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    if (!jobId) return;
    const controller = new AbortController();
    let timer: number;
    async function poll() {
      try {
        const response = await authFetch(endpoint + '/' + jobId, { signal: controller.signal, cache: 'no-store' });
        if (controller.signal.aborted) return;
        if (response.status === 404) {
          remember(null);
          setJobId(null);
          setJob(null);
          setError('La revisión temporal ya no está disponible. Puedes cargar el archivo nuevamente.');
          return;
        }
        if (!response.ok) throw await responseError(response, 'No se pudo consultar la revisión.');
        const current: Job = await response.json();
        if (controller.signal.aborted) return;
        setJob(current);
        setPollError('');
        if (running(current)) timer = window.setTimeout(poll, 1500);
      } catch {
        if (controller.signal.aborted) return;
        setPollError('No se pudo consultar el estado. Se volverá a intentar.');
        timer = window.setTimeout(poll, 4000);
      }
    }
    void poll();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [authFetch, jobId]);

  const expiration = job?.expires_at;
  useEffect(() => {
    if (!expiration) return;
    const delay = Date.parse(expiration) - Date.now();
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [expiration]);

  async function submit(project: Project, file: File) {
    setError('');
    setExpired(false);
    setPollError('');
    const body = new FormData();
    body.append('proyecto', project);
    body.append('file', file);
    const response = await authFetch(endpoint, { method: 'POST', body });
    if (!response.ok) throw await responseError(response, 'No se pudo iniciar la revisión.');
    const current: Job = await response.json();
    remember(current.id);
    setJob(current);
    setJobId(current.id);
  }


  async function download() {
    if (!job || expired || downloading) return;
    setDownloading(true);
    setError('');
    try {
      const response = await authFetch(endpoint + '/' + job.id + '/excel', { cache: 'no-store' });
      if (response.status === 404) setExpired(true);
      if (!response.ok) throw await responseError(response, 'No se pudo descargar el Excel.');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = job.download_filename ?? 'Revision_Ensayos.xlsx';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo descargar el Excel.');
    } finally {
      setDownloading(false);
    }
  }

  async function reset() {
    if (!jobId || resetting) return;
    setResetting(true);
    setError('');
    try {
      const response = await authFetch(endpoint + '/' + jobId, { method: 'DELETE' });
      if (!response.ok && response.status !== 404) throw await responseError(response, 'No se pudo cerrar la revisión.');
      remember(null);
      setJobId(null);
      setJob(null);
      setExpired(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo cerrar la revisión.');
    } finally {
      setResetting(false);
    }
  }

  return (
    <section className="mx-auto max-w-6xl space-y-5 text-slate-100">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">
          <ClipboardCheck size={22} aria-hidden="true" />
        </span>
        <h1 className="text-xl font-black">Carga para Revisión</h1>
      </div>

      {error && <p role="alert" className={errorClass}>{error}</p>}

      {!jobId && <ReviewAssistant onStart={submit} />}

      {jobId && (!job || running(job)) && (
        <div role="status" className="carga-enter space-y-4 rounded-2xl border border-navy-800 bg-navy-950 p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">
              <LoaderCircle className="motion-safe:animate-spin" size={19} aria-hidden="true" />
            </span>
            <div>
              <p className="font-bold">{running(job) ? phases[job.phase] : 'Consultando la revisión…'}</p>
              {job && job.processed > 0 && <p className="text-sm text-slate-400">{number.format(job.processed)} filas leídas</p>}
              {pollError && <p className="text-sm text-slate-400">{pollError}</p>}
            </div>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-navy-900" aria-hidden="true">
            <div className="carga-progress h-full bg-sky-600 dark:bg-sky-400" />
          </div>
        </div>
      )}


      {job?.phase === 'error' && (
        <div className="space-y-3 rounded-xl border border-navy-800 bg-navy-950 p-4 sm:p-5">
          <p role="alert" className={errorClass}>{job.error || 'No se pudo completar la revisión.'}</p>
          <button type="button" className={secondary} disabled={resetting} onClick={() => void reset()}>Nueva revisión</button>
        </div>
      )}

      {job?.phase === 'listo' && job.summary && (
        <div className="carga-enter space-y-4 rounded-xl border border-navy-800 bg-navy-950 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 font-bold">
                <CheckCircle2 size={20} className="text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                Revisión completada · {job.summary.project_name}
              </h2>
              <p className="mt-1 break-words text-sm text-slate-400">{job.filename}</p>
              <p className="text-sm text-slate-400">
                {expired ? 'El plazo de descarga terminó.' : expiration ? 'Descarga disponible hasta las ' + clock.format(new Date(expiration)) + '.' : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={secondary} disabled={resetting || downloading} onClick={() => void reset()}>Nueva revisión</button>
              <button type="button" className={authPrimaryClass} disabled={expired || downloading || resetting} onClick={() => void download()}>
                {downloading ? <LoaderCircle className="motion-safe:animate-spin" size={16} aria-hidden="true" /> : <Download size={16} aria-hidden="true" />}
                Descargar Excel
              </button>
            </div>
          </div>
          <SummaryPanel summary={job.summary} />
        </div>
      )}
    </section>
  );
}
