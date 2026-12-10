import { numerarEscrituras, type AsientoFec } from './fec';

// Gran libro (grand livre): movimientos de cada cuenta en el ejercicio, con su report à nouveau y el
// saldo acumulado línea a línea. Diario y nº de escritura salen de numerarEscrituras, los mismos del FEC.

export type MovimientoGranLibro = {
  fecha: string;
  diario: string;
  numero: string;
  concepto: string;
  debe: number;
  haber: number;
  saldo: number;
};

export type CuentaGranLibro = {
  cuenta: string;
  aNouveau: number;
  movimientos: MovimientoGranLibro[];
  totalDebe: number;
  totalHaber: number;
  saldoFinal: number;
};

function esCuentaDeGestion(cuenta: string) {
  return cuenta.startsWith('6') || cuenta.startsWith('7');
}

const c = (n: number) => Math.round(n * 100);

// Report à nouveau: saldo de las cuentas de balance antes del inicio del ejercicio. Las de gestión
// (6 y 7) empiezan a 0 y su resultado de ejercicios anteriores va a 110/119, como en el Libro mayor
// (el libro no lleva asientos de cierre).
export function construirGranLibro(
  asientos: AsientoFec[],
  ejercicio: { inicio: string; fin: string },
): CuentaGranLibro[] {
  const aNouveau = new Map<string, number>();
  let resultadosAnteriores = 0;
  for (const a of asientos) {
    if (a.fecha >= ejercicio.inicio) continue;
    const neto = c(a.debe) - c(a.haber);
    if (esCuentaDeGestion(a.cuenta)) resultadosAnteriores += neto;
    else aNouveau.set(a.cuenta, (aNouveau.get(a.cuenta) ?? 0) + neto);
  }
  if (resultadosAnteriores !== 0) {
    const cuenta = resultadosAnteriores < 0 ? '110' : '119';
    aNouveau.set(cuenta, (aNouveau.get(cuenta) ?? 0) + resultadosAnteriores);
  }

  const movimientos = new Map<string, Omit<MovimientoGranLibro, 'saldo'>[]>();
  for (const escritura of numerarEscrituras(asientos, ejercicio)) {
    for (const a of escritura.asientos) {
      const lista = movimientos.get(a.cuenta) ?? [];
      lista.push({
        fecha: a.fecha,
        diario: escritura.codigo,
        numero: escritura.numero,
        concepto: a.concepto,
        debe: a.debe,
        haber: a.haber,
      });
      movimientos.set(a.cuenta, lista);
    }
  }

  const cuentas = new Set([...aNouveau.keys(), ...movimientos.keys()]);
  return Array.from(cuentas)
    .sort((x, y) => x.localeCompare(y))
    .map((cuenta) => {
      const inicial = aNouveau.get(cuenta) ?? 0;
      let saldo = inicial;
      let totalDebe = 0;
      let totalHaber = 0;
      const lista = (movimientos.get(cuenta) ?? [])
        .slice()
        .sort((x, y) => x.fecha.localeCompare(y.fecha) || x.numero.localeCompare(y.numero))
        .map((m) => {
          saldo += c(m.debe) - c(m.haber);
          totalDebe += c(m.debe);
          totalHaber += c(m.haber);
          return { ...m, saldo: saldo / 100 };
        });
      return {
        cuenta,
        aNouveau: inicial / 100,
        movimientos: lista,
        totalDebe: totalDebe / 100,
        totalHaber: totalHaber / 100,
        saldoFinal: saldo / 100,
      };
    })
    .filter((g) => g.aNouveau !== 0 || g.movimientos.length > 0);
}
