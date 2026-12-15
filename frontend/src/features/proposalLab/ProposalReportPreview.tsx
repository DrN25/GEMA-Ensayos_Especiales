import { useId, useRef, useState, type FormEvent } from 'react';
import { Download, FileText, X } from 'lucide-react';
import { createReportPdf, downloadReportBlob } from '../reports/downloadReport';
import { optimizePhoto } from '../reports/reportPhotos';
import type { ProposalAssay } from './formats';
import { renderIndirectTensionResults } from './indirectTensionReport';
import type { ProposalReportContent } from './proposalReportData';
import laboratoryStyles from './reportTemplates/laboratorio.css?raw';
import { indirectTensionSpecimens, specimenPhotoSource, type SpecimenPhotos } from './indirectTensionPhotos';
import SpecimenPhotoFields, { type PhotoSelection } from './SpecimenPhotoFields';
import { buttonClass, fieldClass, proposalNumber } from './proposalUtils';
import template from './reportTemplates/base-a4.html?raw';
import reportStyles from './reportTemplates/reporte-a4.css?raw';
import signatureStyles from './reportTemplates/firmas.css?raw';
import compactStyles from './reportTemplates/reporte-compacto.css?raw';
import specimenPhotoStyles from './reportTemplates/fotos-probetas.css?raw';
import laboratoryLogo from '../../assets/logo-ensayos-especiales.jpeg?inline';

export interface ProposalReportContext {
  borehole?: string;
  project?: string;
  coordinates?: {
    east: string | null;
    north: string | null;
    elevation: string | null;
  };
}

interface ProposalReportDraft extends ProposalReportContext, ProposalReportContent {
  assay: ProposalAssay;
  code: string;
  from: string;
  to: string;
  executionDate: string;
  lithologies: readonly string[];
  observations: string;
}

const reportTitles: Record<ProposalAssay, string> = {
  TX: 'Ensayo de compresión triaxial',
  UCS: 'Ensayo de compresión uniaxial',
  CD: 'Ensayo de corte directo',
  TI: 'Ensayo de resistencia a la tracción indirecta',
  CE: 'Determinación de constantes elásticas',
  PF: 'Ensayo de propiedades físicas',
};

const methodOptions = ['A', 'B', 'C', 'D', 'Brasileño'];

const reportDate = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric',
});

function formatMeasurement(value: string | null | undefined) {
  return proposalNumber(value ?? '')?.toFixed(2) ?? '—';
}

function renderProposalReport(draft: ProposalReportDraft, norm: string, method: string) {
  const start = proposalNumber(draft.from);
  const end = proposalNumber(draft.to);
  const coordinates = draft.coordinates;
  const fields = {
    assay: reportTitles[draft.assay],
    reportDate: reportDate.format(new Date()),
    project: draft.project,
    code: draft.code,
    borehole: draft.borehole,
    observations: draft.observations,
    executionDate: draft.executionDate.split('-').reverse().join('/'),
    coordinates: [
      'Este ' + formatMeasurement(coordinates?.east),
      'Norte ' + formatMeasurement(coordinates?.north),
      'Elev. ' + formatMeasurement(coordinates?.elevation),
    ].join('\n'),
    lithology: draft.lithologies.map(value => value.trim()).filter(Boolean).join(' / '),
    depth: start !== null && end !== null && start >= 0 && end > start
      ? 'Desde ' + start.toFixed(2) + ' hasta ' + end.toFixed(2) + ' m'
      : '',
  };

  const document = new DOMParser().parseFromString(template, 'text/html');
  document.querySelector('.encabezado-logo img')?.setAttribute('src', laboratoryLogo);
  const reference = document.querySelector<HTMLElement>('[data-report-reference]');
  const standard = norm.trim();
  const methodName = method.trim();
  if (reference) {
    reference.textContent = [
      /^D\s?\d{3,5}\b/i.test(standard) ? 'ASTM ' + standard : standard,
      methodName && 'Método ' + methodName,
    ].filter(Boolean).join(' – ');
    reference.hidden = !reference.textContent;
  }

  const styles = document.createElement('style');
  styles.textContent = [reportStyles, signatureStyles, compactStyles].join('\n');
  if (draft.sections) styles.textContent += '\n' + laboratoryStyles;
  document.head.append(styles);
  document.querySelectorAll<HTMLElement>('[data-report-field]').forEach(element => {
    const field = element.dataset.reportField as keyof typeof fields;
    element.textContent = fields[field]?.trim() || '—';
  });
  const results = document.querySelector('[data-report-results]');
  if (draft.assay === 'TI' && results) {
    renderIndirectTensionResults(results, draft.indirectTensionRows ?? []);
    styles.textContent += '\n' + specimenPhotoStyles;
  }
  return '<!doctype html>\n' + document.documentElement.outerHTML;
}

