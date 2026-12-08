import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Box, ClipboardList, Download, Eye, FilePlus, Save } from 'lucide-react';
import { authPrimaryClass } from '../../auth/AuthFields';
import { createReportPreview, downloadReport } from './downloadReport';
import ReportPhotos from './ReportPhotoFields';
import { embedReportPhotos, uploadReportPhoto, photoPairError, previewPhotoDimensions, type ReportPhotos as Photos, type PhotoPosition } from './reportPhotos';
import { formatReportDate, reportError, reportSecondaryClass as secondary, reportSelectionParams, useReportApi } from './reportApi';
import type { ReportAssaySelection, ReportDocument } from './reportApi';


const sections = [
  {
    title: 'Datos de Registro', source: 'datos', icon: ClipboardList, grid: 'sm:grid-cols-2',
    columns: [
      [
        { key: 'laboratorio', label: 'Laboratorio Ejecutor' },
        { key: 'proyecto', label: 'Proyecto' },
        { key: 'campana', label: 'Campaña de perforación' },
      ],
      [
        { key: 'fecha_reporte', label: 'Fecha de Reporte' },
        { key: 'codigo_reporte', label: 'Código de Reporte' },
      ],
    ],
  },
  {
    title: 'Datos de la Muestra', source: 'muestra', icon: Box, grid: 'sm:grid-cols-2 lg:grid-cols-3',
    columns: [
      [
        { key: 'codigo', label: 'Código' },
        { key: 'sondaje', label: 'Sondaje' },
        { key: 'observaciones', label: 'Observaciones' },
        { key: 'fecha_ensayo', label: 'Fecha de Ejecución del Ensayo' },
      ],
      [
        { key: 'coordenadas', label: 'Coordenadas' },
        { key: 'sector', label: 'Sector' },
      ],
      [
        { key: 'litologia', label: 'Litología' },
        { key: 'profundidad', label: 'Profundidad' },
        { key: 'longitud_muestra', label: 'Longitud de muestra' },
      ],
    ],
  },
] as const;

type Sample = {
  muestra: Record<string, string>;
  datos: Record<string, string>;
  tipo_ensayo: string;
  corridas: number;
  fotografias_habilitadas?: boolean;
};

