import { describe, it, expect } from 'vitest';
import { calcularLinea, calcularTotales, lineaVacia, validarLineas } from '../lineas';
import { lineasRectificativa } from './types';
import {
  pendientePorLinea,
  validarRectificacionParcial,
  lineasRectificativaParcial,
  seleccionCompleta,
} from './rectificativaParcial';

const linea = (designacion: string, cantidad: number, precio: number, extra: Partial<ReturnType<typeof lineaVacia>> = {}) =>
  calcularLinea(
    { ...lineaVacia(), designacion, referencia: designacion.slice(0, 3).toUpperCase(), tipo_servicio: 'Obra', cantidad, precio_unit: precio, ...extra },
    10,
  );

const original = [linea('Demolición', 1, 1000), linea('Alicatado', 20, 50), linea('Grifo', 1, 0, { es_incluido: true })];

describe('rectificativa parcial', () => {
  it('sin rectificativas previas queda todo por rectificar (menos lo incluido sin coste)', () => {
    const p = pendientePorLinea(original, []);
    expect(p.map((x) => x.importe)).toEqual([1000, 1000, 0]);
    expect(p.map((x) => x.rectificable)).toEqual([true, true, false]);
    expect(p[1].cantidad).toBe(20);
  });

  it('la selección completa equivale al reverso íntegro', () => {
    const parcial = lineasRectificativaParcial(original, seleccionCompleta(original, []), 'TVA_10');
    expect(calcularTotales(parcial)).toEqual(
      calcularTotales(lineasRectificativa(original.filter((l) => !l.es_incluido), 'TVA_10')),
    );
  });

  it('rectifica solo una cantidad de una línea', () => {
    const lineas = lineasRectificativaParcial(original, [{ indice: 1, modo: 'cantidad', valor: 5 }], 'TVA_10');
    expect(lineas).toHaveLength(1);
    expect(lineas[0].cantidad).toBe(-5);
    expect(lineas[0].total_sin_iva).toBe(-250);
    expect(lineas[0].total_con_iva).toBe(-275);
    expect(validarLineas(lineas, true)).toBeNull();
  });

  it('rectifica un importe como forfait de −1', () => {
    const [l] = lineasRectificativaParcial(original, [{ indice: 0, modo: 'importe', valor: 200 }], 'TVA_10');
    expect(l.unidad).toBe('forfait');
    expect(l.cantidad).toBe(-1);
    expect(l.precio_unit).toBe(200);
    expect(l.total_sin_iva).toBe(-200);
    expect(l.designacion).toBe('Demolición');
  });

  it('descuenta lo ya rectificado por rectificativas anteriores', () => {
    const previa = lineasRectificativaParcial(original, [{ indice: 1, modo: 'cantidad', valor: 5 }], 'TVA_10');
    const p = pendientePorLinea(original, [previa]);
    expect(p[1].importe).toBe(750);
    expect(p[1].cantidad).toBe(15);
    expect(p[0].importe).toBe(1000);
    // Tras el reverso íntegro ya no queda nada.
    const integra = lineasRectificativa(original, 'TVA_10');
    expect(pendientePorLinea(original, [integra]).every((x) => !x.rectificable)).toBe(true);
  });

  it('no deja rectificar más de lo pendiente ni dos veces lo mismo', () => {
    expect(validarRectificacionParcial(original, [], [{ indice: 1, modo: 'cantidad', valor: 21 }])).toMatch(/solo quedan/);
    expect(validarRectificacionParcial(original, [], [{ indice: 0, modo: 'importe', valor: 1000 }])).toBeNull();
    const previa = lineasRectificativaParcial(original, [{ indice: 0, modo: 'importe', valor: 600 }], 'TVA_10');
    expect(validarRectificacionParcial(original, [previa], [{ indice: 0, modo: 'importe', valor: 500 }])).toMatch(/400,00/);
    expect(validarRectificacionParcial(original, [], [])).toMatch(/al menos una/);
    expect(validarRectificacionParcial(original, [], [{ indice: 2, modo: 'cantidad', valor: 1 }])).toMatch(/rectificada/);
    expect(validarRectificacionParcial(original, [], [{ indice: 1, modo: 'cantidad', valor: 0 }])).toMatch(/Indica/);
  });

  it('una línea negativa (deducción de acompte) se rectifica en positivo', () => {
    const conDeduccion = [...original, calcularLinea({ ...lineaVacia(), designacion: 'Déduction acompte(s)', referencia: 'ACOMPTE', cantidad: 1, precio_unit: -500 }, 10)];
    const p = pendientePorLinea(conDeduccion, []);
    expect(p[3].importe).toBe(-500);
    const [l] = lineasRectificativaParcial(conDeduccion, [{ indice: 3, modo: 'importe', valor: 500 }], 'TVA_10');
    expect(l.total_sin_iva).toBe(500);
    expect(validarRectificacionParcial(conDeduccion, [], [{ indice: 3, modo: 'importe', valor: 600 }])).toMatch(/solo quedan/);
  });
});
