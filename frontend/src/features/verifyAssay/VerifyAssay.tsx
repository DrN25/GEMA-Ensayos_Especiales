import { Fragment, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, FileText, FlaskConical, List, Search, Table2, X } from 'lucide-react';
import { API_BASE, responseError, useAuth } from '../../auth/AuthContext';
import { assayTypes } from '../../config/registrationFormats';
import { summaryAssayPalette } from '../../config/summaryAssayPalette';
import { COLUMNS_SCHEMA } from '../grid/schema/columns';
import { authPrimaryClass } from '../../auth/AuthFields';
import ReportEmissionForm from '../reports/ReportEmissionForm';
import type { ReportAssaySelection } from '../reports/reportApi';
import VerificationBoreholePicker from './VerificationBoreholePicker';
import BoreholeProfile from './BoreholeProfile';
import { isSameAssay, type AssayIdentity } from './profileLayout';

type StoredValue = string | number | null | undefined;

interface VerificationRow extends Record<string, StoredValue> {
  idd: number;
  proyecto: string | null;
  tipo_clave: string | null;
}

interface VerificationData {
  proyecto: string | null;
  tipos: (string | null)[];
  total_ensayos: number;
  total_filas: number;
  pagina: number;
  paginas: number;
  filas: VerificationRow[];
}

const assayLabels = { ...assayTypes, UCS: 'Compresión uniaxial', PF: 'Propiedades Físicas' };
type AssayKey = keyof typeof assayLabels;

const measurementModules: Record<AssayKey, string[]> = {
  CE: ['ucs', 'elasticas'], UCS: ['ucs'], CD: ['corte'],
  TI: ['traccion'], TX: ['triaxial'], PF: ['propiedades'],
};
const measurementColumns = COLUMNS_SCHEMA.filter(
  column => column.id !== 'traccion_observaciones' &&
    Object.values(measurementModules).some(modules => modules.includes(column.module)),
);

const tableHeaders = ['Código de muestra', 'Tipo de ensayo', 'Laboratorio', 'Mes / año', 'Proyecto',
  'Desde (m)', 'Hasta (m)', 'Campaña', 'Detalle'];
const controlClass = 'w-full rounded-lg border border-navy-800 bg-navy-950 px-3 py-2.5 text-sm text-slate-100 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500';
const navigationClass = 'inline-flex items-center justify-center gap-1 rounded-lg border border-navy-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-navy-850 disabled:opacity-45';
const precision = new Intl.NumberFormat('es-PE', { useGrouping: false, maximumFractionDigits: 20 });

function isAssayKey(key: string | null): key is AssayKey {
  return key !== null && Object.hasOwn(assayLabels, key);
}

function assayLabel(key: string | null, original?: StoredValue) {
  if (isAssayKey(key)) return assayLabels[key];
  return key ? String(original ?? key) : 'Sin tipo registrado';
}

function hasValue(value: StoredValue) {
  return value !== null && value !== undefined && (typeof value !== 'string' || value.trim() !== '');
}

function showValue(value: StoredValue) {
  if (!hasValue(value)) return '—';
  return typeof value === 'number' ? precision.format(value) : value;
}

function Field({ label, value }: { label: string; value: StoredValue }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-slate-400">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold text-slate-100">{showValue(value)}</dd>
    </div>
  );
}

function RowDetails({ row }: { row: VerificationRow }) {
  const modules = isAssayKey(row.tipo_clave) ? measurementModules[row.tipo_clave] : [];
  const measurements = measurementColumns.filter(column =>
    modules.includes(column.module) || hasValue(row[column.id]));
  return (
    <div className="space-y-4 p-4 sm:p-5">
      <h3 className="text-sm font-bold text-slate-100">Fila #{row.idd}</h3>
      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-lg border border-navy-800 bg-navy-950 p-4">
          <h4 className="mb-3 text-sm font-bold text-slate-100">Ubicación de la muestra</h4>
          <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
            <Field label="Sondaje" value={row.sondaje} />
            <Field label="Sector" value={row.sectores} />
            <Field label="Longitud (m)" value={row.longitud_muestra} />
            <Field label="Este (m)" value={row.este} />
            <Field label="Norte (m)" value={row.norte} />
            <Field label="Elevación (m)" value={row.elevacion} />
            <Field label="Litología 1" value={row.lito1} />
            <Field label="Litología 2" value={row.lito2} />
            <Field label="Litología 3" value={row.lito3} />
          </dl>
        </section>
        <section className="rounded-lg border border-navy-800 bg-navy-950 p-4">
          <h4 className="mb-3 text-sm font-bold text-slate-100">Resultados del ensayo</h4>
          {measurements.length > 0 ? (
            <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
              {measurements.map(column => (
                <Field key={column.id} label={column.header + (column.unit ? ' (' + column.unit + ')' : '')}
                  value={row[column.id]} />
              ))}
            </dl>
          ) : <p className="text-sm text-slate-400">No hay mediciones registradas.</p>}
        </section>
      </div>
      <div className="whitespace-pre-wrap rounded-lg border border-navy-800 bg-navy-950 p-4">
        <dl className="space-y-3">
          <Field label="Observaciones" value={row.observacion} />
          {hasValue(row.traccion_observaciones) && (
            <Field label="Observaciones de tracción indirecta" value={row.traccion_observaciones} />
          )}
        </dl>
      </div>
    </div>
  );
}

