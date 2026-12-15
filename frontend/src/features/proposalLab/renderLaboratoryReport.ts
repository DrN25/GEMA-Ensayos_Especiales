import type { ReportBlock, ReportSection, ReportValue } from './proposalReportData';
import { proposalReportPages } from './proposalReportPages';
import { appendIndirectTensionPhotoPages, type ReportSpecimen, type SpecimenPhotos } from './indirectTensionPhotos';

const a4Height = 297 * 96 / 25.4;

function fitsPage(page: HTMLElement) {
  return page.getBoundingClientRect().height <= a4Height + 0.6;
}

function text(value: ReportValue) {
  if (typeof value === 'number') return Number.isFinite(value) ? Number(value.toFixed(4)).toString() : '—';
  if (typeof value === 'boolean') return value ? 'Sí' : 'No';
  return value?.trim() || '—';
}

function titledBlock(document: Document, title: string) {
  const block = document.createElement('div');
  block.className = 'laboratorio-bloque';
  if (title) {
    const heading = document.createElement('h4');
    heading.textContent = title;
    block.append(heading);
  }
  return block;
}

function fieldBlock(document: Document, report: Extract<ReportBlock, { kind: 'fields' }>) {
  const block = titledBlock(document, report.title);
  const fields = document.createElement('dl');
  fields.className = 'laboratorio-campos';
  for (const [label, value] of report.fields) {
    const item = document.createElement('div');
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = text(value);
    if (detail.textContent.length > 120) item.className = 'laboratorio-campo-largo';
    item.append(term, detail);
    fields.append(item);
  }
  block.append(fields);
  return block;
}

function noteBlock(document: Document, text: string) {
  const paragraph = document.createElement('p');
  paragraph.className = 'laboratorio-nota';
  paragraph.textContent = text;
  return paragraph;
}

function tableBlock(document: Document, report: Extract<ReportBlock, { kind: 'table' }>) {
  const block = titledBlock(document, report.title);
  if (!report.rows.length) {
    block.append(noteBlock(document, 'Sin filas disponibles.'));
    return { block, body: null };
  }

  const table = document.createElement('table');
  table.className = 'tabla-resultados laboratorio-tabla';
  table.setAttribute('aria-label', report.title);
  const header = table.createTHead().insertRow();
  for (const label of report.headers) {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = label;
    header.append(th);
  }
  block.append(table);
  return { block, body: table.createTBody() };
}

async function chartBlocks(document: Document, report: Extract<ReportBlock, { kind: 'charts' }>, prefix: string) {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const parsed = new DOMParser().parseFromString(renderToStaticMarkup(report.content, { identifierPrefix: prefix }), 'text/html');
  const plots = parsed.querySelectorAll<SVGSVGElement>('svg[role="img"]');
  return Array.from(plots, plot => {
    const figure = document.createElement('figure');
    figure.className = 'laboratorio-grafico';
    const title = parsed.getElementById(plot.getAttribute('aria-labelledby') ?? '')?.textContent ?? 'Gráfico del ensayo';
    const caption = document.createElement('figcaption');
    caption.textContent = title;
    plot.removeAttribute('aria-labelledby');
    plot.setAttribute('aria-label', title);
    figure.append(caption, document.importNode(plot, true));
    if (report.legend.length) {
      const legend = document.createElement('ul');
      for (const series of report.legend) {
        const item = document.createElement('li');
        const marker = document.createElement('span');
        marker.style.backgroundColor = series.color;
        item.append(marker, series.label);
        legend.append(item);
      }
      figure.append(legend);
    }
    return figure;
  });
}

async function layoutReport(html: string, arrange: (document: Document) => void | Promise<void>): Promise<string> {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  Object.assign(frame.style, {
    position: 'fixed', top: '0', left: '-10000px', width: '794px', height: a4Height + 'px',
  });

  try {
    await new Promise<void>((resolve, reject) => {
      frame.onload = () => resolve();
      frame.onerror = () => reject(new Error('No se pudo cargar la plantilla.'));
      frame.srcdoc = html;
      document.body.append(frame);
    });
    const doc = frame.contentDocument;
    if (!doc) throw new Error('No se pudo preparar la vista previa.');
    await doc.fonts.ready;
    await arrange(doc);
    return '<!doctype html>\n' + doc.documentElement.outerHTML;
  } finally {
    frame.remove();
  }
}

