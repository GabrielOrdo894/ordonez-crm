// Cierre mensual y arqueo del banco (petición de Gabriel 2026-12-10) — lógica pura.

export type SaldoBanco = { fecha: string; saldo: number; origen: string };

// Saldo de una cuenta del libro (debe − haber) acumulado hasta `fecha` incluida.
export function saldoCuentaA(
  asientos: { fecha: string; cuenta: string; debe: number; haber: number }[],
  cuenta: string,
  fecha: string,
): number {
  let c = 0;
  for (const a of asientos)
    if (a.cuenta === cuenta && a.fecha <= fecha)
      c += Math.round(a.debe * 100) - Math.round(a.haber * 100);
  return c / 100;
}

// Último saldo de extracto dentro del mes; a igual fecha manda el tecleado a mano.
export function saldoExtractoDelMes(
  saldos: SaldoBanco[],
  inicioMes: string,
  finMes: string,
): SaldoBanco | null {
  const delMes = saldos.filter((s) => s.fecha >= inicioMes && s.fecha <= finMes);
  delMes.sort(
    (a, b) =>
      b.fecha.localeCompare(a.fecha) ||
      (a.origen === 'manual' ? -1 : b.origen === 'manual' ? 1 : 0),
  );
  return delMes[0] ?? null;
}

// Meses (AAAA-MM) desde `desde` hasta `hasta`, ambos incluidos, del más reciente al más antiguo.
export function mesesEntre(desde: string, hasta: string): string[] {
  const meses: string[] = [];
  let [a, m] = desde.split('-').map(Number);
  const [ah, mh] = hasta.split('-').map(Number);
  while (a < ah || (a === ah && m <= mh)) {
    meses.push(`${a}-${String(m).padStart(2, '0')}`);
    m++;
    if (m > 12) {
      m = 1;
      a++;
    }
  }
  return meses.reverse();
}

export function finDeMes(mesISO: string): string {
  const [a, m] = mesISO.split('-').map(Number);
  const dia = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return `${mesISO}-${String(dia).padStart(2, '0')}`;
}