function ResultTable({ data, onPage, onReport }: {
  data: VerificationData;
  onPage: (page: number) => void;
  onReport?: () => void;
}) {
  const [expanded, setExpanded] = useState(() => new Set<number>());

  function toggleRow(idd: number) {
    setExpanded(current => {
      const next = new Set(current);
      if (next.has(idd)) next.delete(idd);
      else next.add(idd);
      return next;
    });
  }

  return (
    <div className="glass-panel overflow-hidden rounded-xl border border-navy-800">
      <div className="space-y-2 border-b border-navy-800 px-4 py-3 sm:flex sm:items-center sm:justify-between sm:gap-3 sm:space-y-0">
        <h2 className="flex items-center gap-2 font-bold text-slate-100">
          <Table2 size={17} className="text-sky-600 dark:text-sky-400" aria-hidden="true" />
          Resultados del Registro Maestro
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          {onReport && (
            <button type="button" aria-haspopup="dialog" className={authPrimaryClass} onClick={onReport}>
              <FileText size={16} aria-hidden="true" /> Generar reporte
            </button>
          )}
          <nav aria-label="Paginación de filas" className="flex items-center gap-2 whitespace-nowrap">
            <button type="button" className={navigationClass} disabled={data.pagina <= 1} onClick={() => onPage(data.pagina - 1)}>
              <ChevronLeft size={15} aria-hidden="true" /> Anterior
            </button>
            <span className="text-xs tabular-nums text-slate-400">{data.pagina} / {data.paginas}</span>
            <button type="button" className={navigationClass} disabled={data.pagina >= data.paginas} onClick={() => onPage(data.pagina + 1)}>
              Siguiente <ChevronRight size={15} aria-hidden="true" />
            </button>
          </nav>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy-800 bg-navy-850 text-xs font-semibold text-slate-300">
            <tr>
              {tableHeaders.map(header => <th key={header} scope="col" className="whitespace-nowrap px-4 py-3">{header}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-navy-800 text-slate-200">
            {data.filas.map(row => {
              const isExpanded = expanded.has(row.idd);
              return (
                <Fragment key={row.idd}>
                  <tr className={isExpanded ? 'bg-sky-500/10' : 'hover:bg-navy-850'}>
                    <th scope="row" className="whitespace-nowrap px-4 py-3 font-mono font-semibold text-slate-100">
                      {showValue(row.codigo_muestra)}
                    </th>
                    <td className="min-w-36 px-4 py-3">
                      {isAssayKey(row.tipo_clave) && (
                        <span className={'mr-1.5 inline-block rounded px-1.5 py-0.5 text-xs font-bold ' + summaryAssayPalette[row.tipo_clave].badge}>
                          {row.tipo_clave}
                        </span>
                      )}
                      {assayLabel(row.tipo_clave, row.tipo_ensayo)}
                    </td>
                    <td className="px-4 py-3">{showValue(row.laboratorio)}</td>
                    <td className="whitespace-nowrap px-4 py-3">{showValue(row.mes)} / {showValue(row.anio)}</td>
                    <td className="px-4 py-3">{showValue(row.proyecto?.toLocaleUpperCase('es-PE'))}</td>
                    <td className="px-4 py-3 tabular-nums">{showValue(row.desde)}</td>
                    <td className="px-4 py-3 tabular-nums">{showValue(row.hasta)}</td>
                    <td className="px-4 py-3">{showValue(row.campana)}</td>
                    <td className="px-4 py-3">
                      <button type="button" aria-expanded={isExpanded}
                        aria-label={(isExpanded ? 'Ocultar' : 'Ver') + ' detalle de la fila ' + row.idd}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-sky-700 hover:bg-sky-500/10 dark:text-sky-300"
                        onClick={() => toggleRow(row.idd)}>
                        {isExpanded ? 'Ocultar' : 'Ver'}
                        <ChevronDown size={14} className={isExpanded ? 'rotate-180' : ''} aria-hidden="true" />
                      </button>
                    </td>
                  </tr>
                  {isExpanded && (
                    <tr className="bg-navy-900/40">
                      <td colSpan={tableHeaders.length}><RowDetails row={row} /></td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function VerifyAssay() {
  const { authFetch } = useAuth();
  const [borehole, setBorehole] = useState('');
  const [filter, setFilter] = useState('');
  const [selectedAssay, setSelectedAssay] = useState<AssayIdentity | null>(null);
  const reportDialog = useRef<HTMLDialogElement>(null);
  const [reportSelection, setReportSelection] = useState<ReportAssaySelection | null>(null);
  const [reportPending, setReportPending] = useState(false);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [success, setSuccess] = useState<{ request: string; borehole: string; data: VerificationData } | null>(null);
  const [failure, setFailure] = useState<{ request: string; message: string } | null>(null);
  const params = new URLSearchParams({ sondaje: borehole, pagina: String(page) });
  if (filter) params.set('tipo', filter.slice(1));
  if (selectedAssay) {
    params.set('codigo_ensayo', selectedAssay.codigo);
    params.set('tipo_seleccion', selectedAssay.tipo_clave ?? '');
  }
  const url = API_BASE + '/api/ensayos/verificar?' + params;
  const requestKey = url + '#' + attempt;
  const metadata = success?.borehole === borehole ? success.data : null;
  const data = success?.request === requestKey ? success.data : null;
  const error = failure?.request === requestKey ? failure.message : null;

  function openReport() {
    if (!selectedAssay) return;
    setReportSelection({
      codigo_muestra: selectedAssay.codigo,
      sondaje: borehole,
      tipo_clave: selectedAssay.tipo_clave ?? undefined,
    });
    reportDialog.current?.showModal();
  }

  function selectAssay(assay: AssayIdentity | null) {
    setSelectedAssay(current => assay && !isSameAssay(current, assay) ? assay : null);
    setPage(1);
    setAttempt(current => current + 1);
  }

  useEffect(() => {
    if (!borehole) return;
    const request = new AbortController();
    void (async () => {
      try {
        const response = await authFetch(url, { signal: request.signal });
        if (!response.ok) throw await responseError(response, 'No se pudieron consultar los ensayos.');
        const result: VerificationData = await response.json();
        if (!request.signal.aborted) setSuccess({ request: requestKey, borehole, data: result });
      } catch (error) {
        if (!request.signal.aborted) {
          setFailure({ request: requestKey, message: error instanceof Error ? error.message : 'No se pudieron consultar los ensayos.' });
        }
      }
    })();
    return () => request.abort();
  }, [authFetch, borehole, requestKey, url]);

  return (
    <div className="isolate mx-auto max-w-screen-2xl space-y-5 text-left">
      <section aria-label="Filtros de consulta" className="glass-panel relative z-10 rounded-xl border border-navy-800 p-4 sm:p-5">
        <div className="grid items-end gap-4 md:grid-cols-3">
          <VerificationBoreholePicker selected={borehole} onSelect={value => {
            if (value === borehole) return;
            setBorehole(value);
            setFilter('');
            setSelectedAssay(null);
            setPage(1);
            setAttempt(current => current + 1);
          }} />
          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-slate-300">Proyecto</span>
            <input readOnly tabIndex={-1}
              value={metadata ? metadata.proyecto?.toLocaleUpperCase('es-PE') ?? 'Sin proyecto registrado' : '—'}
              className={controlClass + ' bg-navy-850 font-semibold'} />
          </label>
          <label className="block space-y-1.5">
            <span className="block text-xs font-semibold text-slate-300">Tipo de ensayo</span>
            <select value={filter} disabled={!metadata?.tipos.length} className={controlClass + ' disabled:opacity-60'}
              onChange={event => {
                setFilter(event.target.value);
                setSelectedAssay(null);
                setPage(1);
                setAttempt(current => current + 1);
              }}>
              <option value="">Todos</option>
              {metadata?.tipos.map(tipo => (
                <option key={':' + (tipo ?? '')} value={':' + (tipo ?? '')}>{assayLabel(tipo)}</option>
              ))}
            </select>
          </label>
        </div>
      </section>

      {data && (
        <div role="status">
          <dl className="grid grid-cols-2 gap-3">
            {[
              {
                icon: FlaskConical, label: 'Ensayos', count: data.total_ensayos,
                description: 'Códigos de muestra consolidados',
                panel: 'border-sky-500/30 bg-gradient-to-br from-sky-500/10 to-transparent',
                badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
              },
              {
                icon: List, label: 'Filas', count: data.total_filas,
                description: 'Registros consultados',
                panel: 'border-navy-800',
                badge: 'bg-navy-850 text-slate-300',
              },
            ].map(({ icon: Icon, label, count, description, panel, badge }) => (
              <div key={label} className={'relative rounded-xl border bg-navy-950 px-3.5 py-2.5 pr-12 shadow-sm ' + panel}>
                <dt className="text-xs font-semibold text-slate-400" title={description}>
                  <span>{label}</span>
                  <span className={'absolute right-3 top-1/2 -translate-y-1/2 rounded-lg p-1.5 ' + badge}>
                    <Icon size={15} aria-hidden="true" />
                  </span>
                </dt>
                <dd className="mt-1 text-xl font-bold leading-none tracking-tight tabular-nums text-slate-100 sm:text-2xl">
                  {count.toLocaleString('es-PE')}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {borehole && (
        <BoreholeProfile key={borehole} borehole={borehole} filter={filter}
          selectedAssay={selectedAssay} onSelectAssay={selectAssay} />
      )}

      {selectedAssay && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-500/30 bg-sky-500/5 px-4 py-2.5">
          <p role="status" className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-300">
            <span className="text-xs font-semibold">Ensayo seleccionado</span>
            <span className="break-all font-mono font-bold text-slate-100">{selectedAssay.codigo}</span>
            <span className="text-xs">{assayLabel(selectedAssay.tipo_clave)}</span>
          </p>
          <button type="button" className={navigationClass} onClick={() => selectAssay(null)}>
            <X size={14} aria-hidden="true" /> Quitar selección
          </button>
        </div>
      )}

      {data?.filas.length ? (
        <ResultTable key={requestKey} data={data} onReport={selectedAssay ? openReport : undefined}
          onPage={next => { setPage(next); setAttempt(current => current + 1); }} />
      ) : (
        <div className="glass-panel flex min-h-40 flex-col items-center justify-center gap-2 rounded-xl border border-navy-800 px-4 py-7 text-center">
          <Search size={24} className="text-slate-400" aria-hidden="true" />
          <p role={error ? 'alert' : 'status'} className="text-sm font-semibold text-slate-300">
            {error ?? (!borehole ? 'Selecciona un sondaje para consultar sus ensayos.'
              : data ? 'No hay filas para la selección actual.' : 'Consultando ensayos…')}
          </p>
          {error && (
            <button type="button" className={navigationClass} onClick={() => setAttempt(current => current + 1)}>
              Volver a intentar
            </button>
          )}
        </div>
      )}

      <dialog ref={reportDialog} aria-labelledby="verify-report-title"
        onCancel={event => { if (reportPending) event.preventDefault(); }}
        onClose={() => { setReportSelection(null); setReportPending(false); }}
        className="m-auto max-h-[92dvh] w-[calc(100%-1rem)] max-w-5xl overflow-y-auto rounded-2xl border border-navy-800 bg-navy-950 text-slate-100 shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm sm:w-[calc(100%-2rem)]">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-navy-800 bg-navy-950 px-4 py-3 sm:px-5">
          <h2 id="verify-report-title" className="flex items-center gap-2 text-lg font-bold">
            <FileText size={19} className="text-sky-600 dark:text-sky-400" aria-hidden="true" /> Generar reporte
          </h2>
          <button type="button" className={navigationClass} disabled={reportPending} onClick={() => reportDialog.current?.close()}>
            <X size={16} aria-hidden="true" /> Cerrar
          </button>
        </div>
        <div className="p-4 sm:p-5">
          {reportSelection && <ReportEmissionForm selection={reportSelection} onPendingChange={setReportPending} />}
        </div>
      </dialog>
    </div>
  );
}
