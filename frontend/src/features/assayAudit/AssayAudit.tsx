import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, ClipboardCheck, Database, FlaskConical, ListChecks, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react';
import { API_BASE, responseError, useAuth } from '../../auth/AuthContext';
import { authFilledInputClass, authPrimaryClass } from '../../auth/AuthFields';
import AuditCharts from './AuditCharts';
import { type AuditControlStatus as Status } from './auditChartData';

const url = API_BASE + '/api/auditoria-ensayos';
const numeric = new Intl.NumberFormat('es-PE');
const dateTime = new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Lima' });
const panel = 'rounded-2xl border border-navy-800 bg-navy-950 shadow-sm';
const secondary = 'inline-flex items-center justify-center gap-1.5 rounded-lg border border-navy-800 bg-navy-900 px-3 py-2 text-sm font-semibold hover:bg-navy-850 disabled:opacity-50';

type Control = {
  id: string; numero: number; categoria: string; titulo: string; descripcion: string; unidad: 'Corrida' | 'Ensayo';
  estado: Status; hallazgos: number; pendientes: number; evaluados: number;
};
type Result = {
  id: string; version: string; fin: string; ensayos_totales: number; corridas_evaluadas: number;
  requiere_actualizacion?: boolean;
  controles_tecnicos: number; controles_conformes: number; controles_con_hallazgos: number; controles: Control[];
};
type Execution = { id: string; estado: 'ejecutando' | 'fallido' };
type AuditState = { resultado: Result | null; ejecucion: Execution | null };
type Detail = {
  id: number; codigo: string; sondaje: string; laboratorio: string; anio: number | null; tipo: string;
  estado: 'Revisar' | 'Pendiente' | 'Referencia'; valores: Record<string, unknown>; nota: string;
  corridas: { idd: number; codigo: string }[];
};
type DetailPage = { total: number; pagina: number; limite: number; items: Detail[] };

const tones: Record<Status | 'Referencia', string> = {
  Conforme: 'bg-emerald-100 text-emerald-900 dark:bg-emerald-500/15 dark:text-emerald-200',
  Revisar: 'bg-rose-100 text-rose-900 dark:bg-rose-500/15 dark:text-rose-200',
  Pendiente: 'bg-amber-100 text-amber-950 dark:bg-amber-500/15 dark:text-amber-200',
  'No aplica': 'bg-slate-200 text-slate-800 dark:bg-slate-500/20 dark:text-slate-200',
  Referencia: 'bg-sky-100 text-sky-900 dark:bg-sky-500/15 dark:text-sky-200',
};
const cards = [
  { key: 'ensayos_totales', label: 'Ensayos Totales', icon: FlaskConical, tone: tones.Referencia },
  { key: 'corridas_evaluadas', label: 'Corridas Evaluadas', icon: Database, tone: tones.Referencia },
  { key: 'controles_tecnicos', label: 'Controles Técnicos', icon: ListChecks, tone: tones['No aplica'] },
  { key: 'controles_conformes', label: 'Controles Conformes', icon: ClipboardCheck, tone: tones.Conforme },
  { key: 'controles_con_hallazgos', label: 'Controles con Hallazgos', icon: TriangleAlert, tone: tones.Revisar },
] as const;

function Badge({ state }: { state: Status | 'Referencia' }) {
  return <span className={'inline-block rounded-md px-2 py-1 text-xs font-bold ' + tones[state]}>{state}</span>;
}

function message(error: unknown) {
  return error instanceof Error ? error.message : 'No se pudo consultar la revisión.';
}

function displayValue(value: unknown): string {
  if (value == null || value === '') return 'Sin dato';
  if (typeof value === 'number') return value.toLocaleString('es-PE', { maximumFractionDigits: 6 });
  if (Array.isArray(value)) return value.map(item => Array.isArray(item) ? '(' + displayValue(item) + ')' : displayValue(item)).join(' · ');
  return String(value);
}

const noFilters = { anio: '', laboratorio: '', tipo: '', estado: '' };

