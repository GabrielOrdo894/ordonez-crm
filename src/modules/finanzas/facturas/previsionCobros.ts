import { sumarDiasIso, diasEntreIso } from '../../../lib/fechas';
import { estadoPlazos } from '../presupuestos/planPago';
import type { PlazoPago } from '../presupuestos/types';
import type { Linea } from '../lineas';

// Previsión de cobros a 90 días (2026-12-10, aprobado por Gabriel), por semanas (lunes a domingo):
//  - facturas con saldo pendiente, por su fecha de vencimiento;
//  - plazos de planes de pago con fecha_prevista que aún no tienen factura.
// Lo que debía cobrarse antes de hoy va aparte («Atrasado»). Saldo real: total − cobros no anulados
// (pagos_factura), restando también las rectificativas de cada factura y sus reembolsos. Fuera:
// facturas eliminadas, rectificativas y estructura_anterior (no son ingresos de la EURL).

export const DIAS_PREVISION = 90;

export type FacturaPrevision = {
  id: string;
  numero: string | null;
  tipo: string;
  cliente_nombre: string | null;
  presupuesto_id: string | null;
  factura_original_id: string | null;
  fecha_factura: string | null;
  fecha_vence: string | null;
  lineas: Linea[];
  estructura_anterior?: boolean | null;
  eliminado_en?: string | null;
};

export type PagoPrevision = { factura_id: string; monto: number };

export type PresupuestoPrevision = {
  id: string;
  numero: string | null;
  cliente_nombre: string | null;
  estado: string;
  tipo?: string | null;
  avenant_de_id?: string | null;
  plan_pago: PlazoPago[] | null;
};

export type CobroPrevisto = {
  origen: 'factura' | 'plazo';
  id: string;
  /** Número de la factura o del presupuesto. */
  numero: string | null;
  cliente: string | null;
  concepto: string;
  fecha: string;
  importe: number;
};

export type SemanaPrevision = { inicio: string; fin: string; cobros: CobroPrevisto[]; total: number };

export type Prevision = {
  atrasado: CobroPrevisto[];
  totalAtrasado: number;
  semanas: SemanaPrevision[];
  total: number;
};

const redondear = (n: number) => Math.round(n * 100) / 100;
const totalLineas = (lineas: Linea[]) =>
  redondear(lineas.reduce((s, l) => s + (l.es_incluido ? 0 : l.total_con_iva), 0));

/** Lunes de la semana de una fecha ISO. */
export function lunesDe(fecha: string): string {
  const dia = new Date(`${fecha}T00:00:00Z`).getUTCDay(); // 0 domingo
  return sumarDiasIso(fecha, dia === 0 ? -6 : 1 - dia);
}

/** Saldo pendiente de cada factura viva no rectificativa (solo las que tienen algo pendiente). */
export function saldosPendientes(facturas: FacturaPrevision[], pagos: PagoPrevision[]): Map<string, number> {
  const cobrado = new Map<string, number>();
  for (const p of pagos) cobrado.set(p.factura_id, (cobrado.get(p.factura_id) ?? 0) + Number(p.monto));
  const vivas = facturas.filter((f) => !f.eliminado_en && !f.estructura_anterior);
  const saldos = new Map<string, number>();
  for (const f of vivas) {
    if (f.tipo === 'rectificativa') continue;
    // Una rectificativa (negativa) reduce lo que se debe; si se reembolsó (pago negativo), ese
    // dinero vuelve a contar como no cobrado de la original.
    const rectificado = vivas
      .filter((r) => r.tipo === 'rectificativa' && r.factura_original_id === f.id)
      .reduce((s, r) => s + totalLineas(r.lineas) - (cobrado.get(r.id) ?? 0), 0);
    const saldo = redondear(totalLineas(f.lineas) + rectificado - (cobrado.get(f.id) ?? 0));
    if (saldo > 0.005) saldos.set(f.id, saldo);
  }
  return saldos;
}

export function calcularPrevision(
  facturas: FacturaPrevision[],
  pagos: PagoPrevision[],
  presupuestos: PresupuestoPrevision[],
  hoy: string,
  dias = DIAS_PREVISION,
): Prevision {
  const limite = sumarDiasIso(hoy, dias);
  const cobros: CobroPrevisto[] = [];

  const saldos = saldosPendientes(facturas, pagos);
  for (const f of facturas) {
    const saldo = saldos.get(f.id);
    if (!saldo) continue;
    cobros.push({
      origen: 'factura',
      id: f.id,
      numero: f.numero,
      cliente: f.cliente_nombre,
      concepto: f.tipo === 'acompte' ? 'Anticipo' : 'Factura',
      fecha: f.fecha_vence ?? f.fecha_factura ?? hoy,
      importe: saldo,
    });
  }

  const vivas = facturas.filter((f) => !f.eliminado_en && f.tipo !== 'rectificativa');
  for (const p of presupuestos) {
    if (p.estado !== 'Aceptado' || p.tipo === 'orientativo' || p.avenant_de_id) continue;
    const suyas = vivas.filter((f) => f.presupuesto_id === p.id);
    for (const e of estadoPlazos(p.plan_pago ?? [], suyas, hoy)) {
      if (e.factura || !e.plazo.fecha_prevista || !(e.plazo.importe > 0)) continue;
      cobros.push({
        origen: 'plazo',
        id: `${p.id}:${e.indice}`,
        numero: p.numero,
        cliente: p.cliente_nombre,
        concepto: `Plazo sin facturar: ${e.plazo.concepto}`,
        fecha: e.plazo.fecha_prevista,
        importe: redondear(e.plazo.importe),
      });
    }
  }

  const porFecha = (a: CobroPrevisto, b: CobroPrevisto) => a.fecha.localeCompare(b.fecha);
  const atrasado = cobros.filter((c) => c.fecha < hoy).sort(porFecha);
  const lunes = lunesDe(hoy);
  const numSemanas = Math.floor(diasEntreIso(lunes, limite) / 7) + 1;
  const semanas: SemanaPrevision[] = Array.from({ length: numSemanas }, (_, i) => ({
    inicio: sumarDiasIso(lunes, i * 7),
    fin: sumarDiasIso(lunes, i * 7 + 6),
    cobros: [],
    total: 0,
  }));
  for (const c of cobros.filter((x) => x.fecha >= hoy && x.fecha <= limite).sort(porFecha)) {
    const semana = semanas[Math.floor(diasEntreIso(lunes, c.fecha) / 7)];
    semana.cobros.push(c);
    semana.total = redondear(semana.total + c.importe);
  }
  const totalAtrasado = redondear(atrasado.reduce((s, c) => s + c.importe, 0));
  return {
    atrasado,
    totalAtrasado,
    semanas,
    total: redondear(totalAtrasado + semanas.reduce((s, x) => s + x.total, 0)),
  };
}
