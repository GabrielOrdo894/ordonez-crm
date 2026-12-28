import { describe, expect, it } from 'vitest';
import {
  calcularComision,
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

  it('no acepta los dos a cero ni más del 100 %', () => {
    expect(porcentajesValidos({ gabriel: 6, santiago: 0 })).toBe(true);
    expect(porcentajesValidos({ gabriel: 0, santiago: 0 })).toBe(false);
    expect(porcentajesValidos({ gabriel: 60, santiago: 50 })).toBe(false);
  });

  it('escribe el porcentaje con coma', () => {
    expect(textoPct(7.5)).toBe('7,5 %');
  });
});
