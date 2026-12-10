import { calcularLinea } from '../lineas';
import { porcentajeIva } from '../iva';
import type { Linea } from '../lineas';

// Rectificativa parcial (2026-12-10, aprobado por Gabriel): en vez del reverso íntegro de la factura
// original, se eligen las líneas a rectificar y, en cada una, la cantidad o el importe (base sin IVA).
// Las rectificativas anteriores de la misma factura ya descuentan lo que corrigieron: no se puede
// rectificar dos veces lo mismo. El número (serie R/RE) lo sigue poniendo la base de datos.

export type ModoRectificacion = 'cantidad' | 'importe';

export type SeleccionRectificacion = {
  indice: number;
  modo: ModoRectificacion;
  /** Cantidad (modo cantidad) o base sin IVA (modo importe) a rectificar, en positivo y con el
   * mismo sentido que la línea original. */
  valor: number;
};

export type PendienteLinea = {
  indice: number;
  /** Base sin IVA que queda por rectificar, con el signo de la línea original. */
  importe: number;
  /** Cantidad equivalente (importe / precio unitario). */
  cantidad: number;
  /** false para las líneas incluidas sin coste o ya rectificadas del todo. */
  rectificable: boolean;
};

const redondear = (n: number, decimales = 2) => {
  const f = 10 ** decimales;
  return Math.round(n * f) / f;
};

const clave = (l: Linea) => `${(l.referencia ?? '').trim()}|${(l.designacion ?? '').trim()}`;

/**
 * Lo que queda por rectificar de cada línea de la original. Las líneas de las rectificativas
 * anteriores se asignan a la primera línea original con la misma referencia y designación que aún
 * tenga saldo (una rectificativa copia siempre la referencia y la designación de la original).
 */
export function pendientePorLinea(original: Linea[], previas: Linea[][]): PendienteLinea[] {
  const saldo = original.map((l) => (l.es_incluido ? 0 : l.total_sin_iva));
  for (const linea of previas.flat()) {
    if (linea.es_incluido || Math.abs(linea.total_sin_iva) < 0.005) continue;
    let restante = linea.total_sin_iva; // signo contrario al de la original
    for (let i = 0; i < original.length && Math.abs(restante) >= 0.005; i++) {
      if (clave(original[i]) !== clave(linea) || Math.abs(saldo[i]) < 0.005) continue;
      if (Math.sign(saldo[i]) === Math.sign(restante)) continue;
      const aplicado = Math.sign(restante) * Math.min(Math.abs(restante), Math.abs(saldo[i]));
      saldo[i] = redondear(saldo[i] + aplicado);
      restante = redondear(restante - aplicado);
    }
  }
  return original.map((l, indice) => {
    const importe = redondear(saldo[indice]);
    const cantidad = l.precio_unit ? redondear(importe / l.precio_unit, 4) : 0;
    return { indice, importe, cantidad, rectificable: !l.es_incluido && Math.abs(importe) >= 0.005 };
  });
}

/** Base sin IVA que rectifica una selección (con el signo de la línea original). */
function importeSeleccion(linea: Linea, s: SeleccionRectificacion): number {
  return s.modo === 'cantidad' ? redondear(s.valor * linea.precio_unit) : redondear(s.valor * Math.sign(linea.precio_unit || 1));
}

/** Mensaje de error de la selección, o null si se puede emitir. */
export function validarRectificacionParcial(
  original: Linea[],
  previas: Linea[][],
  seleccion: SeleccionRectificacion[],
): string | null {
  if (seleccion.length === 0) return 'Elige al menos una línea a rectificar.';
  const pendientes = pendientePorLinea(original, previas);
  for (const s of seleccion) {
    const linea = original[s.indice];
    const pendiente = pendientes[s.indice];
    if (!linea || !pendiente) return 'Línea a rectificar inexistente.';
    const nombre = linea.designacion || `línea ${s.indice + 1}`;
    if (!pendiente.rectificable) return `«${nombre}» ya está rectificada del todo.`;
    if (!(s.valor > 0)) return `Indica ${s.modo === 'cantidad' ? 'la cantidad' : 'el importe'} a rectificar de «${nombre}».`;
    const importe = importeSeleccion(linea, s);
    if (Math.abs(importe) > Math.abs(pendiente.importe) + 0.01)
      return `«${nombre}»: solo quedan ${Math.abs(pendiente.importe).toFixed(2).replace('.', ',')} € (sin IVA) por rectificar.`;
  }
  return null;
}

/**
 * Líneas de la rectificativa: en modo cantidad, la línea original con la cantidad en negativo; en
 * modo importe, la misma línea como forfait de −1 × importe (rebaja de precio de esa partida).
 */
export function lineasRectificativaParcial(
  original: Linea[],
  seleccion: SeleccionRectificacion[],
  tipoIva: string | null,
): Linea[] {
  const pct = porcentajeIva(tipoIva);
  return [...seleccion]
    .sort((a, b) => a.indice - b.indice)
    .map((s) => {
      const l = original[s.indice];
      if (s.modo === 'cantidad') return calcularLinea({ ...l, cantidad: -s.valor }, pct);
      return calcularLinea(
        { ...l, unidad: 'forfait', cantidad: -1, precio_unit: importeSeleccion(l, s), precio_unit_max: undefined },
        pct,
      );
    });
}

/** Selección por defecto: todo lo que queda por rectificar, en cantidad (equivale al reverso íntegro
 * si no hay rectificativas anteriores). */
export function seleccionCompleta(original: Linea[], previas: Linea[][]): SeleccionRectificacion[] {
  return pendientePorLinea(original, previas)
    .filter((p) => p.rectificable)
    .map((p) => {
      const linea = original[p.indice];
      const completa = Math.abs(p.importe - linea.total_sin_iva) < 0.005;
      return completa
        ? { indice: p.indice, modo: 'cantidad' as const, valor: linea.cantidad }
        : { indice: p.indice, modo: 'importe' as const, valor: Math.abs(p.importe) };
    });
}
