// Cuenta contable habitual de un proveedor (Plan A, 2026-12-12): se propone al elegir el proveedor en
// un gasto o al conciliar un pago del banco, pero nunca pisa una cuenta elegida a mano.

export type GastoParaCuentaHabitual = {
  cuenta_contable: string | null;
  estado_gasto: string | null;
};

const MINIMO_GASTOS = 2;
const PROPORCION_MINIMA = 0.6;

/** Sugiere la cuenta habitual a partir del histórico: con al menos 2 gastos pagados y el 60 % o más
 * en la misma cuenta, esa cuenta; si no, null. Los pendientes no cuentan (no están contabilizados). */
export function sugerirCuentaHabitual(gastos: GastoParaCuentaHabitual[]): string | null {
  const cuentas = gastos
    .filter((g) => g.estado_gasto === 'pagado' && g.cuenta_contable)
    .map((g) => g.cuenta_contable as string);
  if (cuentas.length < MINIMO_GASTOS) return null;
  const conteo = new Map<string, number>();
  for (const c of cuentas) conteo.set(c, (conteo.get(c) ?? 0) + 1);
  let mejor: string | null = null;
  let maximo = 0;
  for (const [cuenta, n] of conteo) {
    if (n > maximo) {
      mejor = cuenta;
      maximo = n;
    }
  }
  return maximo / cuentas.length >= PROPORCION_MINIMA ? mejor : null;
}

/** Cuenta que debe quedar al cambiar de proveedor: la habitual del nuevo si el usuario no tocó la
 * cuenta a mano; si la tocó, o el proveedor no tiene habitual, se deja la que había. */
export function cuentaAlCambiarProveedor({
  cuentaActual,
  cuentaTocadaAMano,
  proveedor,
}: {
  cuentaActual: string;
  cuentaTocadaAMano: boolean;
  proveedor: { cuenta_contable_habitual: string | null } | null | undefined;
}): string {
  if (cuentaTocadaAMano) return cuentaActual;
  return proveedor?.cuenta_contable_habitual || cuentaActual;
}
