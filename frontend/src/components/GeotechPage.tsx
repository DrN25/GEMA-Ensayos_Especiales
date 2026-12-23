import React, { useEffect, useState, useMemo } from 'react';
import { FileSpreadsheet, Download, Plus, Trash2, Search, SlidersHorizontal, ChevronDown } from 'lucide-react';
import { API_BASE, useAuth } from '../auth/AuthContext';
import DataGrid from './DataGrid';
import { COLUMNS_CONFIG } from '../utils/columnsConfig';
import { getGridVersion } from '../features/grid/flags';
import { VirtualizedGrid } from '../features/grid/VirtualizedGrid';


interface GeotechPageProps {
    moduleName: string;
    records: Record<string, any>[];
    setRecords: React.Dispatch<React.SetStateAction<Record<string, any>[]>>;
    onOpenImport: () => void;
    onOpenExport: () => void;
    highlightedCell: { idd: number; field: string } | null;
    clearHighlight: () => void;
    onFocusField: (idd: number, field: string, tab: string) => void;
    proyectosList?: { nombre: string }[]; // Lista de proyectos activos
    page?: number;
    pageSize?: number;
    totalPages?: number;
    totalRecords?: number;
    totalBoreholes?: number;
    onPageChange?: (page: number) => void;
    onPageSizeChange?: (pageSize: number) => void;
    filters?: GridFilters;
    catalogRevision: number;
    filtersDisabled: boolean;
    localRecords: boolean;
    onFilterChange: (filters: GridFilters) => void;
    isLoading?: boolean;
    onDeleteRow?: (id: number) => void;
    onClearDatabase?: () => void;
}

const EMPTY_FILTERS = { sondaje: '', muestra: '', laboratorio: '', campana: '', clave_tipo: '', proyecto: '', sector: '' };
export type GridFilters = typeof EMPTY_FILTERS;

const ADVANCED_FIELDS = [
    { key: 'campana', label: 'Campaña de perforación', all: 'Todas las campañas' },
    { key: 'clave_tipo', label: 'Tipo de ensayo', all: 'Todos los tipos' },
    { key: 'proyecto', label: 'Proyecto', all: 'Todos los proyectos' },
    { key: 'sector', label: 'Sector', all: 'Todos los sectores' },
] as const;

const TYPE_LABELS: Partial<Record<string, string>> = {
    UCS: 'Compresión uniaxial (UCS)', CE: 'Constantes elásticas (CE)', TI: 'Tracción indirecta (TI)',
    CD: 'Corte directo (CD)', TX: 'Compresión triaxial (TX)', PF: 'Propiedades físicas (PF)',
};
const FILTER_CONTROL = 'w-full min-w-0 rounded-xl border border-navy-800 bg-navy-900 px-2.5 py-1.5 text-slate-100 outline-none transition-colors focus:border-sky-500 disabled:opacity-60';

const TITLE_MAP: Record<string, string> = {
    registro_maestro: "Registro Maestro Geotécnico",
    ucs: "Módulo de Compresión Uniaxial (UCS)",
    elasticas: "Constantes Elásticas de Roca",
    traccion: "Tracción Indirecta (Ensayo Brasileño)",
    corte: "Corte Directo en Discontinuidades",
    triaxial: "Compresión Triaxial",
    propiedades: "Propiedades Físicas Geométricas"
};

