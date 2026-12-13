import { diasEntreIso } from '../../../lib/fechas';

// Antigüedad de la deuda (diseño «Facturas · propuesta 1», elegido por Gabriel el 12/12): lo que
// queda por cobrar se reparte en cuatro tramos según los días que lleva vencido.

export type TramoDeuda = 0 | 1 | 2 | 3;

export const TRAMOS_DEUDA: { k: TramoDeuda; nombre: string; color: string }[] = [
  { k: 0, nombre: 'Aún no vence', color: 'bg-[#b9d3c4]' },
  { k: 1, nombre: '1 – 7 días', color: 'bg-[#e7c58d]' },
  { k: 2, nombre: '8 – 30 días', color: 'bg-[#dc9b8f]' },
  { k: 3, nombre: 'Más de 30 días', color: 'bg-[#b4443c]' },
];

/** Días que lleva vencida una factura (0 si no vence o aún no ha vencido). */
export function diasRetraso(fechaVence: string | null | undefined, hoy: string): number {
  if (!fechaVence || fechaVence >= hoy) return 0;
  return diasEntreIso(fechaVence, hoy);
}

export function tramoDeuda(retraso: number): TramoDeuda {
  if (retraso <= 0) return 0;
  if (retraso <= 7) return 1;
  if (retraso <= 30) return 2;
  return 3;
}

export type ResumenTramo = { k: TramoDeuda; importe: number; cantidad: number };

/** Importe pendiente y número de facturas por tramo. */
export function resumenTramos(items: { saldo: number; retraso: number }[]): ResumenTramo[] {
  const res: ResumenTramo[] = TRAMOS_DEUDA.map((t) => ({ k: t.k, importe: 0, cantidad: 0 }));
  for (const it of items) {
    const r = res[tramoDeuda(it.retraso)];
    r.importe = Math.round((r.importe + it.saldo) * 100) / 100;
    r.cantidad += 1;
  }
  return res;
}

/** Cobrado en un periodo según pagos_factura (pagos no anulados, ya filtrados en la lectura).
 * Solo entradas de dinero (los reembolsos de rectificativas son negativos) y sin las facturas que
 * se excluyan (estructura_anterior). */
export function cobradoEnPeriodo(
  pagos: { factura_id: string; monto: number; fecha: string }[],
  desde: string,
  hasta: string,
  excluir: Set<string> = new Set(),
): number {
  const total = pagos
    .filter((p) => p.fecha >= desde && p.fecha <= hasta && Number(p.monto) > 0 && !excluir.has(p.factura_id))
    .reduce((s, p) => s + Number(p.monto), 0);
  return Math.round(total * 100) / 100;
}
