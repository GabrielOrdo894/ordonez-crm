import { describe, expect, it } from 'vitest';
import {
  calcularComision,
  cambiarPersona,
  cambiarTotal,
  porcentajesValidos,
  textoPct,
  ultimosPorcentajes,
  type ComisionRecibida,
} from './comisiones';

const fila = (created_at: string, pct_gabriel: number, pct_santiago: number): ComisionRecibida => ({
  pago_id: created_at,
  recibida_en: created_at.slice(0, 10),
  marcada_por: null,
  created_at,
  pct_gabriel,
  pct_santiago,
});

describe('comisiones', () => {
  it('reparte cada cobro según el porcentaje de cada uno', () => {
    expect(calcularComision(1000, { gabriel: 5, santiago: 5 })).toEqual({
      gabriel: 50,
      santiago: 50,
      comision: 100,
    });
    expect(calcularComision(1000, { gabriel: 7.5, santiago: 0 })).toEqual({
      gabriel: 75,
      santiago: 0,
      comision: 75,
    });
  });

  it('propone los porcentajes de la última liquidación confirmada, y 5 + 5 si no hay ninguna', () => {
    expect(ultimosPorcentajes([])).toEqual({ gabriel: 5, santiago: 5 });
    expect(
      ultimosPorcentajes([fila('2026-12-28T10:00:00Z', 6, 4), fila('2026-12-11T10:00:00Z', 5, 5)]),
    ).toEqual({ gabriel: 6, santiago: 4 });
  });

  it('al cambiar uno, el otro se ajusta y el total no se mueve', () => {
    expect(cambiarPersona(10, 'gabriel', 6.5)).toEqual({ gabriel: 6.5, santiago: 3.5 });
    expect(cambiarPersona(10, 'santiago', 4.2)).toEqual({ gabriel: 5.8, santiago: 4.2 });
    expect(cambiarPersona(10, 'gabriel', 12)).toEqual({ gabriel: 10, santiago: 0 });
  });

  it('al cambiar el total se mantiene la proporción', () => {
    expect(cambiarTotal(12, { gabriel: 6, santiago: 4 })).toEqual({ gabriel: 7.2, santiago: 4.8 });
    expect(cambiarTotal(0, { gabriel: 6, santiago: 4 })).toEqual({ gabriel: 0, santiago: 0 });
    const impar = cambiarTotal(9.99, { gabriel: 1, santiago: 2 });
    expect(impar.gabriel + impar.santiago).toBeCloseTo(9.99, 10);
  });

  it('no acepta los dos a cero ni más del 100 %', () => {
    expect(porcentajesValidos({ gabriel: 6, santiago: 0 })).toBe(true);
    expect(porcentajesValidos({ gabriel: 0, santiago: 0 })).toBe(false);
    expect(porcentajesValidos({ gabriel: 60, santiago: 50 })).toBe(false);
  });

  it('escribe el porcentaje con coma', () => {
    expect(textoPct(7.5)).toBe('7,5 %');
  });
});
