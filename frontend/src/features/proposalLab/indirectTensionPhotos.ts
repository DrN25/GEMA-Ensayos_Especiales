import type { PhotoPosition } from '../reports/reportPhotos';
import type { ProposalRow } from './formats';
import photosSection from './reportTemplates/traccion-indirecta-fotos.html?raw';

const pairsPerPage = 3;

export const specimenPhotoPositions = [
  { key: 'antes', label: 'Antes' },
  { key: 'despues', label: 'Después' },
] as const;

export interface ReportSpecimen {
  id: string;
  label: string;
}

export interface SpecimenPhoto {
  src: string;
  name: string;
}

export type SpecimenPhotos = Record<string, Partial<Record<PhotoPosition, SpecimenPhoto>>>;

export function identifyIndirectTensionRows(rows: ProposalRow[]) {
  return rows.map(row => row.reportSpecimenId ? row : { ...row, reportSpecimenId: crypto.randomUUID() });
}

export function indirectTensionSpecimens(rows: readonly ProposalRow[]): ReportSpecimen[] {
  return rows.map((row, index) => ({
    id: String(row.reportSpecimenId),
    label: 'Probeta N° ' + ((typeof row.probeta === 'string' && row.probeta.trim()) || (index + 1)),
  }));
}

export function specimenPhotoSource(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la fotografía para la vista previa.'));
    reader.readAsDataURL(blob);
  });
}

export function appendIndirectTensionPhotoPages(
  document: Document,
  specimens: readonly ReportSpecimen[],
  photos: SpecimenPhotos,
) {
  const withPhotos = specimens.filter(({ id }) => photos[id]?.antes || photos[id]?.despues);
  if (!withPhotos.length) return;

  const firstPage = document.querySelector('.hoja');
  const heading = firstPage?.querySelector('.encabezado-informe');
  const footer = firstPage?.querySelector('.pie');
  const signatures = firstPage?.querySelector('.firmas-comunes');
  if (!firstPage || !heading || !footer || !signatures) return;

  const pages = [firstPage];
  const template = document.createElement('template');
  template.innerHTML = photosSection;

  for (let start = 0; start < withPhotos.length; start += pairsPerPage) {
    const page = document.createElement('article');
    const pageNumber = pages.length + 1;
    const titleId = 'titulo-reporte-pagina-' + pageNumber;
    const pageHeading = heading.cloneNode(true) as HTMLElement;
    pageHeading.querySelector('h1')?.setAttribute('id', titleId);
    page.className = 'hoja';
    page.setAttribute('aria-labelledby', titleId);

    const content = document.createElement('main');
    content.className = 'contenido';
    const section = template.content.cloneNode(true) as DocumentFragment;
    const body = section.querySelector('tbody');
    if (!body) return;
    for (const specimen of withPhotos.slice(start, start + pairsPerPage)) {
      const row = body.insertRow();
      for (const { key, label } of specimenPhotoPositions) {
        const cell = row.insertCell();
        const caption = document.createElement('p');
        caption.className = 'rotulo-foto-probeta';
        caption.textContent = specimen.label + ' ' + label;
        cell.append(caption);

        const photo = photos[specimen.id]?.[key];
        if (photo) {
          const image = document.createElement('img');
          image.src = photo.src;
          image.alt = caption.textContent;
          cell.append(image);
        } else {
          const empty = document.createElement('p');
          empty.className = 'foto-probeta-vacia';
          empty.textContent = 'Sin fotografía';
          cell.append(empty);
        }
      }
    }
    content.append(section);
    if (start + pairsPerPage >= withPhotos.length) content.append(signatures);
    page.append(pageHeading, content, footer.cloneNode(true));
    document.body.append(page);
    pages.push(page);
  }

  pages.forEach((page, index) => {
    const number = page.querySelector('[data-report-page]');
    if (number) number.textContent = (index + 1) + ' de ' + pages.length;
  });
}
