import { describe, expect, it } from 'vitest';
import { calcularCa3, filasCa3, textoCopiarTodo } from './calculoCa3';
import { GASTOS_NOV_2026, PAGOS_NOV_2026 } from './ca3Noviembre2026.fixture';

// Cifras que daba el asistente de IVA antes de pasar a 3 pasos (2026-12-14): el cálculo se movió tal
// cual a calculoCa3.ts y estas líneas no pueden cambiar.
const ESPERADO: Record<string, { base?: number; taxe?: number }> = {
  A1: { base: 22557 },
  A3: { base: 216 },
  B2: { base: 6647 },
  A4: { base: 0 },
  B5: { base: 0 },
  E2: { base: 0 },
  '08': { base: 7638, taxe: 1528 },
  '9B': { base: 21782, taxe: 2178 },
  I1: { base: 0, taxe: 0 },
  '16': { taxe: 3706 },
  '17': { taxe: 1329 },
  '19': { taxe: 0 },
  '20': { taxe: 3637 },
  '21': { taxe: 0 },
  '22': { taxe: 0 },
  '23': { taxe: 3637 },
  '25': { taxe: 0 },
  '27': { taxe: 0 },
  '28': { taxe: 69 },
  '32': { taxe: 69 },
};

describe('calcularCa3 — CA3 de noviembre de 2026', () => {
  const filas = filasCa3(calcularCa3({ pagos: PAGOS_NOV_2026, rectificativas: [], gastos: GASTOS_NOV_2026, creditoAnterior: 0 }));

  it.each(Object.entries(ESPERADO))('línea %s', (linea, esperado) => {
    const fila = filas.find((f) => f.linea === linea);
    expect(fila).toBeDefined();
    if (esperado.base != null) expect(fila!.base).toBe(esperado.base);
    if (esperado.taxe != null) expect(fila!.taxe).toBe(esperado.taxe);
  });

  it('todos los importes de las casillas van en euros enteros', () => {
    for (const f of filas) {
      if (f.base != null) expect(Number.isInteger(f.base)).toBe(true);
      if (f.taxe != null) expect(Number.isInteger(f.taxe)).toBe(true);
    }
  });

  it('el desglose de la 9B suma su base (con céntimos, ±0,50 de redondeo)', () => {
    const f9b = filas.find((f) => f.linea === '9B')!;
    const suma = (f9b.detalle ?? []).reduce((s, d) => s + (d.base ?? 0), 0);
    expect(Math.abs(suma - f9b.base!)).toBeLessThanOrEqual(0.5 + 1e-6);
  });

  it('el crédito anterior entra en la 22 y reduce la 28', () => {
    const conCredito = filasCa3(calcularCa3({ pagos: PAGOS_NOV_2026, rectificativas: [], gastos: GASTOS_NOV_2026, creditoAnterior: 50 }));
    expect(conCredito.find((f) => f.linea === '22')!.taxe).toBe(50);
    expect(conCredito.find((f) => f.linea === '28')!.taxe).toBe(19);
  });
});

describe('Copiar todo (paso Declarar)', () => {
  const filas = filasCa3(calcularCa3({ pagos: PAGOS_NOV_2026, rectificativas: [], gastos: GASTOS_NOV_2026, creditoAnterior: 0 }));
  const texto = textoCopiarTodo(filas);
  it('una línea por casilla con importe, en euros enteros', () => {
    expect(texto.split('\n')).toContain('A1\t22557');
    expect(texto.split('\n')).toContain('9B\tbase 21782\tTVA 2178');
    expect(texto.split('\n')).toContain('28\t69');
  });
  it('las casillas a 0 no se copian', () => {
    expect(texto).not.toMatch(/^A4\t/m);
    expect(texto).not.toMatch(/^19\t/m);
  });
  it('los gastos del desglose llevan su id para enlazar al gasto', () => {
    const l20 = filas.find((f) => f.linea === '20');
    expect(l20?.detalle?.every((d) => !!d.gastoId)).toBe(true);
  });
});
