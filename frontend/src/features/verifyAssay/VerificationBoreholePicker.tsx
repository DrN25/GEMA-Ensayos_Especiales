import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { API_BASE, responseError, useAuth } from '../../auth/AuthContext';

export default function VerificationBoreholePicker({ selected, onSelect }: {
  selected: string;
  onSelect: (code: string) => void;
}) {
  const { authFetch } = useAuth();
  const id = useId();
  const listId = id + '-sondajes';
  const picker = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [settled, setSettled] = useState<{ term: string; options: string[]; error?: string } | null>(null);
  const term = query.trim();
  const result = settled?.term === term ? settled : null;
  const options = result?.options ?? [];
  const activeId = open && options[active] !== undefined ? listId + '-' + active : undefined;

  useEffect(() => {
    if (!open) return;
    const request = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const url = API_BASE + '/api/ensayos/verificar/sondajes?' + new URLSearchParams({ q: term });
        const response = await authFetch(url, { signal: request.signal });
        if (!response.ok) throw await responseError(response, 'No se pudieron buscar los sondajes.');
        const suggestions: string[] = await response.json();
        if (!request.signal.aborted) setSettled({ term, options: suggestions });
      } catch (error) {
        if (!request.signal.aborted) {
          setSettled({
            term, options: [],
            error: error instanceof Error ? error.message : 'No se pudieron buscar los sondajes.',
          });
        }
      }
    }, term ? 220 : 0);
    return () => {
      window.clearTimeout(timer);
      request.abort();
    };
  }, [authFetch, open, term]);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (event.target instanceof Node && !picker.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', closeOutside, true);
    return () => document.removeEventListener('pointerdown', closeOutside, true);
  }, [open]);

  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: 'nearest' });
  }, [activeId]);

  function openSearch() {
    setQuery('');
    setActive(-1);
    setOpen(true);
  }

  function choose(code: string) {
    onSelect(code);
    setOpen(false);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Tab') {
      setOpen(false);
    } else if (event.key === 'Escape' && open) {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) openSearch();
      else if (options.length) {
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActive(index => index < 0 ? (step > 0 ? 0 : options.length - 1) :
          Math.max(0, Math.min(options.length - 1, index + step)));
      }
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      const option = options[active] ?? options.find(code => code.toLowerCase() === term.toLowerCase());
      if (option) choose(option);
    }
  }

  return (
    <div ref={picker} className="relative min-w-0 space-y-1.5"
      onBlur={event => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-300">Sondaje</label>
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input id={id} role="combobox" aria-expanded={open} aria-controls={open ? listId : undefined}
          aria-activedescendant={activeId} aria-autocomplete="list" autoComplete="off" maxLength={100}
          placeholder="Buscar por código" value={open ? query : selected}
          onFocus={() => { if (!open) openSearch(); }} onClick={() => { if (!open) openSearch(); }}
          onKeyDown={onKeyDown} onChange={event => { setQuery(event.target.value); setActive(-1); }}
          className="w-full rounded-lg border border-navy-800 bg-navy-950 py-2.5 pl-9 pr-9 text-sm font-semibold text-slate-100 placeholder:font-normal placeholder:text-slate-400 focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500" />
        <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      </div>
      {open && (
        <div className="absolute inset-x-0 z-30 rounded-lg border border-navy-800 bg-navy-950 p-1 shadow-xl">
          <ul id={listId} role="listbox" aria-label="Sondajes disponibles" aria-busy={!result} tabIndex={-1}
            className="max-h-60 overflow-y-auto overscroll-contain" onWheel={event => event.stopPropagation()}>
            {options.map((code, index) => (
              <li id={listId + '-' + index} key={code} role="option" aria-selected={code === selected}
                className={'cursor-pointer rounded-md px-3 py-2 font-mono text-sm text-slate-100 ' +
                  (index === active || code === selected ? 'bg-sky-500/15' : 'hover:bg-navy-900')}
                onMouseDown={event => event.preventDefault()} onClick={() => choose(code)}>
                {code}
              </li>
            ))}
          </ul>
          {options.length === 0 && (
            <p role="status" className="px-3 py-2 text-xs text-slate-400">
              {result ? result.error ?? 'No se encontraron sondajes.' : 'Buscando sondajes…'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
