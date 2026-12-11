import type { ReactNode } from 'react';
import type { ProposalRow } from './formats';

export type ReportValue = string | number | boolean | null | undefined;
export type ReportField = [label: string, value: ReportValue];
export type ReportBlock =
  | { kind: 'fields'; title: string; fields: ReportField[] }
  | { kind: 'table'; title: string; headers: string[]; rows: ReportValue[][] }
  | { kind: 'note'; text: string }
  | { kind: 'charts'; content: ReactNode; legend: { label: string; color: string }[] };

export interface ReportSection {
  title: string;
  blocks: ReportBlock[];
}

export interface ProposalReportContent {
  indirectTensionRows?: readonly ProposalRow[];
  sections?: () => ReportSection[];
}

export type RenderLaboratoryReport = (observations: string, content?: ProposalReportContent) => ReactNode;

export function reportFields(title: string, fields: ReportField[]): ReportBlock {
  return { kind: 'fields', title, fields };
}

export function reportTable<Row extends object>(
  title: string, columns: { [Key in keyof Row]?: Row[Key] extends ReportValue ? string : never }, rows: readonly Row[],
): ReportBlock {
  const keys = Object.keys(columns) as (keyof Row)[];
  return {
    kind: 'table',
    title,
    headers: keys.map(key => columns[key] as string),
    rows: rows.map(row => keys.map(key => row[key] as ReportValue)),
  };
}

export function reportNote(text: string | null | undefined): ReportBlock[] {
  return text ? [{ kind: 'note', text }] : [];
}
