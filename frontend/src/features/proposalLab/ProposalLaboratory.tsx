import { useState } from 'react';
import { Calculator, CircleAlert, Save } from 'lucide-react';
import { summaryAssayPalette } from '../../config/summaryAssayPalette';
import DirectShearWorkspace from './corteDirecto/DirectShearWorkspace';
import TriaxialWorkspace from './triaxial/TriaxialWorkspace';
import { getExample } from './examples';
import type { RenderLaboratoryReport } from './proposalReportData';
import { simpleLaboratoryReport } from './simpleLaboratoryReport';
import { identifyIndirectTensionRows } from './indirectTensionPhotos';
import ProposalReportPreview, { type ProposalReportContext } from './ProposalReportPreview';
import {
  initialProposalRows,
  proposalAssays,
  proposalDefaults,
  proposalFormat,
  proposalLabs,
  type ProposalAssay,
  type ProposalColumn,
  type ProposalLab,
  type ProposalRow,
} from './formats';
import {
  ColumnInput,
  ProposalAssayTable,
  ProposalField,
  ProposalTableTools,
} from './ProposalTable';
import {
  buttonClass,
  fieldClass,
  proposalNumber,
  resolveProposalLithologies,
  sanitizeLithologyCode,
  type LithologyTriple,
  type ProposalLithologyState,
} from './proposalUtils';

export interface ProposalLithologyCandidate {
  desde: number;
  hasta: number;
  traslape_m: number;
  lito1: string | null;
  lito2: string | null;
  lito3: string | null;
  codigo: string;
}

export interface ProposalLithologyRef {
  intervalKey: string;
  lito1: string | null;
  lito2: string | null;
  lito3: string | null;
  fuente: 'estructural' | 'geotecnico_general' | null;
  ambiguous: boolean;
  candidates: ProposalLithologyCandidate[];
}

interface ProposalLaboratoryProps {
  sampleAssay: Exclude<ProposalAssay, 'PF'> | '';
  borehole?: string;
  project?: string;
  sampleNumber: string;
  from: string;
  to: string;
  lithologyRef?: ProposalLithologyRef;
  reportCoordinates?: ProposalReportContext['coordinates'];
}

interface SharedHeaderDetails {
  operator: string;
  date: string;
  lithologies: LithologyTriple;
  observations: string;
}

const positiveDimensions = new Set(['d', 'h', 't', 'ancho', 'largo', 'area', 'area_m', 'area_p', 'vol']);
const readonlyClass =
  fieldClass + ' read-only:bg-navy-900 read-only:cursor-default disabled:bg-navy-900 disabled:cursor-not-allowed';

function todayLocalDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function rowErrors(columns: ProposalColumn[], row: ProposalRow, location: string) {
  return columns.flatMap(column => {
    const value = row[column.key];
    if (column.calc || column.tipo !== 'num' || typeof value !== 'string' || !value.trim()) return [];

    const numeric = proposalNumber(value);
    if (numeric === null) return [`${location}: "${column.label}" no es un número válido.`];
    if (positiveDimensions.has(column.key) && numeric <= 0) return [`${location}: "${column.label}" debe ser positivo.`];
    return [];
  });
}

function resultLabels(assay: Exclude<ProposalAssay, 'CD' | 'TX'>, rows: ProposalRow[]) {
  switch (assay) {
    case 'UCS':
    case 'CE':
      return [
        'UCS (MPa)',
        'E (GPa)',
        ...(rows.some(row => proposalNumber(row.e2)) ? ['E strain gauges (GPa)'] : []),
        'ν',
      ];
    case 'TI':
      return ['σt promedio (MPa)', 'σt promedio (kg/cm²)', 'Carga promedio (kN)'];
    case 'PF':
      return [
        'Densidad natural (g/cm³)',
        'Densidad seca (g/cm³)',
        'Absorción (%)',
        'Porosidad aparente (%)',
        'Peso específico (kN/m³)',
      ];
  }
}

const chartAxes = {
  TI: ['Disco', 'σt (MPa)'],
} as const;

