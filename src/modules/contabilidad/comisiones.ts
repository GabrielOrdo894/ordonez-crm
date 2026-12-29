// Porcentaje de comisión de cada persona sobre lo cobrado, IVA incluido.
export type PorcentajesComision = { gabriel: number; santiago: number };

export const PORCENTAJES_INICIALES: PorcentajesComision = { gabriel: 5, santiago: 5 };

export type ComisionRecibida = {
  pago_id: string;
  recibida_en: string;
  marcada_por: string | null;
  created_at: string;
  pct_gabriel: number;
  pct_santiago: number;
};

export function calcularComision(cobrado: number, p: PorcentajesComision) {
  const gabriel = (cobrado * p.gabriel) / 100;
  const santiago = (cobrado * p.santiago) / 100;
  return { gabriel, santiago, comision: gabriel + santiago };
}

/** Los porcentajes de la última liquidación confirmada: son los que propone la siguiente. */
export function ultimosPorcentajes(recibidas: ComisionRecibida[]): PorcentajesComision {
  if (recibidas.length === 0) return PORCENTAJES_INICIALES;
  const ultima = recibidas.reduce((a, b) => (b.created_at > a.created_at ? b : a));
  return { gabriel: Number(ultima.pct_gabriel), santiago: Number(ultima.pct_santiago) };
}

const redondear = (n: number) => Math.round(n * 100) / 100;

export const totalPct = (p: PorcentajesComision) => redondear(p.gabriel + p.santiago);

/** Cambia el porcentaje de una persona sin alterar el total: la otra se queda con el resto. */
export function cambiarPersona(
  total: number,
  persona: keyof PorcentajesComision,
  valor: number,
): PorcentajesComision {
  const propio = Math.min(valor, total);
  const resto = redondear(total - propio);
  return persona === 'gabriel'
    ? { gabriel: propio, santiago: resto }
    : { gabriel: resto, santiago: propio };
}

/** Cambia el total manteniendo la proporción entre los dos (10 % en 6 + 4 → 12 % en 7,2 + 4,8). */
export function cambiarTotal(total: number, proporcion: PorcentajesComision): PorcentajesComision {
  const suma = proporcion.gabriel + proporcion.santiago;
  const gabriel = redondear(total * (suma > 0 ? proporcion.gabriel / suma : 0.5));
  return { gabriel, santiago: redondear(total - gabriel) };
}

export const porcentajesValidos = (p: PorcentajesComision) =>
  p.gabriel >= 0 && p.santiago >= 0 && p.gabriel + p.santiago > 0 && p.gabriel + p.santiago <= 100;

export const textoPct = (n: number) => `${String(Math.round(n * 100) / 100).replace('.', ',')} %`;
