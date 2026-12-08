import { useRef } from 'react';
import { Camera, ImagePlus, LoaderCircle, Trash2 } from 'lucide-react';
import type { PhotoPosition } from '../reports/reportPhotos';
import { specimenPhotoPositions, type ReportSpecimen, type SpecimenPhoto, type SpecimenPhotos } from './indirectTensionPhotos';
import { buttonClass } from './proposalUtils';

export type PhotoSelection = { specimenId: string; position: PhotoPosition };

function PhotoField({ label, photo, busy, processing, onSelect, onRemove }: {
  label: string;
  photo?: SpecimenPhoto;
  busy: boolean;
  processing: boolean;
  onSelect: (file: File) => void;
  onRemove: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" disabled={busy} aria-label={(photo ? 'Reemplazar foto · ' : 'Seleccionar foto · ') + label}
          className={buttonClass + ' px-2'} onClick={() => input.current?.click()}>
          {processing
            ? <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />
            : <ImagePlus size={14} aria-hidden="true" />}
          {processing ? 'Preparando…' : photo ? 'Reemplazar' : 'Seleccionar foto'}
        </button>
        <input ref={input} type="file" accept="image/jpeg,image/png" hidden style={{ display: 'none' }} tabIndex={-1}
          aria-label={label} disabled={busy} onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) onSelect(file);
          }} />
        {photo && (
          <button type="button" disabled={busy} onClick={onRemove} aria-label={'Quitar foto · ' + label}
            className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-500/10 disabled:opacity-50 dark:text-rose-300">
            <Trash2 size={15} aria-hidden="true" />
          </button>
        )}
      </div>
      {photo && <p className="break-all text-xs text-slate-500 dark:text-slate-400">{photo.name}</p>}
    </div>
  );
}

export default function SpecimenPhotoFields({ specimens, photos, processing, error, onSelect, onRemove }: {
  specimens: readonly ReportSpecimen[];
  photos: SpecimenPhotos;
  processing: PhotoSelection | null;
  error: string;
  onSelect: (selection: PhotoSelection, file: File) => void;
  onRemove: (selection: PhotoSelection) => void;
}) {
  return (
    <fieldset className="min-w-0 space-y-2">
      <legend className="flex items-center gap-2 text-sm font-bold">
        <Camera size={16} aria-hidden="true" className="text-sky-700 dark:text-sky-400" />
        Registro Fotográfico
      </legend>
      <p className="text-xs text-slate-500 dark:text-slate-400">Fotos opcionales en formato JPEG o PNG.</p>
      {error && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{error}</p>}
      <div className="max-h-[min(28dvh,14rem)] overflow-auto rounded-lg border border-navy-800">
        <table className="w-full table-fixed text-left text-xs">
          <thead className="sticky top-0 z-10 bg-navy-900 text-slate-300">
            <tr>
              <th scope="col" className="w-1/5 px-2.5 py-2">Probeta</th>
              {specimenPhotoPositions.map(({ key, label }) => <th scope="col" key={key} className="px-2.5 py-2">{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {specimens.map(specimen => (
              <tr key={specimen.id} className="border-t border-navy-800 align-top">
                <th scope="row" className="break-words px-2.5 py-2.5 font-semibold">{specimen.label}</th>
                {specimenPhotoPositions.map(({ key, label }) => {
                  const selection = { specimenId: specimen.id, position: key };
                  return (
                    <td key={key} className="px-2.5 py-2">
                      <PhotoField label={specimen.label + ' ' + label} photo={photos[specimen.id]?.[key]}
                        busy={Boolean(processing)} processing={processing?.specimenId === specimen.id && processing.position === key}
                        onSelect={file => onSelect(selection, file)} onRemove={() => onRemove(selection)} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </fieldset>
  );
}