function LaboratoryDraft({
  lab,
  assay,
  code,
  interval,
  details,
  onObservationsChange,
  renderReport,
}: {
  lab: ProposalLab;
  assay: Exclude<ProposalAssay, 'CD' | 'TX'>;
  code: string;
  interval: [string, string];
  details: SharedHeaderDetails;
  onObservationsChange: (observations: string) => void;
  renderReport: RenderLaboratoryReport;
}) {
  const format = proposalFormat(lab, assay);
  const [header, setHeader] = useState<ProposalRow>(() => proposalDefaults(format.cabecera));
  const [rows, setRows] = useState<ProposalRow[]>(() => {
    const initial = initialProposalRows(lab, assay, format);
    return assay === 'TI' ? identifyIndirectTensionRows(initial) : initial;
  });
  function updateRows(next: ProposalRow[]) {
    setRows(assay === 'TI' ? identifyIndirectTensionRows(next) : next);
  }
  const [previewKey, setPreviewKey] = useState<string | null>(null);
  const draftKey = JSON.stringify([code, interval, details, header, rows]);
  const fresh = previewKey === draftKey;
  const stale = previewKey !== null && !fresh;
  const blankRow = () => proposalDefaults(format.columnas);
  const example = getExample(lab, assay, format.columnas);
  const errors = [
    ...(!details.date ? ['Ingresa la fecha de ensayo.'] : []),
    ...rowErrors(format.cabecera, header, 'Cabecera'),
    ...rows.flatMap((row, index) => rowErrors(format.columnas, row, `Fila ${index + 1}`)),
    ...(assay === 'CE' && !rows.some(row => proposalNumber(row.e) !== null && proposalNumber(row.nu) !== null)
      ? ['Constantes elásticas: son obligatorios E y ν en al menos una probeta.']
      : []),
  ];
  const axes = assay === 'TI' ? chartAxes.TI : null;
  const tone = assay === 'PF' ? 'bg-navy-900 text-slate-100' : summaryAssayPalette[assay === 'CE' ? 'UCS' : assay].icon;

  return (
    <div className="space-y-4">
      <aside aria-label="Formato de laboratorio" className={'space-y-1 rounded-lg border border-l-4 border-navy-800 p-3.5 ' + tone}>
        <h4 className="text-sm font-bold">Formato {lab} · {proposalAssays[assay]} · {format.titulo}</h4>
        <p className="text-xs font-semibold">{format.norma}</p>
        <p className="text-xs leading-relaxed text-slate-300">{format.notas}</p>
      </aside>

      {format.cabecera.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {format.cabecera.map(column => (
            <ProposalField key={column.key} label={column.label + (column.unidad ? ' (' + column.unidad + ')' : '')}>
              <ColumnInput
                column={column}
                value={header[column.key]}
                onChange={value => setHeader(previous => ({ ...previous, [column.key]: value }))}
              />
            </ProposalField>
          ))}
        </div>
      )}

      <ProposalTableTools assay={assay} columns={format.columnas} rows={rows} onChange={updateRows} blankRow={blankRow} example={example} />
      <ProposalAssayTable mode="edit" columns={format.columnas} rows={rows} onChange={updateRows} blankRow={blankRow} />
      {assay === 'TI' && (
        <p className="text-xs text-slate-400">
          Para calcular la resistencia TI en el reporte, ingresa la carga de rotura (kN) de cada probeta.
        </p>
      )}

      {errors.length > 0 && (
        <ul className="space-y-1 text-xs text-red-400" aria-label="Validación de datos de laboratorio">
          {errors.map(error => (
            <li key={error} className="flex items-center gap-2"><CircleAlert size={14} aria-hidden="true" />{error}</li>
          ))}
        </ul>
      )}

      {fresh && (
        <>
          <section className="space-y-2" aria-label="Vista previa de la tabla completa">
            <h4 className="text-sm font-bold text-sky-600 dark:text-sky-400">Tabla del formato con columnas calculadas</h4>
            <ProposalAssayTable mode="preview" columns={format.columnas} rows={rows} />
          </section>
          <section className="space-y-3 border-t border-navy-800 pt-4" aria-label="Resultados demostrativos">
            <h4 className="text-sm font-bold text-sky-600 dark:text-sky-400">Resultados</h4>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              Código generado <span className="rounded-md bg-navy-900 px-2 py-1 font-mono text-slate-100">{code || '—'}</span>
            </div>
            <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {resultLabels(assay, rows).map(label => (
                <div key={label} className="rounded-lg border border-navy-800 bg-navy-900/60 p-2.5">
                  <dt className="text-xs text-slate-400">{label}</dt>
                  <dd className="mt-1 font-mono text-sm text-slate-100">—</dd>
                </div>
              ))}
            </dl>
            {axes ? (
              <div
                role="img"
                aria-label={'Gráfico demostrativo · eje X: ' + axes[0] + ' · eje Y: ' + axes[1]}
                className="rounded-lg border border-dashed border-navy-800 px-3 py-4 text-xs text-slate-400"
              >
                <p className="font-semibold text-slate-100">{axes[1]} por {axes[0]}</p>
              </div>
            ) : null}
          </section>
        </>
      )}
      {stale && (
        <p role="status" className="rounded-lg border border-navy-800 px-3 py-2 text-xs text-slate-400">
          Los datos cambiaron después de la última vista previa. Pulsa Calcular para actualizarla.
        </p>
      )}

      <ProposalField label="Observaciones del ensayo">
        <textarea
          rows={2}
          maxLength={4000}
          className={fieldClass}
          value={details.observations}
          onChange={event => onObservationsChange(event.target.value)}
        />
      </ProposalField>

      <div className="flex flex-wrap items-center gap-2 border-t border-navy-800 pt-3">
        <button type="button" className={buttonClass} disabled={errors.length > 0} onClick={() => setPreviewKey(draftKey)}>
          <Calculator size={15} aria-hidden="true" /> Calcular
        </button>
        <button type="button" className={buttonClass} disabled>
          <Save size={15} aria-hidden="true" /> Guardar en registro maestro
        </button>
      </div>
      {renderReport(details.observations,
        assay === 'TI' ? { indirectTensionRows: rows }
          : assay === 'UCS' || assay === 'CE'
            ? { sections: () => simpleLaboratoryReport(assay, format, header, rows, details.operator) }
            : undefined)}
    </div>
  );
}

