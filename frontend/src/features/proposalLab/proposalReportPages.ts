export function proposalReportPages(document: Document) {
  const first = document.querySelector<HTMLElement>('.hoja');
  const heading = first?.querySelector('.encabezado-informe');
  const footer = first?.querySelector('.pie');
  const signatures = first?.querySelector('.firmas-comunes');
  if (!first || !heading || !footer || !signatures) throw new Error('La plantilla común del reporte está incompleta.');

  const pages = [first];
  return {
    first,
    signatures,
    append() {
      const page = document.createElement('article');
      const titleId = 'titulo-reporte-pagina-' + (pages.length + 1);
      const pageHeading = heading.cloneNode(true) as HTMLElement;
      pageHeading.querySelector('h1')?.setAttribute('id', titleId);
      page.className = 'hoja';
      page.setAttribute('aria-labelledby', titleId);
      const content = document.createElement('main');
      content.className = 'contenido';
      page.append(pageHeading, content, footer.cloneNode(true));
      document.body.append(page);
      pages.push(page);
      return { page, content };
    },
    number() {
      pages.forEach((page, index) => {
        const number = page.querySelector('[data-report-page]');
        if (number) number.textContent = (index + 1) + ' de ' + pages.length;
      });
    },
  };
}