export default function ProposalReportPreview({ draft }: { draft: ProposalReportDraft }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const methodsId = useId();
  const [report, setReport] = useState<{ html: string; filename: string } | null>(null);
  const [norm, setNorm] = useState('');
  const [method, setMethod] = useState('');
  const [photos, setPhotos] = useState<SpecimenPhotos>({});
  const [processing, setProcessing] = useState<PhotoSelection | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [reportError, setReportError] = useState('');
  const [preparing, setPreparing] = useState<'preview' | 'pdf' | null>(null);
  const request = useRef(0);
  const specimens = indirectTensionSpecimens(draft.indirectTensionRows ?? []);

  const specimenIds = new Set(specimens.map(specimen => specimen.id));
  const storedPhotos = Object.entries(photos);
  if (storedPhotos.some(([id]) => !specimenIds.has(id))) {
    setPhotos(Object.fromEntries(storedPhotos.filter(([id]) => specimenIds.has(id))));
  }

  async function selectPhoto(selection: PhotoSelection, file: File) {
    setPhotoError('');
    setProcessing(selection);
    try {
      const photo = await optimizePhoto(file);
      const src = await specimenPhotoSource(photo.blob);
      setPhotos(previous => ({
        ...previous,
        [selection.specimenId]: { ...previous[selection.specimenId], [selection.position]: { src, name: photo.name } },
      }));
    } catch (error) {
      const specimen = specimens.find(item => item.id === selection.specimenId);
      const message = error instanceof Error ? error.message : 'No se pudo preparar la fotografía.';
      setPhotoError([specimen?.label, message].filter(Boolean).join(' · '));
    } finally {
      setProcessing(null);
    }
  }

  function removePhoto({ specimenId, position }: PhotoSelection) {
    setPhotoError('');
    setPhotos(previous => {
      const pair = { ...previous[specimenId] };
      delete pair[position];
      const next = { ...previous };
      if (pair.antes || pair.despues) next[specimenId] = pair;
      else delete next[specimenId];
      return next;
    });
  }

  async function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (processing || preparing) return;
    setReportError('');
    const current = ++request.current;
    setPreparing('preview');
    try {
      let html = renderProposalReport(draft, norm, method);
      if (draft.assay === 'TI') {
        const { paginateIndirectTensionReport } = await import('./renderLaboratoryReport');
        html = await paginateIndirectTensionReport(html, specimens, photos);
      } else if (draft.sections) {
        const { paginateLaboratoryReport } = await import('./renderLaboratoryReport');
        html = await paginateLaboratoryReport(html, draft.sections());
      }
      if (request.current === current) {
        const code = draft.code.trim().replace(/[^\p{L}\p{N}_-]/gu, '_');
        const filename = ['Propuesta', draft.assay, code].filter(Boolean).join('_') + '.pdf';
        setReport({ html, filename });
      }
    } catch (error) {
      if (request.current === current) {
        setReportError(error instanceof Error ? error.message : 'No se pudo preparar la vista previa.');
      }
    } finally {
      if (request.current === current) setPreparing(null);
    }
  }

  async function downloadPdf() {
    if (!report || processing || preparing) return;
    const current = ++request.current;
    setReportError('');
    setPreparing('pdf');
    try {
      const pdf = await createReportPdf(report.html, { alreadyPaginated: true });
      if (request.current === current && dialog.current?.open) downloadReportBlob(pdf, report.filename);
    } catch (error) {
      if (request.current === current) {
        setReportError(error instanceof Error ? error.message : 'No se pudo descargar el PDF.');
      }
    } finally {
      if (request.current === current) setPreparing(null);
    }
  }

  function closePreview() {
    request.current += 1;
    setReport(null);
    setReportError('');
    setPreparing(null);
  }

  return (
    <div className="flex justify-end border-t border-navy-800 pt-3">
      <button type="button" className={buttonClass} onClick={() => dialog.current?.showModal()}>
        <FileText size={15} aria-hidden="true" /> Ver reporte
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        onClose={closePreview}
        className="m-auto w-[calc(100%-1.5rem)] max-w-5xl overflow-hidden rounded-xl border border-navy-800 bg-navy-950 p-0 text-slate-100 shadow-2xl backdrop:bg-black/50 backdrop:backdrop-blur-sm"
      >
        <div className="flex max-h-[90dvh] flex-col">
          <header className="flex shrink-0 items-center justify-between gap-3 border-b border-navy-800 px-4 py-3 sm:px-5">
            <h2 id={title} className="flex items-center gap-2 text-sm font-bold">
              <FileText size={17} aria-hidden="true" className="shrink-0 text-sky-700 dark:text-sky-400" />
              Vista previa del reporte de Propuesta de Registro
            </h2>
            <button type="button" onClick={() => dialog.current?.close()} aria-label="Cerrar vista previa"
              className="shrink-0 rounded-lg p-2 text-slate-400 hover:bg-navy-800/40 hover:text-slate-100">
              <X size={18} aria-hidden="true" />
            </button>
          </header>

          <form onSubmit={preview} className="max-h-[62dvh] min-h-0 shrink-0 space-y-3 overflow-y-auto border-b border-navy-800 px-4 py-3 sm:px-5">
            <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-300">
                <span>Norma <span className="font-normal text-slate-400">(opcional)</span></span>
                <input autoFocus type="text" value={norm} onChange={event => setNorm(event.target.value)}
                  maxLength={40} placeholder="ASTM D3967" className={fieldClass} />
              </label>
              <label className="grid min-w-0 gap-1 text-xs font-semibold text-slate-300">
                <span>Método <span className="font-normal text-slate-400">(opcional)</span></span>
                <input type="text" list={methodsId} value={method} onChange={event => setMethod(event.target.value)}
                  maxLength={100} placeholder="Selecciona o escribe un método" className={fieldClass} />
              </label>
              <datalist id={methodsId}>
                {methodOptions.map(option => <option key={option} value={option} />)}
              </datalist>
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={Boolean(processing) || preparing !== null} className={buttonClass + ' min-h-10'}>
                  {preparing === 'preview' ? 'Preparando…' : report ? 'Actualizar vista previa' : 'Ver vista previa'}
                </button>
                {report && (
                  <button type="button" onClick={() => void downloadPdf()} disabled={Boolean(processing) || preparing !== null}
                    className={buttonClass + ' min-h-10'}>
                    <Download size={15} aria-hidden="true" />
                    {preparing === 'pdf' ? 'Generando PDF…' : 'Descargar PDF'}
                  </button>
                )}
              </div>
            </div>
            {reportError && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{reportError}</p>}
            {specimens.length > 0 && (
              <SpecimenPhotoFields specimens={specimens} photos={photos} processing={processing} error={photoError}
                onSelect={(selection, file) => void selectPhoto(selection, file)} onRemove={removePhoto} />
            )}
          </form>

          {report && <iframe title="Reporte preliminar CONTROLS" sandbox="" srcDoc={report.html} className="block h-[72dvh] min-h-0 w-full bg-white" />}
        </div>
      </dialog>
    </div>
  );
}