export default function ProposalLaboratory({
  sampleAssay,
  borehole,
  project,
  sampleNumber,
  from,
  to,
  lithologyRef,
  reportCoordinates,
}: ProposalLaboratoryProps) {
  const lab: ProposalLab = proposalLabs[0];
  const [selection, setSelection] = useState<{ source: ProposalLaboratoryProps['sampleAssay']; assay: ProposalAssay | '' }>(
    () => ({ source: sampleAssay, assay: sampleAssay }),
  );
  if (selection.source !== sampleAssay) setSelection({ source: sampleAssay, assay: sampleAssay });
  const assay = selection.source === sampleAssay ? selection.assay : sampleAssay;

  const [lithoState, setLithoState] = useState<ProposalLithologyState>(() => ({
    borehole: (borehole ?? '').trim(),
    syncedToken: '',
    values: ['', '', ''],
    manualDirty: false,
  }));

  const resolvedLitho = resolveProposalLithologies(lithoState, borehole, lithologyRef);
  if (resolvedLitho.shouldSync) {
    setLithoState(resolvedLitho.nextState);
  }
  const incomingToken = resolvedLitho.incomingToken;
  const lithologies = resolvedLitho.nextState.values;

  const [operator, setOperator] = useState('');
  const [date, setDate] = useState(() => todayLocalDate());
  const [observations, setObservations] = useState('');

  const code = [borehole?.trim().toUpperCase(), assay, sampleNumber.trim().toUpperCase()].filter(Boolean).join('-');

  const renderReport: RenderLaboratoryReport = (notes, content) => assay ? (
    <ProposalReportPreview key={assay} draft={{
      assay,
      code: borehole?.trim() && sampleNumber.trim() ? code : '',
      borehole,
      project,
      coordinates: reportCoordinates,
      from,
      to,
      executionDate: date,
      lithologies,
      observations: notes,
      ...content,
    }} />
  ) : null;

  const updateLithologyAt = (index: 0 | 1 | 2, rawValue: string) => {
    setLithoState(previous => {
      const next: LithologyTriple = [...previous.values] as LithologyTriple;
      next[index] = sanitizeLithologyCode(rawValue);
      return { ...previous, values: next, manualDirty: true };
    });
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1.3fr_1.4fr_0.7fr_0.7fr]">
        <ProposalField label="Laboratorio">
          <select aria-label="Laboratorio" className={readonlyClass} value={lab} disabled>
            {proposalLabs.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
        </ProposalField>
        <ProposalField label="Tipo de ensayo">
          <select
            aria-label="Tipo de ensayo"
            className={fieldClass}
            value={assay}
            onChange={event => setSelection({ source: sampleAssay, assay: event.target.value as ProposalAssay | '' })}
          >
            <option value="">Selecciona...</option>
            {Object.entries(proposalAssays).map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
        </ProposalField>
        <ProposalField label="Código de muestra preliminar">
          <input className={readonlyClass} readOnly value={code} placeholder="—" />
        </ProposalField>
        <ProposalField label="Desde (m)">
          <input className={readonlyClass} readOnly value={from} placeholder="—" />
        </ProposalField>
        <ProposalField label="Hasta (m)">
          <input className={readonlyClass} readOnly value={to} placeholder="—" />
        </ProposalField>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[0.9fr_1.3fr_1.8fr]">
        <ProposalField label="Fecha de ensayo">
          <input
            type="date"
            aria-label="Fecha de ensayo"
            className={fieldClass}
            value={date}
            onChange={event => setDate(event.target.value)}
          />
        </ProposalField>

        <ProposalField label="Operador">
          <input
            type="text"
            aria-label="Operador"
            className={fieldClass + ' uppercase'}
            maxLength={50}
            value={operator}
            onChange={event => setOperator(event.target.value.toUpperCase().slice(0, 50))}
          />
        </ProposalField>

        <div className="min-w-0 space-y-1.5">
          <span className="block text-xs font-semibold text-slate-400">Litología</span>
          <div className="grid grid-cols-3 gap-2">
            {([0, 1, 2] as const).map(idx => (
              <input
                key={idx}
                type="text"
                aria-label={`Litología ${idx + 1}`}
                maxLength={10}
                placeholder={`Lito ${idx + 1}`}
                className={fieldClass + ' font-mono uppercase'}
                value={lithologies[idx]}
                onChange={event => updateLithologyAt(idx, event.target.value)}
              />
            ))}
          </div>
          {lithologyRef?.ambiguous && lithologyRef.candidates.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1" role="group" aria-label="Tramos LGG en el intervalo">
              <span className="text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                Tramo cruza {lithologyRef.candidates.length} litologías:
              </span>
              {lithologyRef.candidates.map(cand => {
                const c1 = sanitizeLithologyCode(cand.lito1 ?? '');
                const c2 = sanitizeLithologyCode(cand.lito2 ?? '');
                const c3 = sanitizeLithologyCode(cand.lito3 ?? '');
                const active = lithologies[0] === c1 && lithologies[1] === c2 && lithologies[2] === c3;
                return (
                  <button
                    key={`${cand.desde}-${cand.hasta}-${cand.codigo}`}
                    type="button"
                    aria-pressed={active}
                    onClick={() =>
                      setLithoState(previous => ({
                        ...previous,
                        syncedToken: incomingToken,
                        values: [c1, c2, c3],
                        manualDirty: true,
                      }))
                    }
                    className={
                      'rounded border px-2 py-0.5 font-mono text-[11px] font-semibold transition-colors ' +
                      (active
                        ? 'border-sky-500/50 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : 'border-navy-800 bg-navy-900 text-slate-300 hover:border-sky-500/40')
                    }
                  >
                    {[c1, c2, c3].filter(Boolean).join('/')} ({cand.traslape_m.toFixed(2)} m)
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {!assay && (
        <p className="text-xs text-slate-400">
          Selecciona el tipo de ensayo para mostrar su formulario.
        </p>
      )}

      {assay === 'CD' && (
        <DirectShearWorkspace
          key={lab + ':CD'}
          renderReport={renderReport}
          code={code}
          borehole={borehole}
          project={project}
          interval={[from, to]}
          details={{
            operator,
            date,
            lito1: lithologies[0],
            lito2: lithologies[1],
            lito3: lithologies[2],
          }}
        />
      )}

      {assay === 'TX' && (
        <TriaxialWorkspace
          key={lab + ':TX'}
          renderReport={renderReport}
          code={code}
          borehole={borehole}
          project={project}
          interval={[from, to]}
          details={{
            operator,
            date,
            lito1: lithologies[0],
            lito2: lithologies[1],
            lito3: lithologies[2],
          }}
        />
      )}

      {assay && assay !== 'CD' && assay !== 'TX' && (
        <LaboratoryDraft
          key={lab + ':' + assay}
          lab={lab}
          assay={assay}
          code={code}
          interval={[from, to]}
          details={{ operator, date, lithologies, observations }}
          onObservationsChange={setObservations}
          renderReport={renderReport}
        />
      )}
    </div>
  );
}
