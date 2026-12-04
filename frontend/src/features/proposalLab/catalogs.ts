export interface CatalogOption {
  value: string;
  label: string;
}

/**
 * Catálogo oficial de tipos de estructura extraído de GEMA-Logueo (catalogData.ts: STRUCTURE_CATALOG).
 */
export const STRUCTURE_CATALOG_OPTIONS: readonly CatalogOption[] = [
  { value: 'JN', label: 'JN · Junta' },
  { value: 'F-10', label: 'F-10 · Fallas < 10.0 cm' },
  { value: 'SZ', label: 'SZ · Zona de Cizalla' },
  { value: 'BED', label: 'BED · Estratos' },
  { value: 'VN', label: 'VN · Venas' },
  { value: 'CON', label: 'CON · Contacto' },
  { value: 'SE', label: 'SE · Sin estructuras' },
  { value: 'F+10', label: 'F+10 · Fallas > 10.0 cm' },
  { value: 'RF', label: 'RF · Roca Fracturada' },
  { value: 'Dq', label: 'Dq · Dique' },
  { value: '-1', label: 'Sin dato (-1)' },
] as const;

/**
 * Catálogo oficial de rugosidad ISRM (1–9) extraído de GEMA-Logueo (CatalogsModal.tsx / Reglas.md).
 */
export const ROUGHNESS_CATALOG_OPTIONS: readonly CatalogOption[] = [
  { value: '1', label: '1 · Rugosa y Escalonada' },
  { value: '2', label: '2 · Suave y Escalonada' },
  { value: '3', label: '3 · Estriada y Escalonada' },
  { value: '4', label: '4 · Rugosa y Ondulada' },
  { value: '5', label: '5 · Suave y Ondulada' },
  { value: '6', label: '6 · Estriada y Ondulada' },
  { value: '7', label: '7 · Rugosa y Plana' },
  { value: '8', label: '8 · Suave y Plana' },
  { value: '9', label: '9 · Estriada y Plana' },
  { value: '-1', label: 'Sin información (-1)' },
] as const;

/**
 * Catálogo oficial de rellenos extraído de GEMA-Logueo (catalogData.ts: RELLENO_CATALOG).
 */
export const FILL_CATALOG_OPTIONS: readonly CatalogOption[] = [
  { value: 'cwf', label: 'cwf · Limpia, sin relleno (Sin relleno)' },
  { value: 'ca', label: 'ca · Calcita (Blando)' },
  { value: 'sand', label: 'sand · Arena (Blando)' },
  { value: 'ch', label: 'ch · Clorita (Blando)' },
  { value: 'cl', label: 'cl · Arcilla (Blando)' },
  { value: 'gy', label: 'gy · Yeso (Blando)' },
  { value: 'RXF', label: 'RXF · Roca triturada (Blando)' },
  { value: 'GOU', label: 'GOU · Panizo / Gouge (Blando)' },
  { value: 'PAT', label: 'PAT · Patinas (Blando)' },
  { value: 'FBX', label: 'FBX · Brecha de falla (Duro)' },
  { value: 'SIO', label: 'SIO · Silicatos (Duro)' },
  { value: 'QZ', label: 'QZ · Cuarzo (Duro)' },
  { value: 'SU', label: 'SU · Sulfuros (Duro)' },
  { value: 'OX', label: 'OX · Óxidos de cobre (Duro)' },
  { value: 'ep', label: 'ep · Epidota (Duro)' },
  { value: '-1', label: 'Sin dato (-1)' },
] as const;

/**
 * GEMA-Logueo maneja JRC10 numérico libre (0–20); según protocolo Corte Directo V5 se usan intervalos Barton.
 */
export const CD_JRC_OPTIONS: readonly string[] = [
  'No determinado',
  '0–2',
  '2–4',
  '4–6',
  '6–8',
  '8–10',
  '10–12',
  '12–14',
  '14–16',
  '16–18',
  '18–20',
] as const;

export const CD_METHOD_OPTIONS = [
  'Multietapa, misma discontinuidad',
  'Probetas independientes',
] as const;

export const CD_HUMIDITY_OPTIONS = ['Natural', 'Seca', 'Saturada', 'Otra'] as const;

export const CD_NORMAL_CONTROL_OPTIONS = [
  'Carga normal constante (CNL)',
  'Rigidez normal constante (CNS)',
] as const;

export const CD_AREA_MODE_OPTIONS = [
  { value: 'fija', label: 'Área fija documentada' },
  { value: 'por_lectura', label: 'Área por lectura importada' },
] as const;

export const CD_CEMENTATION_OPTIONS = ['No determinada', 'Ausente', 'Parcial', 'Total'] as const;

export const CD_ALTERATION_OPTIONS = ['No determinada', 'Fresca', 'Leve', 'Moderada', 'Intensa'] as const;

export const CD_STRENGTH_CONDITION_OPTIONS = ['No identificada', 'Pico', 'Residual'] as const;
