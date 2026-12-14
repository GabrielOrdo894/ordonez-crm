// Fecha corta para las cabeceras de Fiscalidad («21/12/2026»). Si no es una fecha ISO, se devuelve tal cual.
export function fechaNum(f: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(f) ? new Date(`${f}T00:00:00`).toLocaleDateString('es', { day: '2-digit', month: '2-digit', year: 'numeric' }) : f;
}
