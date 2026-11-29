import React, { useState, useRef, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import { X, FileSpreadsheet, Upload, AlertTriangle, Check, ArrowRight, Filter, CheckCircle2, ChevronDown, ChevronRight } from 'lucide-react';
import { COLUMNS_CONFIG, type ColumnDef } from '../utils/columnsConfig';
import { assayImportRows, assayImportSheet, importBorehole, type AssayImportSheet } from '../utils/assayExcelImport';

interface ExcelImportModalProps {
    isOpen: boolean;
    onClose: () => void;
    onImport: (importedData: Record<string, any>[]) => void;
}

const MODULE_GROUPS: Record<string, string> = {
    common: "Datos Comunes de Campo",
    ucs: "Compresión Uniaxial (UCS)",
    elasticas: "Constantes Elásticas",
    traccion: "Tracción Indirecta (Brasileño)",
    corte: "Corte Directo en Discontinuidades",
    triaxial: "Compresión Triaxial",
    propiedades: "Propiedades Físicas"
};

export default function ExcelImportModal({ isOpen, onClose, onImport }: ExcelImportModalProps) {
    const [file, setFile] = useState<File | null>(null);
    const [sheets, setSheets] = useState<string[]>([]);
    const [selectedSheet, setSelectedSheet] = useState<string>('');
    const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);

    const [source, setSource] = useState<AssayImportSheet | null>(null);
    const [mappings, setMappings] = useState<Record<string, number>>({});
    const [sheetError, setSheetError] = useState('');

    const parsed = useMemo(() => source ? assayImportRows(source, mappings) : null, [source, mappings]);
    const importedState = parsed?.rows;
    const excelHeaders = source?.labels ?? [];
    const mappedColumns = new Map(Object.entries(mappings).map(([field, index]) => [index, field]));
    const unassignedHeaders = excelHeaders.filter((label, index) => !mappedColumns.has(index) && !label.endsWith(': [Vacío]'));
    const [importMode, setImportMode] = useState<'single' | 'all'>('single');
    const [selectedSondajes, setSelectedSondajes] = useState<string[]>([]);

    // Estado del Accordion para el mapeo lateral por secciones
    const [openAccordions, setOpenAccordions] = useState<Record<string, boolean>>({
        common: true,
        ucs: false,
        elasticas: false,
        traccion: false,
        corte: false,
        triaxial: false,
        propiedades: false
    });

    // Estados de Confirmaciones Internas
    const [showConfirmMasivo, setShowConfirmMasivo] = useState<boolean>(false);
    const [showSuccessOverlay, setShowSuccessOverlay] = useState<boolean>(false);
    const [successCount, setSuccessCount] = useState<number>(0);
    const [isParsingFile, setIsParsingFile] = useState<boolean>(false);

    const fileInputRef = useRef<HTMLInputElement>(null);

    const resetState = () => {
        setFile(null);
        setSheets([]);
        setSelectedSheet('');
        setWorkbook(null);
        setSource(null);
        setMappings({});
        setSheetError('');
        setImportMode('single');
        setSelectedSondajes([]);
        setShowConfirmMasivo(false);
        setShowSuccessOverlay(false);
        setSuccessCount(0);
        setIsParsingFile(false);
        setOpenAccordions({
            common: true,
            ucs: false,
            elasticas: false,
            traccion: false,
            corte: false,
            triaxial: false,
            propiedades: false
        });
    };

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFile = e.target.files?.[0];
        e.target.value = '';
        if (!selectedFile) return;
        loadWorkbook(selectedFile);
    };

    const loadWorkbook = (selectedFile: File) => {
        resetState();
        setFile(selectedFile);
        setIsParsingFile(true);
        const reader = new FileReader();
        reader.onload = (evt) => {
            setTimeout(() => {
                try {
                    const data = new Uint8Array(evt.target?.result as ArrayBuffer);
                    const wb = XLSX.read(data, { type: 'array' });
                    setWorkbook(wb);
                    setSheets(wb.SheetNames);
                    processSheet(wb, wb.SheetNames[0]);
                } catch (err) {
                    resetState();
                    setSheetError('No se pudo leer el libro de Excel.');
                } finally {
                    setIsParsingFile(false);
                }
            }, 30);
        };
        reader.onerror = () => {
            resetState();
            setSheetError('No se pudo leer el archivo seleccionado.');
        };
        reader.readAsArrayBuffer(selectedFile);
    };

    const processSheet = (wb: XLSX.WorkBook, sheetName: string) => {
        setSource(null);
        setMappings({});
        setSelectedSondajes([]);
        setSheetError('');
        setSelectedSheet(sheetName);
        try {
            const prepared = assayImportSheet(wb.Sheets[sheetName]);
            setSource(prepared);
            setMappings(prepared.mappings);
        } catch (error) {
            setSheetError(error instanceof Error ? error.message : 'No se pudo leer la hoja.');
        }
    };

    const handleMappingChange = (dbName: string, colIdx: number) => {
        setMappings(prev => {
            const next = { ...prev };
            if (colIdx < 0) delete next[dbName];
            else if (!Object.entries(prev).some(([field, index]) => field !== dbName && index === colIdx)) next[dbName] = colIdx;
            return next;
        });
    };

    const detectedSondajes = useMemo(() => {
        const map = new Map<string, number>();
        importedState?.forEach(row => {
            const name = importBorehole(row);
            map.set(name, (map.get(name) ?? 0) + 1);
        });
        return Array.from(map.entries())
            .map(([name, count]) => ({ name, count }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }, [importedState]);

    useEffect(() => {
        setSelectedSondajes(current => {
            const available = new Set(detectedSondajes.map(item => item.name));
            const retained = current.filter(name => available.has(name));
            return retained.length || !detectedSondajes.length ? retained : [detectedSondajes[0].name];
        });
    }, [detectedSondajes]);

    const handleAddSondaje = (name: string) => {
        if (name && !selectedSondajes.includes(name)) {
            setSelectedSondajes(prev => [...prev, name]);
        }
    };

    const handleRemoveSondaje = (name: string) => {
        setSelectedSondajes(prev => prev.filter(s => s !== name));
    };

    const rowsToImport = useMemo(() => {
        const rows = importedState ?? [];
        return importMode === 'single' ? rows.filter(row => selectedSondajes.includes(importBorehole(row))) : rows;
    }, [importMode, selectedSondajes, importedState]);

    const showPerfWarning = importMode === 'all' && (importedState?.length ?? 0) > 500;

    const toggleAccordion = (key: string) => {
        setOpenAccordions(prev => ({ ...prev, [key]: !prev[key] }));
    };



    const handleImportClick = () => {
        if (rowsToImport.length === 0 || parsed?.issueCount) return;
        if (rowsToImport.length > 500) {
            setShowConfirmMasivo(true);
        } else {
            triggerActualImport();
        }
    };

    const triggerActualImport = () => {
        if (parsed?.issueCount) return;
        onImport(rowsToImport);
        setSuccessCount(rowsToImport.length);
        setShowSuccessOverlay(true);
    };

    if (!isOpen) return null;

    return (
        <div className="fixed inset-0 view-modal z-50 flex items-center justify-center p-4 bg-navy-950/80 backdrop-blur-sm animate-fade-in text-left">
            <div className="glass-panel w-full max-w-5xl max-h-[90vh] flex flex-col border border-navy-800 rounded-2xl shadow-2xl relative overflow-hidden bg-navy-900/95 text-xs text-slate-100">
                <div className="h-1.5 bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-500 w-full shrink-0" />

                <div className="flex justify-between items-center px-6 py-4 border-b border-navy-800/80 shrink-0">
                    <div className="flex items-center gap-3">
                        <div className="p-2 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-lg">
                            <FileSpreadsheet size={20} />
                        </div>
                        <div>
                            <h3 className="text-base font-black text-slate-100 uppercase tracking-wider">Importación de Ensayos Especiales</h3>
                            <p className="text-xs text-slate-400 font-medium">Revisa las columnas antes de cargar las mediciones del Excel.</p>
                        </div>
                    </div>
                    <button onClick={() => { onClose(); resetState(); }} className="p-1.5 rounded-lg hover:bg-navy-800 text-slate-400 hover:text-slate-200 transition-colors">
                        <X size={18} />
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto p-6 space-y-6">
                    <input type="file" ref={fileInputRef} onChange={handleFileChange} accept=".xlsx, .xls" hidden disabled={isParsingFile} />
                    {!file ? (
                        <div
                            onClick={() => !isParsingFile && fileInputRef.current?.click()}
                            className="border-2 border-dashed border-navy-800 hover:border-emerald-500/40 bg-navy-950/45 hover:bg-navy-950/70 rounded-xl p-10 text-center cursor-pointer transition-all space-y-4 group"
                        >
                            <div className="w-12 h-12 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center mx-auto group-hover:scale-110 transition-transform">
                                {isParsingFile ? (
                                    <div className="w-6 h-6 border-2 border-emerald-500/20 border-t-emerald-400 rounded-full animate-spin" />
                                ) : (
                                    <Upload size={22} />
                                )}
                            </div>
                            <p className="text-sm font-bold text-slate-200">{isParsingFile ? "Leyendo planilla Excel…" : "Seleccionar planilla de ensayos"}</p>
                            <p className="text-xs text-slate-500 font-mono">{isParsingFile ? "Detectando cabeceras y mapeando columnas..." : "Soporta planillas .xlsx y .xls masivas (+9,000 registros)"}</p>
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                            <div className="flex flex-wrap items-center gap-3 lg:col-span-3">
                                <span className="font-semibold">{file.name}</span>
                                {workbook && (
                                    <label className="flex items-center gap-2">
                                        Hoja
                                        <select className="rounded-lg border border-navy-800 bg-navy-900 p-2" value={selectedSheet}
                                            onChange={event => processSheet(workbook, event.target.value)}>
                                            {sheets.map(sheet => <option key={sheet}>{sheet}</option>)}
                                        </select>
                                    </label>
                                )}
                                <button type="button" disabled={isParsingFile} onClick={() => fileInputRef.current?.click()}
                                    className="rounded-lg border border-navy-800 px-3 py-2 font-semibold hover:bg-navy-900 disabled:opacity-50">
                                    Cambiar archivo
                                </button>
                                {isParsingFile && <span role="status">Leyendo el archivo…</span>}
                            </div>

                            {/* Panel Lateral: Mapeo agrupado por Acordeones */}
                            <div className="lg:col-span-1 glass-panel p-4 rounded-xl border border-navy-800 space-y-3 max-h-[60vh] overflow-y-auto bg-navy-950/40 custom-scrollbar">
                                <div className="flex items-center gap-2 text-emerald-400 border-b border-navy-800 pb-2">
                                    <Filter size={16} />
                                    <h4 className="text-xs font-black uppercase tracking-wider">Mapear Base de Datos</h4>
                                </div>
                                <div className="space-y-2">
                                    {Object.entries(MODULE_GROUPS).map(([modKey, modLabel]) => {
                                        const modCols = COLUMNS_CONFIG.filter(c => c.module === modKey);
                                        if (modCols.length === 0) return null;

                                        const isOpenSection = openAccordions[modKey];
                                        return (
                                            <div key={modKey} className="border border-navy-850 rounded-lg overflow-hidden bg-navy-950/25">
                                                <button
                                                    type="button"
                                                    onClick={() => toggleAccordion(modKey)}
                                                    className="w-full flex items-center justify-between p-2.5 bg-navy-950/50 hover:bg-navy-900/40 transition-colors text-[10px] font-black uppercase tracking-wider text-slate-300"
                                                >
                                                    <span>{modLabel}</span>
                                                    {isOpenSection ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                                                </button>
                                                {isOpenSection && (
                                                    <div className="p-2.5 space-y-3.5 bg-navy-950/10 border-t border-navy-850">
                                                        {modCols.map(f => {
                                                            const colIdx = mappings[f.dbName];
                                                            return (
                                                                <div key={f.dbName} className="space-y-1 text-left">
                                                                    <div className="flex justify-between items-center">
                                                                        <span className="font-semibold text-slate-300">
                                                                            {f.excelName}
                                                                        </span>
                                                                        {colIdx !== undefined ? (
                                                                            <span className="text-[9px] text-emerald-400 font-bold bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">Mapeado</span>

                                                                        ) : (
                                                                            <span className="text-[9px] text-slate-500 font-bold bg-slate-500/10 px-1.5 py-0.5 rounded border border-slate-500/20">Sin asignar</span>
                                                                        )}
                                                                    </div>
                                                                    <select
                                                                        value={colIdx ?? -1}
                                                                        onChange={(e) => handleMappingChange(f.dbName, parseInt(e.target.value))}
                                                                        className="w-full bg-navy-900 border text-xs rounded-lg px-2 py-1.5 focus:outline-none border-navy-800 text-slate-400 font-semibold"
                                                                    >
                                                                        <option value={-1}>— No Asignado —</option>
                                                                        {excelHeaders.map((eh, idx) => (
                                                                            <option key={idx} value={idx} disabled={mappedColumns.has(idx) && mappedColumns.get(idx) !== f.dbName}>{eh}</option>
                                                                        ))}
                                                                    </select>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>

                            {/* Panel Principal: Visualización previa y filtros */}
                            <div className="lg:col-span-2 space-y-4 animate-fade-in">
                                {!!unassignedHeaders.length && (
                                    <details className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3">
                                        <summary className="cursor-pointer font-semibold">Columnas del Excel sin asignar ({unassignedHeaders.length})</summary>
                                        <p className="mt-1">Asígnalas si deben formar parte de la importación.</p>
                                        <ul className="mt-1 max-h-28 list-inside list-disc overflow-auto">
                                            {unassignedHeaders.map(label => <li key={label}>{label}</li>)}
                                        </ul>
                                    </details>
                                )}
                                {(importedState?.length ?? 0) > 0 && (
                                    <div className="space-y-3 bg-navy-950/20 border border-navy-850 p-4 rounded-xl">
                                        <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Opciones de Filtrado de Sondajes:</label>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                                            {/* Selección de Uno o Varios Sondajes */}
                                            <button
                                                type="button"
                                                onClick={() => setImportMode('single')}
                                                className={`p-3.5 rounded-xl border text-left flex flex-col gap-1 transition-all ${importMode === 'single'
                                                    ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-400 font-bold shadow-md shadow-emerald-500/5'
                                                    : 'bg-navy-950/40 border-navy-800 text-slate-400 hover:bg-navy-900/40'
                                                    }`}
                                            >
                                                <div className="flex justify-between items-center w-full">
                                                    <span className="text-xs uppercase font-extrabold tracking-wider">Sondajes Seleccionados</span>
                                                    {importMode === 'single' && <Check size={14} className="text-emerald-400" />}
                                                </div>
                                                <p className="text-[10px] text-slate-500 leading-normal">
                                                    Importar únicamente los registros asociados a los sondajes marcados a continuación.
                                                </p>

                                                {importMode === 'single' && detectedSondajes.length > 0 && (
                                                    <div className="mt-3 space-y-2.5 w-full" onClick={e => e.stopPropagation()}>
                                                        <select
                                                            onChange={e => {
                                                                handleAddSondaje(e.target.value);
                                                                e.target.value = "";
                                                            }}
                                                            defaultValue=""
                                                            className="bg-navy-900 border border-navy-800 rounded-lg px-2.5 py-1.5 text-slate-200 outline-none text-[11px] w-full cursor-pointer font-bold"
                                                        >
                                                            <option value="" disabled>— Seleccionar Sondaje para Agregar —</option>
                                                            {detectedSondajes.map(s => (
                                                                <option
                                                                    key={s.name}
                                                                    value={s.name}
                                                                    className="bg-navy-950 text-slate-300"
                                                                    disabled={selectedSondajes.includes(s.name)}
                                                                >
                                                                    {s.name} ({s.count} filas)
                                                                </option>
                                                            ))}
                                                        </select>

                                                        {/* Lista de Sondajes Seleccionados con Botón de Eliminar */}
                                                        {selectedSondajes.length > 0 ? (
                                                            <div className="flex flex-wrap gap-1.5 bg-navy-950/40 p-2.5 rounded-lg border border-navy-850 max-h-[100px] overflow-y-auto custom-scrollbar">
                                                                {selectedSondajes.map(sName => {
                                                                    const match = detectedSondajes.find(ds => ds.name === sName);
                                                                    return (
                                                                        <span
                                                                            key={sName}
                                                                            className="flex items-center gap-1.5 bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-400 border border-indigo-500/35 px-2.5 py-1 rounded-lg text-[10px] font-bold"
                                                                        >
                                                                            <span>{sName} ({match?.count || 0} filas)</span>
                                                                            <button
                                                                                type="button"
                                                                                onClick={() => handleRemoveSondaje(sName)}
                                                                                className="text-slate-400 hover:text-rose-400 transition-colors focus:outline-none"
                                                                            >
                                                                                <X size={11} className="stroke-[2.5]" />
                                                                            </button>
                                                                        </span>
                                                                    );
                                                                })}
                                                            </div>
                                                        ) : (
                                                            <div className="text-[10px] text-rose-400 font-semibold italic pl-1 flex items-center gap-1">
                                                                <AlertTriangle size={12} className="shrink-0" />
                                                                <span>Seleccione al menos un sondaje para importar.</span>
                                                            </div>
                                                        )}
                                                    </div>
                                                )}
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => setImportMode('all')}
                                                className={`p-3.5 rounded-xl border text-left flex flex-col gap-1 transition-all ${importMode === 'all'
                                                    ? 'bg-orange-500/10 border-orange-500/35 text-orange-400 font-bold shadow-md shadow-orange-500/5'
                                                    : 'bg-navy-950/40 border-navy-800 text-slate-400 hover:bg-navy-900/40'
                                                    }`}
                                            >
                                                <div className="flex justify-between items-center w-full">
                                                    <span className="text-xs uppercase font-extrabold tracking-wider">Planilla Completa</span>
                                                    {importMode === 'all' && <Check size={14} className="text-orange-400" />}
                                                </div>
                                                <p className="text-[10px] text-slate-500 leading-normal">
                                                    Importar todos los sondajes detectados sin discriminación.
                                                </p>
                                                <span className="text-[10px] mt-2 bg-orange-500/20 border border-orange-500/35 px-2.5 py-0.5 rounded-full w-fit font-black font-mono">
                                                    {(importedState?.length ?? 0)} registros totales
                                                </span>
                                            </button>
                                        </div>
                                    </div>
                                )}

                                {showPerfWarning && (
                                    <div className="flex gap-3 p-3 bg-red-500/10 border border-red-500/20 text-red-300 rounded-lg text-xs leading-relaxed animate-pulse">
                                        <AlertTriangle className="text-red-400 shrink-0 mt-0.5" size={16} />
                                        <div>
                                            <span className="font-black uppercase tracking-wider text-[9px] block mb-0.5">Alerta de Rendimiento:</span>
                                            El archivo tiene <strong className="text-white font-mono">{(importedState?.length ?? 0)}</strong> registros. Importar todo de golpe ralentizará la base de datos de React. Se aconseja filtrar por sondaje.
                                        </div>
                                    </div>
                                )}

                                {rowsToImport.length > 0 && (
                                    <div className="space-y-2 animate-fade-in">
                                        <h4 className="text-[10px] font-black text-slate-400 uppercase tracking-widest block">Vista Previa Filtrada ({importMode === 'single' ? `${selectedSondajes.length} sondajes` : 'Todo'} — Primeras 5 Filas):</h4>
                                        <div className="overflow-x-auto border border-navy-850 rounded-lg">
                                            <table className="w-full text-xs text-left border-collapse text-slate-300">
                                                <thead>
                                                    <tr className="bg-navy-950 text-slate-400 font-semibold border-b border-navy-850 text-[10px] uppercase">
                                                        <th className="py-2 px-3 border-r border-navy-850">IDD</th>
                                                        <th className="py-2 px-3 border-r border-navy-850">Sondaje</th>
                                                        <th className="py-2 px-3 border-r border-navy-850">Muestra</th>
                                                        <th className="py-2 px-3">Proyecto</th>
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                    {rowsToImport.slice(0, 5).map((row, i) => (
                                                        <tr key={i} className="border-b border-navy-900/40 bg-navy-900/10">
                                                            <td className="py-2 px-3 font-semibold text-slate-200 border-r border-navy-900/20">{row.idd ?? 'Por asignar'}</td>
                                                            <td className="py-2 px-3 border-r border-navy-900/20 font-bold text-orange-400">{row.sondaje}</td>
                                                            <td className="py-2 px-3 font-bold text-indigo-400 border-r border-navy-900/20">{row.codigo_muestra}</td>
                                                            <td className="py-2 px-3">{row.proyecto}</td>
                                                        </tr>
                                                    ))}
                                                </tbody>
                                            </table>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}
                </div>

                {(sheetError || !!parsed?.issueCount) && (
                    <div role="alert" className="mx-6 mb-3 max-h-36 shrink-0 overflow-y-auto rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-800 dark:text-rose-200">
                        {sheetError || (
                            <>
                                <p className="font-bold">{parsed?.issueCount} celdas necesitan corrección antes de importar.</p>
                                <ul className="mt-1 list-inside list-disc">{parsed?.issues.map(issue => <li key={issue}>{issue}</li>)}</ul>
                            </>
                        )}
                    </div>
                )}

                <div className="flex flex-wrap gap-2 justify-end px-6 py-4 border-t border-navy-800/80 shrink-0 bg-navy-950/40">
                    <button type="button" onClick={() => { onClose(); resetState(); }} className="bg-navy-900 border border-navy-800 hover:bg-navy-850 text-slate-400 px-4 py-2 rounded-lg text-xs font-semibold">
                        Cancelar
                    </button>
                    <button
                        type="button"
                        onClick={handleImportClick}
                        disabled={rowsToImport.length === 0 || !!parsed?.issueCount}
                        className="bg-emerald-500/20 border border-emerald-500/40 hover:bg-emerald-500/30 text-emerald-300 hover:text-white px-5 py-2 rounded-lg text-xs font-black flex items-center gap-1.5 disabled:opacity-30 disabled:cursor-not-allowed shadow-lg shadow-emerald-500/10 transition-all"
                        title="Carga los registros en la grilla para revisión antes de guardar"
                    >
                        <FileSpreadsheet size={14} className="text-emerald-400" />
                        <span>Cargar en Grilla ({rowsToImport.length.toLocaleString()})</span>
                    </button>
                </div>

                {showConfirmMasivo && (
                    <div className="absolute inset-0 z-40 bg-navy-950/85 backdrop-blur-sm flex items-center justify-center p-6 animate-fade-in">
                        <div className="glass-panel w-full max-w-sm p-6 rounded-2xl border border-navy-800 bg-navy-900/95 shadow-2xl space-y-4 text-center">
                            <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 rounded-full w-12 h-12 flex items-center justify-center mx-auto shadow-[0_0_15px_rgba(244,63,94,0.1)]">
                                <AlertTriangle size={20} />
                            </div>
                            <div className="space-y-1">
                                <h4 className="text-sm font-black text-slate-100 uppercase tracking-wider">Carga Volumétrica Masiva</h4>
                                <p className="text-[11px] text-slate-400 leading-relaxed font-semibold">
                                    Vas a procesar <span className="text-rose-400 font-bold font-mono">{rowsToImport.length}</span> registros de un solo golpe.
                                    Cargar planillas muy masivas de una sola vez puede congelar temporalmente el navegador.
                                </p>
                            </div>
                            <div className="flex gap-2 justify-center pt-2">
                                <button
                                    type="button"
                                    onClick={() => setShowConfirmMasivo(false)}
                                    className="bg-navy-950 border border-navy-800 hover:bg-navy-900 text-slate-400 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all"
                                >
                                    Atrás
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setShowConfirmMasivo(false);
                                        triggerActualImport();
                                    }}
                                    className="bg-rose-500/15 border border-rose-500/30 hover:bg-rose-500/25 text-rose-400 px-3.5 py-1.5 rounded-lg text-xs font-black transition-all"
                                >
                                    Confirmar Ingesta
                                </button>
                            </div>
                        </div>
                    </div>
                )}

                {showSuccessOverlay && (
                    <div className="absolute inset-0 z-50 bg-navy-950/90 backdrop-blur-sm flex items-center justify-center p-6 animate-fade-in">
                        <div className="glass-panel w-full max-w-sm p-6 rounded-2xl border border-navy-800 bg-navy-900/95 shadow-2xl space-y-4 text-center">
                            <div className="p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-full w-12 h-12 flex items-center justify-center mx-auto shadow-[0_0_15px_rgba(16,185,129,0.15)]">
                                <CheckCircle2 size={22} className="animate-scale-up" />
                            </div>
                            <div className="space-y-1">
                                <h4 className="text-sm font-black text-slate-100 uppercase tracking-wider">Registros preparados</h4>
                                <p className="text-[11px] text-slate-400 leading-relaxed font-semibold">
                                    <span className="text-emerald-400 font-bold font-mono">{successCount}</span> filas listas para revisar. Usa Guardar Cambios en el Registro Maestro para persistirlas.
                                </p>
                            </div>
                            <button
                                type="button"
                                onClick={() => {
                                    onClose();
                                    resetState();
                                }}
                                className="w-full bg-emerald-500/10 border border-emerald-500/30 hover:bg-emerald-500/25 text-emerald-400 py-2 rounded-lg text-xs font-black transition-all"
                            >
                                Finalizar
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
