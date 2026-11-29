export type AuditControlStatus = 'Conforme' | 'Revisar' | 'Pendiente' | 'No aplica';

export type ControlMetric = { estado: AuditControlStatus; categoria: string };
type CategoryPriority = { categoria: string; revisar: number; pendiente: number };

export function summarizeAuditCharts(controls: readonly ControlMetric[]) {
  const counts: Record<AuditControlStatus, number> = { Conforme: 0, Revisar: 0, Pendiente: 0, 'No aplica': 0 };
  const priorities = new Map<string, CategoryPriority>();

  for (const control of controls) {
    counts[control.estado] += 1;
    if (control.estado === 'Revisar' || control.estado === 'Pendiente') {
      const category = priorities.get(control.categoria) ?? { categoria: control.categoria, revisar: 0, pendiente: 0 };
      if (control.estado === 'Revisar') category.revisar += 1;
      else category.pendiente += 1;
      priorities.set(control.categoria, category);
    }
  }

  const categories = Array.from(priorities.values()).sort((a, b) =>
    b.revisar - a.revisar || b.pendiente - a.pendiente || a.categoria.localeCompare(b.categoria, 'es-PE'));
  const scale = Math.max(1, ...categories.map(c => c.revisar + c.pendiente));
  return { total: controls.length, counts, categories, scale };
}
