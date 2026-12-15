const A4 = { width: 210, height: 297 };
const pixelsPerMillimetre = 96 / 25.4;
const width = Math.ceil(A4.width * pixelsPerMillimetre);
const height = Math.ceil(A4.height * pixelsPerMillimetre);

async function drawPage(sheet: HTMLElement, css: string) {
  const document = sheet.ownerDocument;
  const wrapper = document.createElement('div');
  wrapper.className = 'report-page-root';
  const style = document.createElement('style');
  style.textContent = css.replace(/:root\b/g, '.report-page-root');
  wrapper.append(style, sheet.cloneNode(true));
  const markup = new XMLSerializer().serializeToString(wrapper);
  // Use the browser's own CSS renderer, including the polygons in the template.
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + width + '" height="' + height
    + '" viewBox="0 0 ' + (A4.width * pixelsPerMillimetre) + ' ' + (A4.height * pixelsPerMillimetre) + '">'
    + '<foreignObject width="100%" height="100%">' + markup + '</foreignObject></svg>';
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  await image.decode();

  const canvas = document.createElement('canvas');
  canvas.width = width * 2;
  canvas.height = height * 2;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('El navegador no pudo preparar el PDF.');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const result = canvas.toDataURL('image/jpeg', 0.95);
  canvas.width = canvas.height = 0;
  return result;
}

async function visitReportPages(
  html: string, visit: (sheet: HTMLElement, css: string) => void | Promise<void>,
  alreadyPaginated = false,
) {
  const frame = document.createElement('iframe');
  frame.setAttribute('sandbox', 'allow-same-origin');
  frame.setAttribute('aria-hidden', 'true');
  frame.tabIndex = -1;
  Object.assign(frame.style, { position: 'fixed', left: '-10000px', top: '0', width: width + 'px', height: height + 'px' });

  try {
    await new Promise<void>((resolve, reject) => {
      frame.onload = () => resolve();
      frame.onerror = () => reject(new Error('No se pudo cargar la plantilla del reporte.'));
      frame.srcdoc = html;
      document.body.append(frame);
    });
    const frameDoc = frame.contentDocument;
    const sheets = Array.from(frameDoc?.querySelectorAll<HTMLElement>('.hoja') ?? []);
    const [sheet] = sheets;
    if (!frameDoc || !sheet) throw new Error('La plantilla del reporte no está disponible.');

    const pageStyle = frameDoc.createElement('style');
    pageStyle.textContent = '.hoja { margin: 0; box-shadow: none; }';
    frameDoc.head.append(pageStyle);
    await frameDoc.fonts.ready;
    const css = Array.from(frameDoc.querySelectorAll('head style'), style => style.textContent).join('\n');
    const decodeImages = (page: HTMLElement) => Promise.all(Array.from(page.querySelectorAll('img'), image => image.decode()));
    const fits = (page: HTMLElement, tolerance = 0.5) => page.getBoundingClientRect().height <= A4.height * pixelsPerMillimetre + tolerance;

    if (alreadyPaginated) {
      for (const page of sheets) {
        await decodeImages(page);
        if (!fits(page, 0.6)) throw new Error('Una página de la vista previa supera el espacio disponible en A4.');
        await visit(page, css);
      }
      return;
    }

    const results = sheet.querySelector<HTMLElement>('.seccion:has(.tabla-resultados)');
    const table = results?.querySelector('tbody');
    const content = sheet.querySelector('.contenido');
    if (!results || !table || !content) throw new Error('La plantilla del reporte no está disponible.');
    await decodeImages(sheet);
    const rows = Array.from(table.rows);
    const annexes = Array.from(content.querySelectorAll('.fotos, .firmas'));
    const charts = content.querySelector('[data-report-charts]');
    const firstPageOnly = Array.from(content.querySelectorAll('[data-report-first-page]'));
    const hasPhotos = Boolean(content.querySelector('.fotos'));
    const addPage = async () => {
      if (!fits(sheet)) throw new Error('El contenido supera el espacio disponible en una página A4.');
      await visit(sheet, css);
    };
    const continueReport = async () => {
      await addPage();
      firstPageOnly.forEach(node => node.remove());
      charts?.remove();
      sheet.removeAttribute('aria-labelledby');
      sheet.setAttribute('aria-label', 'Continuación del reporte');
    };

    if (fits(sheet) && !(charts && hasPhotos)) {
      await addPage();
    } else {
      annexes.forEach(node => node.remove());
      table.replaceChildren();
      for (const row of rows) {
        table.append(row);
        if (!fits(sheet)) {
          row.remove();
          if (!table.rows.length) throw new Error('Una corrida supera el espacio disponible en A4.');
          await continueReport();
          table.replaceChildren(row);
        }
      }
      // If all results stayed on the chart page, start the photos on the next sheet.
      if (charts?.isConnected && hasPhotos) {
        await continueReport();
        results.remove();
      }
      content.append(...annexes);
      if (!fits(sheet)) {
        annexes.forEach(node => node.remove());
        if (table.isConnected && table.rows.length) await continueReport();
        results.remove();
        content.append(...annexes);
      }
      await addPage();
    }
  } finally {
    frame.remove();
  }
}

export async function createReportPreview(html: string): Promise<string> {

  const doc = new DOMParser().parseFromString(html, 'text/html');
  const pages = doc.createDocumentFragment();
  let pageNumber = 0;
  await visitReportPages(html, sheet => {
    const page = doc.importNode(sheet, true);
    const suffix = '-pagina-' + ++pageNumber;
    page.querySelectorAll('[id]').forEach(element => { element.id += suffix; });
    for (const element of [page, ...page.querySelectorAll('[aria-labelledby]')]) {
      const references = element.getAttribute('aria-labelledby');
      if (references) element.setAttribute('aria-labelledby', references.split(/\s+/).map(id => id + suffix).join(' '));
    }
    pages.append(page);
  });
  doc.body.replaceChildren(pages);
  return '<!doctype html>\n' + doc.documentElement.outerHTML;
}

export async function createReportPdf(html: string, { alreadyPaginated = false } = {}): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  let page = 0;
  await visitReportPages(html, async (sheet, css) => {
    const image = await drawPage(sheet, css);
    if (page++) pdf.addPage();
    pdf.addImage(image, 'JPEG', 0, 0, A4.width, A4.height, undefined, 'FAST');
  }, alreadyPaginated);
  return pdf.output('blob');
}

export function downloadReportBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

export async function downloadReport(html: string, reportCode: string, code: string, assayAbbreviation: string) {
  const blob = await createReportPdf(html);
  const safeCode = code.replace(/[^\p{L}\p{N}_-]/gu, '_');
  downloadReportBlob(blob, 'Informe_' + reportCode + '_' + safeCode + '_' + assayAbbreviation + '.pdf');
}
