export const proposalAssays = {
  TX: "Triaxial (TX)",
  UCS: "Compresión uniaxial (UCS)",
  CD: "Corte directo (CD)",
  TI: "Tracción indirecta (TI)",
  CE: "Constantes elásticas (E, ν)",
  PF: "Propiedades físicas (PF)",
} as const;

export const proposalLabs = ["CONTROLS"] as const;

export type ProposalAssay = keyof typeof proposalAssays;
export type ProposalLab = typeof proposalLabs[number];
export type ProposalRow = Record<string, string | boolean>;

export interface ProposalColumn {
  key: string;
  label: string;
  tipo: 'num' | 'txt' | 'sel' | 'bool';
  unidad?: string;
  calc?: boolean;
  opciones?: string[];
  ayuda?: string;
  fmt?: string;
  defecto?: string | number | boolean;
}

export interface ProposalFormat {
  titulo: string;
  norma: string;
  notas: string;
  filas: number;
  cabecera: ProposalColumn[];
  columnas: ProposalColumn[];
  metodo_mc?: string;
}

// Formats transcribed from the Replit prototype, including calculated columns.
const physicalProperties: ProposalFormat = {
  titulo: "Propiedades físicas",
  norma: "ISRM / ASTM C97",
  cabecera: [],
  columnas: [
    { key: "probeta", label: "Probeta", tipo: "txt" },
    { key: "m_nat", label: "Masa natural", tipo: "num", unidad: "g" },
    { key: "m_seca", label: "Masa seca", tipo: "num", unidad: "g" },
    { key: "m_sat", label: "Masa saturada", tipo: "num", unidad: "g" },
    { key: "m_sum", label: "Masa sumergida", tipo: "num", unidad: "g", ayuda: "Si se ingresa, el volumen se calcula por Arquímedes." },
    { key: "vol", label: "Volumen", tipo: "num", unidad: "cm³" },
    { key: "dens_nat", label: "Densidad natural", tipo: "num", unidad: "g/cm³", calc: true },
    { key: "dens_seca", label: "Densidad seca", tipo: "num", unidad: "g/cm³", calc: true },
    { key: "absor", label: "Absorción", tipo: "num", unidad: "%", calc: true },
    { key: "poros", label: "Porosidad aparente", tipo: "num", unidad: "%", calc: true },
    { key: "peso_esp", label: "Peso específico", tipo: "num", unidad: "kN/m³", calc: true },
  ],
  filas: 1,
  notas: "Porosidad aparente = (Msat − Mseca)/(ρw·V).",
};