export default function GeotechPage({
    moduleName,
    records,
    setRecords,
    onOpenImport,
    onOpenExport,
    highlightedCell,
    clearHighlight,
    onFocusField,
    proyectosList = [],
    page = 1,
    pageSize = 50,
    totalPages = 1,
    totalRecords,
    totalBoreholes,
    onPageChange,
    onPageSizeChange,
    filters = EMPTY_FILTERS,
    catalogRevision,
    filtersDisabled,
    localRecords,
    onFilterChange,
    isLoading = false,
    onDeleteRow,
    onClearDatabase
}: GeotechPageProps) {
    const { authFetch } = useAuth();
    const [draft, setDraft] = useState(filters);
    const [showAdvanced, setShowAdvanced] = useState(() => ADVANCED_FIELDS.some(({ key }) => Boolean(filters[key])));
    const [options, setOptions] = useState<Partial<Record<keyof GridFilters, string[]>>>({});
    const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading');
    const [catalogRetry, setCatalogRetry] = useState(0);

    useEffect(() => {
        if (filtersDisabled) return;
        const request = new AbortController();
        authFetch(`${API_BASE}/api/ensayos/filtros?` + new URLSearchParams({ modulo: moduleName }), {
            signal: request.signal,
        }).then(response => {
            if (!response.ok) throw new Error('No se pudieron cargar las opciones.');
            return response.json();
        }).then(data => {
            if (request.signal.aborted) return;
            setOptions(data);
            setCatalogStatus('ready');
        }).catch(() => {
            if (!request.signal.aborted) setCatalogStatus('error');
        });
        return () => request.abort();
    }, [authFetch, moduleName, filtersDisabled, catalogRetry, catalogRevision]);

    const filteredRecords = useMemo(() => {
        if (!localRecords || moduleName === 'registro_maestro') return records;
        const assayColumns = COLUMNS_CONFIG.filter(column => column.module === moduleName);
        return records.filter(row => assayColumns.some(({ dbName }) => row[dbName] != null && row[dbName] !== ''));
    }, [records, moduleName, localRecords]);

    const isMaster = moduleName === 'registro_maestro';
    const advancedCount = ADVANCED_FIELDS.filter(({ key }) => filters[key]).length;
    const uniqueBoreholes = useMemo(
        () => new Set(filteredRecords.map(r => String(r.sondaje ?? '').trim().toLowerCase()).filter(Boolean)).size,
        [filteredRecords],
    );
    const updateDraft = (key: keyof GridFilters, value: string) => setDraft(current => ({ ...current, [key]: value }));
    const filterSelect = (key: keyof GridFilters, label: string, all: string) => {
        const choices = new Set(options[key] ?? []);
        if (draft[key]) choices.add(draft[key]);
        const displayValue = (value: string) => key === 'clave_tipo' ? TYPE_LABELS[value] ?? value : value;
        const ordered = [...choices].sort((a, b) => key === 'campana'
            ? b.localeCompare(a, 'es', { numeric: true }) : displayValue(a).localeCompare(displayValue(b), 'es', { numeric: true }));
        return (
            <label key={key} className="block min-w-0 space-y-1">
                <span className="block text-[11px] font-bold text-slate-400">{label}</span>
                <select value={draft[key]} onChange={event => updateDraft(key, event.target.value)}
                    disabled={filtersDisabled} className={FILTER_CONTROL}>
                    <option value="">{all}</option>
                    {ordered.map(value => <option key={value} value={value}>{displayValue(value)}</option>)}
                </select>
            </label>
        );
    };

    return (
        <div className="space-y-4 text-left select-none animate-fade-in text-xs font-semibold view-dashboard view-geotech">
            {/* Cabecera de Página */}
            <div className="glass-panel flex flex-wrap justify-between items-center bg-navy-950/20 border border-navy-800 p-4 rounded-2xl gap-3 text-xs shadow-md">
                <div>
                    <h4 className="text-sm font-black text-slate-100 uppercase tracking-wider">{TITLE_MAP[moduleName]}</h4>
                    <p className="text-[11px] text-slate-400 font-normal">Consulta y edición de ensayos</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {isMaster && (
                        <>
                            <button
                                onClick={() => {
                                    const nextId = records.length > 0 ? Math.max(...records.map(r => Number(r.idd) || 0)) + 1 : 1;
                                    const newRec = { idd: nextId, sondaje: '', codigo_muestra: '', laboratorio: '', dia: new Date().getDate(), mes: 'Enero', anio: new Date().getFullYear(), proyecto: proyectosList[0]?.nombre || '' };
                                    setRecords([...records, newRec]);
                                    setTimeout(() => onFocusField(nextId, 'sondaje', 'registro_maestro'), 100);
                                }}
                                className="flex items-center gap-1.5 bg-sky-500 hover:bg-sky-400 text-slate-950 px-3.5 py-1.5 rounded-xl text-xs font-black transition-all active:scale-95 shadow-md shadow-sky-500/20"
                            >
                                <Plus size={13} />
                                <span>Nuevo Registro</span>
                            </button>
                            <button
                                onClick={onOpenImport}
                                className="flex items-center gap-1.5 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95"
                            >
                                <FileSpreadsheet size={13} />
                                <span>Importar Excel</span>
                            </button>
                            {onClearDatabase && (
                                <button
                                    type="button"
                                    onClick={onClearDatabase}
                                    className="flex items-center gap-1.5 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95"
                                    title="Elimina todos los registros de la base de datos para pruebas limpias de importación"
                                >
                                    <Trash2 size={13} />
                                    <span>Vaciar BD (Pruebas)</span>
                                </button>
                            )}
                        </>
                    )}
                    <button
                        onClick={onOpenExport}
                        className="flex items-center gap-1.5 bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 border border-sky-500/30 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all shadow-sm active:scale-95"
                    >
                        <Download size={13} />
                        <span>Exportar Excel</span>
                    </button>
                </div>
            </div>

            <form onSubmit={event => {
                event.preventDefault();
                if (!filtersDisabled && !isLoading) onFilterChange(draft);
            }} className="glass-panel space-y-3 rounded-2xl border border-navy-800 bg-navy-950/20 p-4 shadow-md">
                <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3 xl:grid-cols-[repeat(3,minmax(0,1fr))_auto]">
                    <label className="block min-w-0 space-y-1">
                        <span className="block text-[11px] font-bold text-slate-400">Sondaje</span>
                        <input type="search" placeholder="Ej. FEGT21-006" value={draft.sondaje}
                            disabled={filtersDisabled} onChange={event => updateDraft('sondaje', event.target.value)} className={FILTER_CONTROL} />
                    </label>
                    <label className="block min-w-0 space-y-1">
                        <span className="block text-[11px] font-bold text-slate-400">Muestra</span>
                        <input type="search" placeholder="Código de muestra" value={draft.muestra}
                            disabled={filtersDisabled} onChange={event => updateDraft('muestra', event.target.value)} className={FILTER_CONTROL} />
                    </label>
                    {filterSelect('laboratorio', 'Laboratorio', 'Todos los laboratorios')}
                    <div className="flex flex-wrap items-center gap-2 sm:col-span-3 xl:col-span-1">
                        <button type="button" aria-expanded={showAdvanced} aria-controls="geotech-advanced-filters"
                            onClick={() => setShowAdvanced(open => !open)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-navy-800 bg-navy-900 px-3 py-1.5 text-slate-300 transition-colors hover:border-sky-500/50">
                            <SlidersHorizontal size={13} aria-hidden="true" />
                            Más filtros
                            {advancedCount > 0 && <span className="rounded-md bg-sky-500/15 px-1.5 text-sky-400">{advancedCount}</span>}
                            <ChevronDown size={13} aria-hidden="true" className={showAdvanced ? 'rotate-180' : ''} />
                        </button>
                        <button type="submit" disabled={filtersDisabled || isLoading}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-1.5 font-black text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-50">
                            <Search size={13} aria-hidden="true" />
                            Buscar
                        </button>
                        <button type="button" disabled={filtersDisabled || isLoading} onClick={() => {
                            setDraft(EMPTY_FILTERS);
                            onFilterChange(EMPTY_FILTERS);
                        }} className="rounded-xl px-2 py-1.5 text-slate-400 hover:text-slate-100 disabled:opacity-50">
                            Limpiar
                        </button>
                    </div>
                </div>
                <div id="geotech-advanced-filters" hidden={!showAdvanced} className="border-t border-navy-800 pt-3">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                        {ADVANCED_FIELDS.filter(field => isMaster || field.key !== 'clave_tipo')
                            .map(({ key, label, all }) => filterSelect(key, label, all))}
                    </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-navy-800 pt-2.5">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-slate-400" role="status">
                        <span>Sondajes <strong className="ml-1 tabular-nums text-slate-100">
                            {isLoading ? '—' : (totalBoreholes ?? uniqueBoreholes).toLocaleString('es-PE')}
                        </strong></span>
                        <span>Filas <strong className="ml-1 tabular-nums text-sky-400">
                            {isLoading ? '—' : (localRecords ? filteredRecords.length : totalRecords ?? filteredRecords.length).toLocaleString('es-PE')}
                        </strong></span>
                    </div>
                    {filtersDisabled && <span className="text-slate-400">Filtros disponibles al consultar los registros guardados en la base activa.</span>}
                    {!filtersDisabled && catalogStatus === 'loading' && <span className="text-slate-400">Cargando opciones…</span>}
                    {!filtersDisabled && catalogStatus === 'error' && (
                        <button type="button" className="text-sky-400 underline" onClick={() => {
                            setCatalogStatus('loading');
                            setCatalogRetry(value => value + 1);
                        }}>Reintentar carga de opciones</button>
                    )}
                </div>
            </form>

            {/* Grilla Principal - v1 clásica o v2 virtualizada de alto rendimiento */}
            {getGridVersion() === 'v2' ? (
                <VirtualizedGrid
                    key={moduleName}
                    moduleName={moduleName}
                    initialRecords={filteredRecords}
                    proyectosList={proyectosList}
                    onDeleteRow={onDeleteRow ? onDeleteRow : (id) => setRecords(prev => prev.filter(r => r.idd !== id))}
                    height="calc(100vh - 385px)"
                    page={page}
                    pageSize={pageSize}
                    totalPages={totalPages}
                    totalRecords={totalRecords}
                    onPageChange={onPageChange}
                    onPageSizeChange={onPageSizeChange}
                    isLoading={isLoading}
                />
            ) : (
                <DataGrid
                    moduleName={moduleName}
                    records={filteredRecords}
                    setRecords={setRecords}
                    onAddRow={() => { }}
                    onDeleteRow={onDeleteRow ? onDeleteRow : (id) => setRecords(prev => prev.filter(r => r.idd !== id))}
                    onInsertRowBelow={(idx) => {
                        const parent = filteredRecords[idx];
                        const nextId = Math.max(...records.map(r => Number(r.idd) || 0)) + 1;
                        const newRow = { idd: nextId, sondaje: parent?.sondaje || '', codigo_muestra: '', laboratorio: parent?.laboratorio || '', dia: parent?.dia || 1, mes: parent?.mes || 'Enero', anio: parent?.anio || new Date().getFullYear(), proyecto: parent?.proyecto || '' };
                        const updated = [...records];
                        updated.splice(idx + 1, 0, newRow);
                        setRecords(updated);
                    }}
                    highlightedCell={highlightedCell}
                    clearHighlight={clearHighlight}
                    proyectosList={proyectosList}
                    page={page}
                    pageSize={pageSize}
                    totalPages={totalPages}
                    totalRecords={totalRecords}
                    onPageChange={onPageChange}
                    onPageSizeChange={onPageSizeChange}
                    isLoading={isLoading}
                />
            )}
        </div>
    );
}