export function paginateLaboratoryReport(html: string, sections: ReportSection[]): Promise<string> {
  return layoutReport(html, async doc => {
    const pages = proposalReportPages(doc);
    const results = pages.first.querySelector('[data-report-results]');
    if (!results) throw new Error('Falta el bloque de resultados del reporte.');
    results.replaceChildren();
    pages.signatures.remove();
    let currentPage = pages.first;
    let content = results;
    let currentTitle = '';
    let chartIndex = 0;
    const fits = () => fitsPage(currentPage);

    function startSection(title: string, newPage: boolean) {
      if (newPage) {
        const next = pages.append();
        currentPage = next.page;
        content = next.content;
      }
      currentTitle = title;
      const heading = doc.createElement('h3');
      heading.className = 'laboratorio-seccion';
      heading.textContent = title;
      content.append(heading);
    }

    function continueSection() {
      const heading = content.querySelector('.laboratorio-seccion');
      if (content.children.length === 1) heading?.remove();
      startSection(currentTitle.replace(/ \(continuación\)$/, '') + ' (continuación)', true);
    }

    function place(block: HTMLElement) {
      content.append(block);
      if (fits()) return;
      block.remove();
      continueSection();
      content.append(block);
      if (!fits()) throw new Error('Un bloque de Laboratorio supera el espacio de una hoja A4.');
    }

    for (const [index, section] of sections.entries()) {
      startSection(section.title, index > 0);
      for (const block of section.blocks) {
        if (block.kind === 'fields') place(fieldBlock(doc, block));
        if (block.kind === 'note') place(noteBlock(doc, block.text));
        if (block.kind === 'charts') {
          for (const figure of await chartBlocks(doc, block, 'reporte-' + ++chartIndex)) place(figure);
        }
        if (block.kind === 'table') {
          let table = tableBlock(doc, block);
          place(table.block);
          for (const values of block.rows) {
            const row = doc.createElement('tr');
            for (const value of values) row.insertCell().textContent = text(value);
            table.body?.append(row);
            if (fits()) continue;
            row.remove();
            if (!table.body?.rows.length) table.block.remove();
            continueSection();
            table = tableBlock(doc, block);
            table.body?.append(row);
            content.append(table.block);
            if (!fits()) throw new Error('Una fila de Laboratorio supera el espacio de una hoja A4.');
          }
        }
      }
    }

    content.append(pages.signatures);
    if (!fits()) pages.append().content.append(pages.signatures);
    pages.number();
  });
}

export function paginateIndirectTensionReport(
  html: string, specimens: readonly ReportSpecimen[], photos: SpecimenPhotos,
): Promise<string> {
  return layoutReport(html, doc => {
    const pages = proposalReportPages(doc);
    const firstContent = pages.first.querySelector<HTMLElement>('.contenido');
    const results = firstContent?.querySelector('[data-report-results]');
    const firstTable = results?.querySelector<HTMLTableElement>('.tabla-resultados');
    const firstBody = firstTable?.tBodies[0];
    const summary = results?.querySelector('.resumen-ti');
    if (!firstContent || !results || !firstTable || !firstBody || !summary) {
      throw new Error('Falta la tabla de resultados de Tracción Indirecta.');
    }

    pages.signatures.remove();
    let page = pages.first;
    let content = firstContent;
    const addPage = () => {
      const next = pages.append();
      page = next.page;
      content = next.content;
    };

    if (!fitsPage(page)) {
      summary.remove();
      const rows = Array.from(firstBody.rows);
      firstBody.replaceChildren();
      const tableHeader = firstTable.cloneNode(true) as HTMLTableElement;
      let table = firstTable;
      let body = firstBody;
      for (const row of rows) {
        body.append(row);
        if (fitsPage(page)) continue;
        row.remove();
        if (!body.rows.length) table.remove();
        addPage();
        table = tableHeader.cloneNode(true) as HTMLTableElement;
        content.append(table);
        body = table.tBodies[0];
        body.append(row);
        if (!fitsPage(page)) throw new Error('Una probeta supera el espacio de una hoja A4.');
      }

      (page === pages.first ? results : content).append(summary);
      if (!fitsPage(page)) {
        addPage();
        content.append(summary);
      }
    }

    if (!appendIndirectTensionPhotoPages(doc, pages, specimens, photos)) {
      content.append(pages.signatures);
      if (!fitsPage(page)) pages.append().content.append(pages.signatures);
    }
    pages.number();
  });
}