const formats = {
  "CONTROLS": {
    UCS: {
      titulo: "Compresión uniaxial – Resultados",
      norma: "ASTM D7012 / ASTM C39 (corrección por esbeltez)",
      cabecera: [],
      columnas: [
        { key: "d", label: "Diámetro", tipo: "num", unidad: "cm", defecto: 6.1 },
        { key: "h", label: "Altura", tipo: "num", unidad: "cm", defecto: 12.58 },
        { key: "ld", label: "Esbeltez", tipo: "num", unidad: "-", calc: true },
        { key: "rotura", label: "Tipo de rotura", tipo: "sel", opciones: ["1 Corte plano diagonal", "2 Fracturas verticales", "3 Corte por discontinuidad", "4 Cónico", "5 Desprendimiento", "6 Otros"], defecto: "3 Corte por discontinuidad" },
        { key: "p", label: "Carga de rotura", tipo: "num", unidad: "kN" },
        { key: "kgcm2", label: "Resistencia corregida", tipo: "num", unidad: "kg/cm²", calc: true },
        { key: "ucs", label: "Resistencia corregida", tipo: "num", unidad: "MPa", calc: true },
        { key: "e", label: "Módulo de Young E", tipo: "num", unidad: "GPa" },
        { key: "nu", label: "Relación de Poisson ν", tipo: "num", unidad: "-", fmt: "%.3f" },
      ],
      filas: 1,
      notas: "La resistencia se corrige por esbeltez (factor 1.0 si L/D ≥ 1.94).",
    },
    TI: {
      titulo: "Tracción indirecta (brasilero) – Resultados",
      norma: "ASTM D3967",
      cabecera: [],
      columnas: [
        { key: "probeta", label: "Probeta", tipo: "txt" },
        { key: "d", label: "Diámetro", tipo: "num", unidad: "cm", defecto: 6.1 },
        { key: "t", label: "Altura", tipo: "num", unidad: "cm", defecto: 3.5 },
        { key: "p", label: "Carga de rotura", tipo: "num", unidad: "kN", ayuda: "Carga medida al romperse la probeta. Se usa para calcular la resistencia TI." },
        { key: "razon_carga", label: "Razón de carga", tipo: "num", unidad: "MPa/s", ayuda: "Velocidad de aplicación de esfuerzo. Se registra por separado de la carga de rotura." },
        { key: "st", label: "σt", tipo: "num", unidad: "MPa", calc: true },
        { key: "excluir", label: "Excluir (rojo)", tipo: "bool", ayuda: "Marca los valores que el laboratorio pinta en ROJO (anómalos). No entran al promedio ni al ajuste.", defecto: false },
      ],
      filas: 5,
      notas: "Resultado: resistencia a la tracción promedio en kg/cm² y MPa.",
    },
    TX: {
      titulo: "Compresión triaxial – Resultados y parámetros",
      norma: "ASTM D7012 · Hoek-Brown y Mohr-Coulomb equivalente (σ3max = σci/4)",
      cabecera: [],
      columnas: [
        { key: "probeta", label: "Código", tipo: "txt" },
        { key: "d", label: "Diámetro", tipo: "num", unidad: "cm", defecto: 6.09 },
        { key: "h", label: "Altura", tipo: "num", unidad: "cm", defecto: 12.5 },
        { key: "ld", label: "Esbeltez", tipo: "num", unidad: "-", calc: true },
        { key: "s3", label: "Confinam.", tipo: "num", unidad: "MPa" },
        { key: "p", label: "Carga (opcional)", tipo: "num", unidad: "kN", ayuda: "Si se ingresa, σ1 = σ3 + P/A." },
        { key: "s1", label: "Resistencia corregida σ1", tipo: "num", unidad: "MPa" },
        { key: "excluir", label: "Excluir (rojo)", tipo: "bool", ayuda: "Marca los valores que el laboratorio pinta en ROJO (anómalos). No entran al promedio ni al ajuste.", defecto: false },
      ],
      filas: 3,
      metodo_mc: "equivalente",
      notas: "Parámetros: ángulo de fricción (Φ), cohesión (c), mi y resistencia compresiva (σci).",
    },
    CD: {
      titulo: "Corte directo de discontinuidades – Registro y procesamiento CONTROLS",
      norma: "ASTM D5607 / ISRM Suggested Method",
      cabecera: [],
      columnas: [
        { key: "etapa", label: "Etapa", tipo: "num" },
        { key: "tiempo_s", label: "Tiempo", tipo: "num", unidad: "s" },
        { key: "sigma_MPa", label: "Esfuerzo normal σn", tipo: "num", unidad: "MPa" },
        { key: "tau_MPa", label: "Esfuerzo cortante τ", tipo: "num", unidad: "MPa" },
        { key: "despl_normal_mm", label: "Despl. normal", tipo: "num", unidad: "mm" },
        { key: "despl_cortante_mm", label: "Despl. cortante", tipo: "num", unidad: "mm" },
      ],
      filas: 4,
      notas: "Módulo CONTROLS para registro de lecturas, selección de ventana residual, envolvente Mohr-Coulomb y control QA/QC.",
    },
  },
} satisfies Record<ProposalLab, Record<Exclude<ProposalAssay, 'CE' | 'PF'>, ProposalFormat>>;

export function proposalFormat(lab: ProposalLab, assay: ProposalAssay): ProposalFormat {
  if (assay === 'PF') return physicalProperties;
  if (assay !== 'CE') return formats[lab][assay];

  const uniaxial = formats[lab].UCS;
  return {
    ...uniaxial,
    titulo: uniaxial.titulo.replace(/compresión uniaxial/i, 'Constantes elásticas'),
    notas: uniaxial.notas + ' Para CE son obligatorios E y ν.',
  };
}

export function proposalDefaults(columns: ProposalColumn[]): ProposalRow {
  return Object.fromEntries(columns.filter(column => !column.calc).map(column => [
    column.key, column.tipo === 'bool' ? column.defecto === true : String(column.defecto ?? ''),
  ]));
}

const numberedColumns = new Set(['probeta', 'etapa', 'disco', 'lb']);

export function initialProposalRows(_lab: ProposalLab, _assay: ProposalAssay, format: ProposalFormat): ProposalRow[] {
  const defaults = proposalDefaults(format.columnas);
  const numbered = format.columnas.filter(column =>
    !column.calc && (column.tipo === 'txt' || column.tipo === 'sel') && numberedColumns.has(column.key)
  );
  return Array.from({ length: format.filas }, (_, index) => {
    const row = { ...defaults };
    for (const column of numbered) row[column.key] = String(index + 1);
    return row;
  });
}
