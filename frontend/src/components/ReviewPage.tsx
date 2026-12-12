import { useId, useState, type KeyboardEvent } from 'react';
import { ClipboardCheck, FileSpreadsheet, FileUp } from 'lucide-react';
import AssayAudit from '../features/assayAudit/AssayAudit';
import CargaRevision from '../features/cargaRevision/CargaRevision';
import ExcelReview from '../features/revisionExcel/ExcelReview';

const tabs = [
  { id: 'ensayos', label: 'Revisión de Ensayos', icon: ClipboardCheck, Panel: AssayAudit },
  { id: 'excel', label: 'Revisión de Excel', icon: FileSpreadsheet, Panel: ExcelReview },
  { id: 'carga', label: 'Carga para Revisión', icon: FileUp, Panel: CargaRevision },
] as const;

type TabId = (typeof tabs)[number]['id'];

export default function ReviewPage() {
  const id = useId();
  const [activeTab, setActiveTab] = useState<TabId>(tabs[0].id);
  const [visited, setVisited] = useState<TabId[]>([tabs[0].id]);

  function selectTab(tab: TabId) {
    setActiveTab(tab);
    setVisited(previous => previous.includes(tab) ? previous : [...previous, tab]);
  }

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    let next: number;
    switch (event.key) {
      case 'ArrowLeft':
        next = (index + tabs.length - 1) % tabs.length;
        break;
      case 'ArrowRight':
        next = (index + 1) % tabs.length;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = tabs.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    selectTab(tabs[next].id);
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-4">
      <div role="tablist" aria-label="Módulos de revisión"
        className="grid grid-cols-3 gap-1 rounded-xl border border-navy-800 bg-navy-900 p-1 sm:gap-2 sm:p-1.5">
        {tabs.map(({ id: tab, label, icon: Icon }, index) => {
          const selected = activeTab === tab;
          return (
            <button key={tab} type="button" role="tab" id={id + '-tab-' + tab}
              aria-controls={id + '-panel-' + tab} aria-selected={selected} tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(tab)} onKeyDown={event => handleTabKey(event, index)}
              className={'flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-center text-xs font-semibold leading-tight transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-600 sm:flex-row sm:gap-2 sm:px-3 sm:text-sm ' +
                (selected
                  ? 'bg-sky-100 text-sky-800 ring-1 ring-inset ring-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:ring-sky-400/30'
                  : 'text-slate-300 hover:bg-navy-950 hover:text-slate-100')}>
              <Icon size={17} className="shrink-0" aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {tabs.map(({ id: tab, Panel }) => (
        <div key={tab} role="tabpanel" id={id + '-panel-' + tab}
          aria-labelledby={id + '-tab-' + tab} hidden={activeTab !== tab} tabIndex={0}>
          {visited.includes(tab) && <Panel />}
        </div>
      ))}
    </div>
  );
}