export default function ReportEmissionForm({ selection, onPendingChange }: {
  selection: ReportAssaySelection;
  onPendingChange: (pending: boolean) => void;
}) {
  const { request, loadPhoto, download } = useReportApi();
  const pendingKey = useRef<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [sample, setSample] = useState<Sample | null>(null);
  const [sampleError, setSampleError] = useState('');
  const [html, setHtml] = useState('');
  const [saved, setSaved] = useState<ReportDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [photos, setPhotos] = useState<Photos>({});
  const [photoProcessing, setPhotoProcessing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const query = reportSelectionParams(selection).toString();

  useEffect(() => {
    const controller = new AbortController();
    void request<Sample>('/muestra?' + query, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) setSample(result);
    }).catch(failure => {
      if (!controller.signal.aborted) setSampleError(reportError(failure));
    });
    return () => controller.abort();
  }, [attempt, query, request]);

  useEffect(() => {
    onPendingChange(busy || photoProcessing);
  }, [busy, onPendingChange, photoProcessing]);

  function reset() {
    pendingKey.current = null;
    setSample(null);
    setSampleError('');

    setSaved(null);
    setHtml('');
    setPhotos({});
    setError('');
    setNotice('');
    setAttempt(previous => previous + 1);
  }

  async function run(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await operation();
    } catch (failure) {
      setError(reportError(failure));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const isPreview = (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'preview';
    if (!sample || photoProcessing || saved && !isPreview) return;
    const pairError = photoPairError(photos);
    if (pairError) { setError(pairError); return; }

    void run(async () => {
      const ids: Partial<Record<PhotoPosition, string>> = {};
      if (!isPreview) {
        const requestId = pendingKey.current ??= crypto.randomUUID();
        for (const position of ['antes', 'despues'] as const) {
          const photo = photos[position];
          if (photo) {
            const id = await uploadReportPhoto(photo, position, selection.codigo_muestra, requestId, request, selection);
            ids[position] = id;
            setPhotos(current => ({ ...current, [position]: { ...photo, id, uploadRequest: requestId } }));
          }
        }
      }
      const payload = isPreview
        ? { ...selection, fotografias_locales: previewPhotoDimensions(photos) }
        : { ...selection, imagenes: ids, solicitud_id: pendingKey.current };
      const result = await request<ReportDocument>(isPreview ? '/vista-previa' : '', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!isPreview) {
        setSaved(result);
        setNotice('Reporte guardado. Si la descarga falla, puedes reintentar desde el historial.');
      }
      const prepared = await embedReportPhotos(result.html, loadPhoto, photos);
      setHtml(await createReportPreview(prepared));
      if (!isPreview) await downloadReport(prepared, result.codigo_reporte, result.codigo_muestra, result.sigla_ensayo);
    });
  }

  if (!sample) {
    return sampleError ? (
      <div className="space-y-2">
        <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 dark:bg-navy-900 dark:text-rose-200">{sampleError}</p>
        <button type="button" className={secondary} onClick={reset}>Volver a intentar</button>
      </div>
    ) : <p role="status" className="py-4 text-sm text-slate-400">Cargando datos del ensayo…</p>;
  }

  return (
    <div className="space-y-4">
      {notice && <p role="status" className="text-sm font-semibold text-emerald-700 dark:text-emerald-300">{notice}</p>}
      {error && <p role="alert" className="rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 dark:bg-navy-900 dark:text-rose-200">{error}</p>}

      <form onSubmit={submit} aria-busy={busy} className="space-y-4 rounded-xl border border-navy-800 bg-navy-950 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold">{sample.muestra.codigo}</h2>
          <p className="text-sm text-slate-400">
            {sample.tipo_ensayo} · {sample.corridas} {sample.corridas === 1 ? 'fila' : 'filas'}
          </p>
        </div>
        {sections.map(({ title, source, icon: Icon, columns, grid }) => (
          <section key={source} aria-label={title} className="min-w-0 space-y-3 rounded-xl border border-navy-800 p-4">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <Icon size={17} aria-hidden="true" className="text-sky-600 dark:text-sky-400" /> {title}
            </h3>
            <div className={'grid gap-2 ' + grid}>
              {columns.map(column => (
                <dl key={column[0].key} className="min-w-0 space-y-2.5 rounded-lg bg-navy-900 p-3">
                  {column.map(({ key, label }) => {
                    const value = key === 'codigo_reporte' ? saved?.codigo_reporte || 'Se asigna al guardar'
                      : key === 'fecha_reporte' && saved ? formatReportDate(saved.fecha_reporte)
                      : sample[source][key] || '—';
                    return (
                      <div key={key}>
                        <dt className="text-xs font-semibold text-slate-400">{label}</dt>
                        <dd className="whitespace-pre-line break-words text-sm">{value}</dd>
                      </div>
                    );
                  })}
                </dl>
              ))}
            </div>
          </section>
        ))}
        {sample.fotografias_habilitadas && <ReportPhotos photos={photos} disabled={busy || Boolean(saved)} onProcessing={setPhotoProcessing}
          onChange={next => { setPhotos(next); setHtml(''); pendingKey.current = null; }} />}
        <div className="flex flex-wrap gap-2">
          {saved ? (
            <>
              <button type="button" disabled={busy} onClick={() => void run(() => download(saved.id_reporte))} className={authPrimaryClass}><Download size={16} aria-hidden="true" /> Descargar PDF</button>
              <button type="button" disabled={busy} onClick={reset} className={secondary}><FilePlus size={16} aria-hidden="true" /> Nueva emisión</button>
            </>
          ) : (
            <>
              <button type="submit" value="preview" disabled={busy || photoProcessing} className={secondary}><Eye size={16} aria-hidden="true" /> Vista previa</button>
              <button type="submit" value="save" disabled={busy || photoProcessing} className={authPrimaryClass}><Save size={16} aria-hidden="true" /> {busy || photoProcessing ? 'Procesando…' : 'Guardar reporte'}</button>
            </>
          )}
        </div>
      </form>
      {html && <iframe title="Vista previa del reporte" sandbox="" srcDoc={html} className="h-[75vh] w-full rounded-xl border border-navy-800 bg-white" />}
    </div>
  );
}

