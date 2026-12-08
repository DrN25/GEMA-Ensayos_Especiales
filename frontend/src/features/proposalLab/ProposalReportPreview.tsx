import { useId, useRef, useState, type FormEvent } from 'react';
import { FileText, X } from 'lucide-react';
import type { ProposalAssay } from './formats';
import { buttonClass, fieldClass, proposalNumber } from './proposalUtils';
import template from './reportTemplates/base-a4.html?raw';
import reportStyles from './reportTemplates/reporte-a4.css?raw';
import signatureStyles from './reportTemplates/firmas.css?raw';
import compactStyles from './reportTemplates/reporte-compacto.css?raw';
import laboratoryLogo from './reportTemplates/logo-laboratorio.jpeg?inline';

export interface ProposalReportContext {
  borehole?: string;
  project?: string;
  coordinates?: {
    east: string | null;
    north: string | null;
    elevation: string | null;
  };
}

interface ProposalReportDraft extends ProposalReportContext {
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
  document.head.append(styles);
  document.querySelectorAll<HTMLElement>('[data-report-field]').forEach(element => {
    const field = element.dataset.reportField as keyof typeof fields;
    element.textContent = fields[field]?.trim() || '—';
  });
  return '<!doctype html>\n' + document.documentElement.outerHTML;
}

export default function ProposalReportPreview({ draft }: { draft: ProposalReportDraft }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const methodsId = useId();
  const [html, setHtml] = useState('');
  const [norm, setNorm] = useState('');
  const [method, setMethod] = useState('');

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setHtml(renderProposalReport(draft, norm, method));
  }

  return (
    <div className="flex justify-end border-t border-navy-800 pt-3">
      <button type="button" className={buttonClass} onClick={() => dialog.current?.showModal()}>
        <FileText size={15} aria-hidden="true" /> Ver reporte
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={title}
        onClose={() => setHtml('')}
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

          <form onSubmit={preview} className="grid shrink-0 items-end gap-3 border-b border-navy-800 px-4 py-3 sm:grid-cols-[1fr_1fr_auto] sm:px-5">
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
            <button type="submit" className={buttonClass + ' min-h-10 justify-self-start sm:justify-self-auto'}>
              {html ? 'Actualizar vista previa' : 'Ver vista previa'}
            </button>
          </form>

          {html && <iframe title="Reporte preliminar CONTROLS" sandbox="" srcDoc={html} className="block h-[72dvh] min-h-0 w-full bg-white" />}
        </div>
      </dialog>
    </div>
  );
}