function DetailView({ control, resultId, refresh, onRefresh, onBack }: {
  control: Control; resultId: string; refresh: number; onRefresh: () => void; onBack: () => void;
}) {
  const { authFetch } = useAuth();
  const [draft, setDraft] = useState(noFilters);
  const [filters, setFilters] = useState(noFilters);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<DetailPage | null>(null);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => { heading.current?.focus(); }, []);

  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams({ page: String(page) });
    Object.entries(filters).forEach(([key, value]) => { if (value.trim()) params.set(key, value.trim()); });
    setData(null);
    setError('');
    void (async () => {
      try {
        const response = await authFetch(url + '/ejecuciones/' + resultId + '/controles/' + control.id + '/detalle?' + params, { signal: abort.signal });
        if (!response.ok) throw await responseError(response, 'No se pudo consultar el detalle.');
        const next: DetailPage = await response.json();
        if (!abort.signal.aborted) setData(next);
      } catch (failure) {
        if (!abort.signal.aborted) setError(message(failure));
      }
    })();
    return () => abort.abort();
  }, [authFetch, control.id, filters, page, refresh, resultId]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.limite)) : 1;
  return (
    <section className={panel + ' overflow-hidden'}>
      <div className="space-y-3 border-b border-navy-800 p-4 sm:p-5">
        <button type="button" onClick={onBack} className={secondary}><ArrowLeft size={16} /> Volver a controles</button>
        <div className="flex flex-wrap items-center gap-2">
          <h2 ref={heading} tabIndex={-1} className="text-lg font-black outline-none">{control.titulo}</h2>
          <Badge state={control.estado} />
        </div>
        <p className="text-sm text-slate-400">{control.descripcion}</p>
        <p className="text-xs text-slate-400">{numeric.format(control.evaluados)} casos evaluados · {numeric.format(control.hallazgos)} hallazgos · {numeric.format(control.pendientes)} pendientes</p>
      </div>
      <form className="grid gap-3 border-b border-navy-800 p-4 sm:grid-cols-2 lg:grid-cols-4"
        onSubmit={event => { event.preventDefault(); setPage(1); setFilters({ ...draft }); }}>
        <label className="space-y-1 text-xs font-bold">
          <span>Año</span>
          <input className={authFilledInputClass} type="number" step={1} placeholder="Ej. 2025" value={draft.anio}
            onChange={event => setDraft({ ...draft, anio: event.target.value })} />
        </label>
        <label className="space-y-1 text-xs font-bold">
          <span>Laboratorio</span>
          <input className={authFilledInputClass} maxLength={100} placeholder="Ej. Geomec" value={draft.laboratorio}
            onChange={event => setDraft({ ...draft, laboratorio: event.target.value })} />
        </label>
        <label className="space-y-1 text-xs font-bold">
          <span>Tipo de ensayo</span>
          <select className={authFilledInputClass} value={draft.tipo} onChange={event => setDraft({ ...draft, tipo: event.target.value })}>
            <option value="">Todos</option>
            {['UCS', 'CE', 'TI', 'CD', 'TX', 'PF', 'Otro'].map(type => <option key={type}>{type}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs font-bold">
          <span>Resultado</span>
          <select className={authFilledInputClass} value={draft.estado} onChange={event => setDraft({ ...draft, estado: event.target.value })}>
            <option value="">Todos</option>
            <option value="Revisar">Hallazgos</option>
            <option>Pendiente</option>
            <option>Referencia</option>
          </select>
        </label>
        <div className="flex gap-2 sm:col-span-2">
          <button type="submit" className={secondary}>Filtrar</button>
          <button type="button" className={secondary}
            onClick={() => { setDraft(noFilters); setFilters(noFilters); setPage(1); }}>Limpiar</button>
        </div>
      </form>

      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm text-rose-700 dark:text-rose-200">
        <span>{error}</span>
        <button type="button" onClick={onRefresh} className={secondary}>Actualizar vista</button>
      </div>}
      {!error && !data && <p role="status" className="p-4 text-sm text-slate-400">Cargando detalle…</p>}
      {data && data.items.length === 0 && <p className="p-4 text-sm text-slate-400">No hay hallazgos, pendientes ni valores de referencia para los filtros elegidos.</p>}
      {!!data?.items.length && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-navy-800 bg-navy-900 text-xs uppercase tracking-wide">
              <tr>{['Muestra y corridas', 'Contexto', 'Evidencia', 'Estado'].map(label => (
                <th key={label} scope="col" className="px-4 py-3">{label}</th>
              ))}</tr>
            </thead>
            <tbody className="divide-y divide-navy-800">
              {data.items.map(item => (
                <tr key={item.id} className="align-top hover:bg-navy-900/60">
                  <td className="w-[26%] space-y-1 px-4 py-3">
                    <p className="break-all font-mono font-semibold">{item.codigo || 'Sin código'}</p>
                    {item.corridas.length === 1 ? <p className="text-xs text-slate-400">IDD {item.corridas[0].idd}</p> : (
                      <details className="text-xs text-slate-400">
                        <summary className="cursor-pointer">{item.corridas.length} corridas</summary>
                        <ul className="mt-1 max-h-40 space-y-1 overflow-auto">
                          {item.corridas.map(row => <li key={row.idd}>IDD {row.idd} · {row.codigo || 'Sin código'}</li>)}
                        </ul>
                      </details>
                    )}
                  </td>
                  <td className="w-[20%] px-4 py-3">
                    <p className="break-all font-semibold">{item.sondaje || 'Sin sondaje'}</p>
                    <p className="text-xs text-slate-400">{item.anio ?? 'Sin año'} · {item.laboratorio || 'Sin laboratorio'} · {item.tipo}</p>
                  </td>
                  <td className="px-4 py-3">
                    {item.nota && <p className="mb-1 text-xs font-semibold">{item.nota}</p>}
                    {Object.entries(item.valores).length ? (
                      <dl className="max-h-48 space-y-1 overflow-auto text-xs">
                        {Object.entries(item.valores).map(([label, value]) => <div key={label} className="break-words"><dt className="inline font-semibold">{label} </dt><dd className="inline text-slate-400">{displayValue(value)}</dd></div>)}
                      </dl>
                    ) : !item.nota && <p className="text-xs text-slate-400">Datos insuficientes para evaluar.</p>}
                  </td>
                  <td className="px-4 py-3"><Badge state={item.estado} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-navy-800 px-4 py-3">
          <span className="text-xs text-slate-400">{numeric.format(data.total)} resultados · Página {page} de {pages}</span>
          <div className="flex gap-2">
            <button type="button" disabled={page === 1} onClick={() => setPage(page - 1)} className={secondary} aria-label="Página anterior"><ChevronLeft size={16} /></button>
            <button type="button" disabled={page >= pages} onClick={() => setPage(page + 1)} className={secondary} aria-label="Página siguiente"><ChevronRight size={16} /></button>
          </div>
        </div>
      )}
    </section>
  );
}

export default function AssayAudit() {
  const { authFetch } = useAuth();
  const [view, setView] = useState<AuditState | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [starting, setStarting] = useState(false);
  const transfer = useRef<AbortController | null>(null);
  const tableHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => () => transfer.current?.abort(), []);
  useEffect(() => {
    const abort = new AbortController();
    let timer: number | undefined;
    let polling = false;
    async function read() {
      try {
        const response = await authFetch(url, { signal: abort.signal });
        if (!response.ok) throw await responseError(response, 'No se pudo consultar la revisión.');
        const data: AuditState = await response.json();
        if (abort.signal.aborted) return;
        setView(data);
        setError('');
        polling = data.ejecucion?.estado === 'ejecutando';
      } catch (failure) {
        if (!abort.signal.aborted) setError(message(failure));
      }
      if (polling && !abort.signal.aborted) timer = window.setTimeout(() => void read(), 4000);
    }
    void read();
    return () => { abort.abort(); window.clearTimeout(timer); };
  }, [authFetch, refresh]);

  async function execute() {
    if (transfer.current || view?.ejecucion?.estado === 'ejecutando') return;
    const controller = new AbortController();
    transfer.current = controller;
    setStarting(true);
    setError('');
    try {
      const response = await authFetch(url + '/ejecutar', { method: 'POST', signal: controller.signal });
      if (response.status === 409) {
        setRefresh(value => value + 1);
        return;
      }
      if (!response.ok) throw await responseError(response, 'No se pudo iniciar la revisión.');
      const execution: Execution = await response.json();
      if (!controller.signal.aborted) {
        setView(previous => ({ resultado: previous?.resultado ?? null, ejecucion: execution }));
        setRefresh(value => value + 1);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(message(failure));
    } finally {
      transfer.current = null;
      if (!controller.signal.aborted) setStarting(false);
    }
  }

  const result = view?.resultado;
  const active = starting || view?.ejecucion?.estado === 'ejecutando';
  const control = result?.controles.find(item => item.id === selected);
  const refreshView = () => setRefresh(value => value + 1);
  return (
    <section className="mx-auto max-w-[1500px] space-y-4 text-slate-100">
      <header className={panel + ' flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5'}>
        <div className="flex items-center gap-3">
          <span className={'grid h-11 w-11 shrink-0 place-items-center rounded-xl ' + tones.Referencia}><ClipboardCheck size={22} aria-hidden="true" /></span>
          <div>
            <h1 className="text-xl font-black">Revisión de Ensayos</h1>
            <p className="text-xs text-slate-400">
              {result ? 'Registro Maestro · Actualizada el ' + dateTime.format(new Date(result.fin)) + ' (Lima)' : 'Registro Maestro · Revisión de datos guardados'}
            </p>
          </div>
        </div>
        <button type="button" className={authPrimaryClass} disabled={active || !view} onClick={() => void execute()}>
          {active ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={17} aria-hidden="true" />}
          {active ? 'Revisión en curso' : 'Ejecutar revisión'}
        </button>
      </header>

      {error && <div role="alert" className={panel + ' flex flex-wrap items-center justify-between gap-2 p-4 text-sm text-rose-700 dark:text-rose-200'}>
        <span>{error}</span><button type="button" className={secondary} onClick={refreshView}>Actualizar vista</button>
      </div>}
      {active && <p role="status" className={panel + ' px-4 py-3 text-sm'}>{result ? 'Se muestra el resultado anterior mientras termina la revisión.' : 'Se está evaluando el Registro Maestro.'}</p>}
      {view?.ejecucion?.estado === 'fallido' && <p role="alert" className={panel + ' px-4 py-3 text-sm text-amber-900 dark:text-amber-200'}>La última ejecución se interrumpió. Puedes ejecutarla nuevamente.</p>}
      {result?.requiere_actualizacion && !active && (
        <p role="status" className={panel + ' px-4 py-3 text-sm text-amber-900 dark:text-amber-200'}>
          Ejecuta la revisión para actualizar el total de ensayos con el criterio de Resumen.
        </p>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {cards.map(({ key, label, icon: Icon, tone }) => (
          <div key={key} className={panel + ' flex items-center gap-3 px-4 py-3.5'}>
            <span className={'grid h-9 w-9 shrink-0 place-items-center rounded-lg ' + tone}><Icon size={17} aria-hidden="true" /></span>
            <div><p className="text-xs font-bold text-slate-400">{label}</p><p className="text-xl font-black tabular-nums">
              {result && !(key === 'ensayos_totales' && result.requiere_actualizacion) ? numeric.format(result[key]) : '—'}
            </p></div>
          </div>
        ))}
      </div>

      {!result && !error && !active && <p role="status" className={panel + ' p-5 text-sm text-slate-400'}>
        {view ? 'Ejecuta la revisión para obtener el primer resultado.' : 'Consultando la última revisión…'}
      </p>}
      {result && !control && <AuditCharts controls={result.controles} />}
      {control && result ? (
        <DetailView key={result.id + control.id} control={control} resultId={result.id}
          refresh={refresh} onRefresh={refreshView}
          onBack={() => { setSelected(null); window.requestAnimationFrame(() => tableHeading.current?.focus()); }} />
      ) : result && (
        <section className={panel + ' overflow-hidden'}>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
            <h2 ref={tableHeading} tabIndex={-1} className="font-black outline-none">Controles técnicos</h2>
            <span className="text-xs text-slate-400">Versión {result.version}</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[910px] text-left text-sm">
              <thead className="border-y border-navy-800 bg-navy-900 text-xs">
                <tr>{['N.º', 'Categoría QA/QC', 'Punto de control técnico', 'Descripción detallada', 'N.º de hallazgos', 'Estado QA/QC', 'Acción'].map(label => (
                  <th key={label} scope="col" className="px-3 py-3">{label}</th>
                ))}</tr>
              </thead>
              <tbody className="divide-y divide-navy-800">
                {result.controles.map(item => (
                  <tr key={item.id} className="hover:bg-navy-900/60">
                    <td className="px-3 py-3 tabular-nums text-slate-400">{item.numero}</td>
                    <td className="px-3 py-3 font-semibold">{item.categoria}</td>
                    <th scope="row" className="min-w-44 px-3 py-3 font-bold">{item.titulo}<span className="block text-xs font-normal text-slate-400">Por {item.unidad.toLowerCase()}</span></th>
                    <td className="max-w-md px-3 py-3 text-xs text-slate-400">{item.descripcion}</td>
                    <td className="px-3 py-3 text-center font-bold tabular-nums">{numeric.format(item.hallazgos)}</td>
                    <td className="px-3 py-3"><Badge state={item.estado} /></td>
                    <td className="px-3 py-3">
                      <button type="button" onClick={() => setSelected(item.id)} className={secondary + ' whitespace-nowrap'}
                        aria-label={'Ver detalle de ' + item.titulo}>Ver detalle <ArrowRight size={14} aria-hidden="true" /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </section>
  );
}
