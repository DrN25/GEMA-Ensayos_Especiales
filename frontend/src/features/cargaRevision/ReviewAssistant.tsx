import { useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Check, FileSpreadsheet, Layers, LoaderCircle, MapPin, Upload, X,
} from 'lucide-react';
import { authPrimaryClass } from '../../auth/AuthFields';
import './cargaRevision.css';

const MAX_FILE_SIZE = 25 * 1024 ** 2;
const projects = [
  { id: 'ferrobamba', name: 'Ferrobamba', excelNames: 'ferro, Ferrobamba o FRBB' },
  { id: 'chalcobamba', name: 'Chalcobamba', excelNames: 'chalco, Chalcobamba o CHABB' },
] as const;
export type Project = typeof projects[number]['id'];

const secondary = 'inline-flex items-center gap-2 rounded-lg border border-navy-800 bg-navy-900 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-navy-850 disabled:opacity-50';
const errorClass = 'rounded-lg border border-rose-300 bg-rose-50 p-3 text-sm text-rose-900 dark:border-rose-400/40 dark:bg-navy-900 dark:text-rose-200';

export default function ReviewAssistant({ onStart }: { onStart: (project: Project, file: File) => Promise<void> }) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<'project' | 'file'>('project');
  const [project, setProject] = useState<Project | ''>('');
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState('');
  const selected = projects.find(item => item.id === project);

  useEffect(() => {
    if (dialog.current?.open) heading.current?.focus();
  }, [stage]);

  function close() {
    if (!pending) dialog.current?.close();
  }

  function reset() {
    setStage('project');
    setProject('');
    setFile(null);
    setError('');
    setDragging(false);
  }

  function chooseFile(next: File | null) {
    if (next && (!/\.xlsx$/i.test(next.name) || next.size === 0 || next.size > MAX_FILE_SIZE)) {
      setError('Selecciona un archivo .xlsx válido de hasta 25 MiB.');
      setFile(null);
      return;
    }
    setError('');
    setFile(next);
  }

  async function submit() {
    if (!project || !file || pending) return;
    setError('');
    setPending(true);
    try {
      await onStart(project, file);
      dialog.current?.close();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'No se pudo iniciar la revisión.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="carga-enter grid items-center overflow-hidden rounded-2xl border border-navy-800 bg-navy-950 shadow-sm md:grid-cols-[1.15fr_1fr]">
        <div className="px-6 py-8 sm:p-10">
          <h2 className="max-w-lg text-2xl font-black tracking-tight sm:text-3xl">Revisa tus ensayos desde Excel</h2>
          <p className="mt-3 max-w-md text-sm leading-relaxed text-slate-300 sm:text-base">
            Carga el archivo base de un proyecto y descarga un reporte con los hallazgos y su fila de origen.
          </p>
          <button type="button" className={authPrimaryClass + ' group mt-6'}
            onClick={() => {
              dialog.current?.showModal();
              heading.current?.focus();
            }}>
            <Upload size={17} aria-hidden="true" />
            Iniciar asistente de carga
            <ArrowRight size={16} className="motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5" aria-hidden="true" />
          </button>
        </div>
        <div className="carga-preview relative grid min-h-56 place-items-center overflow-hidden border-t border-navy-800 md:h-full md:border-l md:border-t-0"
          aria-hidden="true">
          <div className="carga-preview-orbit" />
          <div className="carga-preview-sheet relative w-52 rounded-xl border border-sky-200 bg-white/95 p-4 shadow-xl dark:border-sky-700/60 dark:bg-slate-950/95">
            <div className="mb-3 flex items-center gap-2.5">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-sky-100 text-sky-700 dark:bg-sky-900/70 dark:text-sky-200">
                <FileSpreadsheet size={20} />
              </span>
              <div className="flex-1 space-y-1.5">
                <div className="h-2 w-20 rounded-full bg-sky-200 dark:bg-sky-700" />
                <div className="h-1.5 w-14 rounded-full bg-slate-200 dark:bg-slate-700" />
              </div>
            </div>
            <div className="relative grid grid-cols-3 gap-1.5 overflow-hidden rounded-md bg-sky-50/80 p-2 dark:bg-slate-900">
              {Array.from({ length: 12 }, (_, index) => (
                <span key={index} className={'h-2 rounded-sm ' + (index < 3
                  ? 'bg-sky-300 dark:bg-sky-700'
                  : index === 8 ? 'bg-teal-300 dark:bg-teal-700' : 'bg-slate-200 dark:bg-slate-700')} />
              ))}
              <span className="carga-preview-scan absolute inset-x-1 top-0 h-px bg-sky-500/75" />
            </div>
            <span className="absolute -bottom-3 -right-3 grid h-10 w-10 place-items-center rounded-xl border border-teal-200 bg-white text-teal-700 shadow-md dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-300">
              <Check size={19} />
            </span>
          </div>
        </div>
      </div>

      <dialog ref={dialog} aria-labelledby={id + '-title'} aria-describedby={id + '-description'}
        onCancel={event => { if (pending) event.preventDefault(); }} onClose={reset}
        className="carga-dialog m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl overflow-auto rounded-2xl border border-navy-800 bg-navy-950 p-0 text-slate-100 shadow-2xl">
        <form onSubmit={event => { event.preventDefault(); void submit(); }} aria-busy={pending}>
          <div key={stage} className="carga-enter p-5 sm:p-7">
            <div className="flex items-start gap-3">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-sky-100 text-sky-800 dark:bg-sky-500/15 dark:text-sky-200">
                {stage === 'project' ? <Layers size={19} aria-hidden="true" /> : <FileSpreadsheet size={19} aria-hidden="true" />}
              </span>
              <div className="min-w-0 flex-1">
                <h2 ref={heading} tabIndex={-1} id={id + '-title'} className="text-xl font-black outline-none">
                  {stage === 'project' ? 'Selecciona el proyecto' : 'Carga el archivo de ' + selected?.name}
                </h2>
                <p id={id + '-description'} className="mt-1 text-sm text-slate-400">
                  {stage === 'project'
                    ? 'La revisión de litologías utilizará el catálogo del proyecto que elijas.'
                    : 'Selecciona el Excel base de Ensayos Especiales de este proyecto.'}
                </p>
              </div>
              <button type="button" onClick={close} disabled={pending} aria-label="Cerrar asistente"
                className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-navy-900 hover:text-slate-100 disabled:opacity-50">
                <X size={19} aria-hidden="true" />
              </button>
            </div>

            {stage === 'project' ? (
              <fieldset className="mt-6 grid gap-3 sm:grid-cols-2">
                <legend className="sr-only">Proyecto del archivo</legend>
                {projects.map(item => (
                  <label key={item.id} className={'group relative flex cursor-pointer flex-col gap-3 rounded-xl border p-4 focus-within:ring-2 focus-within:ring-sky-500 motion-safe:transition-colors '
                    + (project === item.id ? 'border-sky-600 bg-sky-50 dark:bg-sky-500/10' : 'border-navy-800 bg-navy-900 hover:border-sky-500')}>
                    <input type="radio" name={id + '-project'} className="sr-only" checked={project === item.id}
                      onChange={() => setProject(item.id)} />
                    <span className="flex items-center justify-between gap-2">
                      <MapPin size={20} className="text-sky-700 dark:text-sky-300" aria-hidden="true" />
                      <span className="grid h-5 w-5 place-items-center rounded-full border border-navy-800 text-transparent group-has-[:checked]:border-sky-700 group-has-[:checked]:bg-sky-700 group-has-[:checked]:text-white">
                        <Check size={13} aria-hidden="true" />
                      </span>
                    </span>
                    <span>
                      <span className="block font-bold">{item.name}</span>
                      <span className="mt-1 block text-xs leading-relaxed text-slate-400">En Excel puede figurar como {item.excelNames}.</span>
                    </span>
                  </label>
                ))}
              </fieldset>
            ) : (
              <>
                <div className={'mt-6 flex flex-col items-center gap-3 rounded-xl border-2 border-dashed p-5 text-center motion-safe:transition-colors '
                  + (dragging ? 'border-sky-600 bg-sky-50 dark:bg-sky-500/10' : 'border-navy-800 bg-navy-900')}
                  onDragOver={event => { event.preventDefault(); if (!pending) setDragging(true); }}
                  onDragLeave={event => {
                    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
                  }}
                  onDrop={event => {
                    event.preventDefault();
                    setDragging(false);
                    if (pending) return;
                    if (event.dataTransfer.files.length > 1) {
                      setFile(null);
                      setError('Carga un solo archivo por revisión.');
                      return;
                    }
                    chooseFile(event.dataTransfer.files[0] ?? null);
                  }}>
                  <input ref={input} className="hidden" type="file" accept=".xlsx" aria-label="Archivo Excel de ensayos"
                    disabled={pending} onChange={event => {
                      chooseFile(event.target.files?.[0] ?? null);
                      event.target.value = '';
                    }} />
                  <FileSpreadsheet size={26} className="text-sky-700 dark:text-sky-300" aria-hidden="true" />
                  {file ? (
                    <p className="w-full break-words text-sm font-bold">{file.name}</p>
                  ) : (
                    <p className="text-sm font-semibold">Arrastra un Excel aquí</p>
                  )}
                  <button type="button" className={secondary} disabled={pending} onClick={() => input.current?.click()}>
                    {file ? 'Cambiar archivo' : 'Seleccionar archivo'}
                  </button>
                  <p className="text-xs text-slate-400">Formato .xlsx · Hasta 25 MiB y 25 000 registros</p>
                </div>
                {error && <p role="alert" className={errorClass + ' mt-3'}>{error}</p>}
              </>
            )}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-navy-800 bg-navy-900 px-5 py-4 sm:px-7">
            {stage === 'project' ? (
              <>
                <button type="button" className={secondary} onClick={close}>Cancelar</button>
                <button type="button" className={authPrimaryClass} disabled={!project} onClick={() => setStage('file')}>
                  Continuar <ArrowRight size={16} aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <button type="button" className={secondary} disabled={pending}
                  onClick={() => { chooseFile(null); setStage('project'); }}>
                  <ArrowLeft size={16} aria-hidden="true" /> Cambiar proyecto
                </button>
                <button type="submit" className={authPrimaryClass} disabled={!file || pending}>
                  {pending ? <LoaderCircle size={16} className="motion-safe:animate-spin" aria-hidden="true" /> : <Upload size={16} aria-hidden="true" />}
                  {pending ? 'Subiendo el archivo…' : 'Ejecutar revisión'}
                </button>
              </>
            )}
          </div>
        </form>
      </dialog>
    </>
  );
}
