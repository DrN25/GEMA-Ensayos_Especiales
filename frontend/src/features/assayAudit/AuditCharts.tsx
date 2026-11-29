import { summarizeAuditCharts, type AuditControlStatus, type ControlMetric } from './auditChartData';

const integer = new Intl.NumberFormat('es-PE');
const percent = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1 });

const statuses: readonly AuditControlStatus[] = ['Revisar', 'Pendiente', 'Conforme', 'No aplica'];
const colors: Record<AuditControlStatus, string> = {
  Revisar: '#be4053',
  Pendiente: '#bd850f',
  Conforme: '#158766',
  'No aplica': '#94a3b8',
};

const panel = 'rounded-2xl border border-navy-800 bg-navy-950 p-4 shadow-sm sm:p-5';

function Swatch({ status }: { status: AuditControlStatus }) {
  return <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ backgroundColor: colors[status] }} />;
}

export default function AuditCharts({ controls }: { controls: readonly ControlMetric[] }) {
  const { total, counts, categories, scale } = summarizeAuditCharts(controls);
  let offset = 0;
  const stops = statuses.filter(status => counts[status] > 0).map(status => {
    const start = offset;
    offset += counts[status];
    return colors[status] + ' ' + (start / total) + 'turn ' + (offset / total) + 'turn';
  });

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className={panel} aria-label="Controles por estado">
        <h2 className="font-black">Controles por estado</h2>
        <p className="mt-0.5 text-xs text-slate-400">{integer.format(total)} controles técnicos</p>
        <div className="mt-4 grid items-center gap-4 sm:grid-cols-[auto_minmax(0,1fr)]">
          <div aria-hidden="true"
            className="relative mx-auto grid size-36 shrink-0 place-items-center rounded-full bg-navy-900"
            style={stops.length ? { backgroundImage: 'conic-gradient(' + stops.join(', ') + ')' } : undefined}>
            <div className="grid size-28 place-content-center rounded-full bg-navy-950 text-center">
              <span className="text-2xl font-black tabular-nums text-rose-800 dark:text-rose-200">
                {total ? percent.format(counts.Revisar / total) : '—'}
              </span>
              <span className="text-xs font-bold text-slate-400">Por revisar</span>
            </div>
          </div>
          <dl className="divide-y divide-navy-800/70 text-sm">
            {statuses.map(status => (
              <div key={status} className="flex items-center justify-between gap-2 py-1.5">
                <dt className="flex items-center gap-2 font-semibold"><Swatch status={status} />{status}</dt>
                <dd className="flex items-baseline gap-3 tabular-nums">
                  <span className="font-bold">{integer.format(counts[status])}</span>
                  <span className="w-14 text-right text-xs text-slate-400">{total ? percent.format(counts[status] / total) : '—'}</span>
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className={panel} aria-label="Prioridades por categoría">
        <h2 className="font-black">Prioridades por categoría</h2>
        <p className="mt-0.5 text-xs text-slate-400">Número de controles con hallazgos o datos pendientes</p>
        {categories.length ? (
          <>
            <ul className="mt-4 space-y-2.5">
              {categories.map(({ categoria, revisar, pendiente }) => (
                <li key={categoria} className="grid grid-cols-[minmax(6rem,9rem)_minmax(0,1fr)_1.5rem] items-center gap-2 sm:gap-3">
                  <span className="text-xs font-semibold leading-tight">{categoria}</span>
                  <span className="sr-only">{revisar} por revisar, {pendiente} pendientes.</span>
                  <div aria-hidden="true" className="flex h-3.5 overflow-hidden rounded-full bg-navy-900 ring-1 ring-inset ring-navy-800">
                    {revisar > 0 && <div title={'Por revisar: ' + revisar} style={{ width: (revisar / scale * 100) + '%', backgroundColor: colors.Revisar }} />}
                    {pendiente > 0 && <div title={'Pendientes: ' + pendiente} style={{ width: (pendiente / scale * 100) + '%', backgroundColor: colors.Pendiente }} />}
                  </div>
                  <span aria-hidden="true" className="text-right text-xs font-bold tabular-nums">{integer.format(revisar + pendiente)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex flex-wrap gap-4 text-xs font-semibold text-slate-400">
              <span className="flex items-center gap-1.5"><Swatch status="Revisar" />Por revisar</span>
              <span className="flex items-center gap-1.5"><Swatch status="Pendiente" />Pendientes</span>
            </div>
          </>
        ) : (
          <p className="mt-4 rounded-xl border border-navy-800 bg-navy-900 p-3 text-sm text-slate-400">Sin controles para priorizar.</p>
        )}
      </section>
    </div>
  );
}
