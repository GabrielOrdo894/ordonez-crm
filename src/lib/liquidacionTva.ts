import { supabase } from './supabase';
import type { LineaOperacion } from './asientosContables';

// Asiento de liquidación de la TVA al declarar una CA3 (petición de Gabriel 2026-12-10). Mismo
// criterio que la liquidación de septiembre de 2026 hecha a mano en Operaciones diversas:
// - Las cuentas de TVA se saldan por su importe exacto en el libro (céntimos) en el mes declarado:
//   collectée exigible (44571, ya en régimen de encaissements: la de 44574 no ha pasado a exigible y
//   no se toca), autoliquidada (4452) y deducibles (44562, 44566, 445661, 445662).
// - La TVA a pagar (44551, línea 28) y el crédito (44567, líneas 22 y 27) van por el importe de la CA3,
//   en euros enteros (euroEntero).
// - La diferencia entre ambos es redondeo: a 658 (carga) o 758 (producto).

export const CUENTAS_TVA_COLECTADA = ['44571', '4452'];
export const CUENTAS_TVA_DEDUCIBLE = ['44562', '44566', '445661', '445662'];
const CUENTA_TVA_A_PAGAR = '44551';
const CUENTA_CREDITO_TVA = '44567';
const CUENTA_REDONDEO_CARGA = '658';
const CUENTA_REDONDEO_PRODUCTO = '758';

export const PREFIJO_LIQUIDACION_TVA = 'Liquidation TVA';

const MESES_FR = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
];

export function conceptoLiquidacionTva(mesISO: string): string {
  const [anio, mes] = mesISO.split('-').map(Number);
  return `${PREFIJO_LIQUIDACION_TVA} ${MESES_FR[mes - 1]} ${anio} (CA3)`;
}

export type MovimientoTva = { cuenta: string; debe: number; haber: number };

export function construirLiquidacionTva(
  movimientosMes: MovimientoTva[],
  ca3: { linea22: number; linea27: number; linea28: number },
): { lineas: LineaOperacion[]; redondeo: number } {
  const saldo = new Map<string, number>(); // céntimos, debe − haber
  for (const m of movimientosMes) {
    if (!CUENTAS_TVA_COLECTADA.includes(m.cuenta) && !CUENTAS_TVA_DEDUCIBLE.includes(m.cuenta))
      continue;
    saldo.set(
      m.cuenta,
      (saldo.get(m.cuenta) ?? 0) + Math.round(m.debe * 100) - Math.round(m.haber * 100),
    );
  }
  const lineas: LineaOperacion[] = [];
  // Saldar cada cuenta = apunte contrario a su saldo.
  for (const cuenta of [...CUENTAS_TVA_COLECTADA, ...CUENTAS_TVA_DEDUCIBLE]) {
    const c = saldo.get(cuenta) ?? 0;
    if (c === 0) continue;
    lineas.push({ cuenta, debe: c < 0 ? -c / 100 : 0, haber: c > 0 ? c / 100 : 0 });
  }
  if (ca3.linea22 > 0) lineas.push({ cuenta: CUENTA_CREDITO_TVA, debe: 0, haber: ca3.linea22 });
  if (ca3.linea28 > 0) lineas.push({ cuenta: CUENTA_TVA_A_PAGAR, debe: 0, haber: ca3.linea28 });
  if (ca3.linea27 > 0) lineas.push({ cuenta: CUENTA_CREDITO_TVA, debe: ca3.linea27, haber: 0 });

  const diferencia = lineas.reduce(
    (s, l) => s + Math.round(l.debe * 100) - Math.round(l.haber * 100),
    0,
  );
  if (diferencia > 0)
    lineas.push({ cuenta: CUENTA_REDONDEO_PRODUCTO, debe: 0, haber: diferencia / 100 });
  if (diferencia < 0)
    lineas.push({ cuenta: CUENTA_REDONDEO_CARGA, debe: -diferencia / 100, haber: 0 });
  return { lineas, redondeo: -diferencia / 100 };
}

// Movimientos del libro en las cuentas de TVA con fecha del mes declarado, sin las liquidaciones
// (la del mes anterior va fechada en este mes, el día en que se declaró).
export async function cargarMovimientosTvaMes(
  inicioMes: string,
  finMes: string,
): Promise<MovimientoTva[]> {
  const { data, error } = await supabase
    .from('asientos_contables')
    .select('cuenta, debe, haber, concepto, documento_tipo')
    .in('cuenta', [...CUENTAS_TVA_COLECTADA, ...CUENTAS_TVA_DEDUCIBLE])
    .gte('fecha', inicioMes)
    .lte('fecha', finMes);
  if (error) throw error;
  return (data ?? [])
    .filter(
      (a) =>
        !(
          a.documento_tipo === 'operacion' &&
          (a.concepto as string).startsWith(PREFIJO_LIQUIDACION_TVA)
        ),
    )
    .map((a) => ({ cuenta: a.cuenta as string, debe: Number(a.debe), haber: Number(a.haber) }));
}

// ¿Hay ya en el libro una liquidación viva (no anulada) de ese mes?
export async function liquidacionTvaRegistrada(mesISO: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('asientos_contables')
    .select('debe, haber, cuenta')
    .eq('documento_tipo', 'operacion')
    .like('concepto', `${conceptoLiquidacionTva(mesISO)}%`);
  if (error) throw error;
  const netos = new Map<string, number>();
  for (const a of data ?? [])
    netos.set(
      a.cuenta as string,
      (netos.get(a.cuenta as string) ?? 0) +
        Math.round(Number(a.debe) * 100) -
        Math.round(Number(a.haber) * 100),
    );
  return [...netos.values()].some((n) => n !== 0);
}

// Pago de la CA3 a la DGFiP (2026-12-14): 44551 contra 512, con el mismo concepto que el pago de
// septiembre de 2026 registrado a mano. Pagar la TVA nunca es un gasto.
export function conceptoPagoTva(mesISO: string): string {
  const [anio, mes] = mesISO.split('-').map(Number);
  return `Paiement TVA ${MESES_FR[mes - 1]} ${anio} (CA3) — DGFiP`;
}

export function lineasPagoTva(importe: number): LineaOperacion[] {
  return [
    { cuenta: CUENTA_TVA_A_PAGAR, debe: importe, haber: 0 },
    { cuenta: '512', debe: 0, haber: importe },
  ];
}

// ¿Hay ya un pago vivo (no anulado) de la CA3 de ese mes en el libro?
export async function pagoTvaRegistrado(mesISO: string): Promise<boolean> {
  const [anio, mes] = mesISO.split('-').map(Number);
  const { data, error } = await supabase
    .from('asientos_contables')
    .select('debe, haber')
    .eq('documento_tipo', 'operacion')
    .eq('cuenta', CUENTA_TVA_A_PAGAR)
    .like('concepto', `Paiement TVA ${MESES_FR[mes - 1]} ${anio}%`);
  if (error) throw error;
  const neto = (data ?? []).reduce((s, a) => s + Math.round(Number(a.debe) * 100) - Math.round(Number(a.haber) * 100), 0);
  return neto !== 0;
}
