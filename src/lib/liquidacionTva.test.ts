import { describe, expect, it } from 'vitest';
import { conceptoLiquidacionTva, conceptoPagoTva, construirLiquidacionTva, lineasPagoTva } from './liquidacionTva';
import { validarOperacionDiversa } from './asientosContables';

describe('construirLiquidacionTva', () => {
  // Septiembre de 2026 real: la liquidación que se hizo a mano el 13/10 en Operaciones diversas.
  const septiembre = [
    { cuenta: '44571', debe: 3907.48, haber: 7814.96 },
    { cuenta: '4452', debe: 350.18, haber: 2130.15 },
    { cuenta: '44566', debe: 3703.88, haber: 1013.98 },
    { cuenta: '445662', debe: 2130.15, haber: 350.18 },
    { cuenta: '44574', debe: 3907.48, haber: 3907.48 }, // en espera: no se liquida
  ];

  it('reproduce la liquidación de septiembre de 2026 (CA3: línea 28 = 1 218 €)', () => {
    const { lineas, redondeo } = construirLiquidacionTva(septiembre, {
      linea22: 0,
      linea27: 0,
      linea28: 1218,
    });
    expect(lineas).toEqual([
      { cuenta: '44571', debe: 3907.48, haber: 0 },
      { cuenta: '4452', debe: 1779.97, haber: 0 },
      { cuenta: '44566', debe: 0, haber: 2689.9 },
      { cuenta: '445662', debe: 0, haber: 1779.97 },
      { cuenta: '44551', debe: 0, haber: 1218 },
      { cuenta: '658', debe: 0.42, haber: 0 },
    ]);
    expect(redondeo).toBe(0.42);
    expect(validarOperacionDiversa(lineas, 'x', '2026-10-13')).toBeNull();
  });

  it('crédito de TVA: usa el crédito anterior (22) y deja el nuevo en 44567 (27); redondeo a favor en 758', () => {
    const { lineas } = construirLiquidacionTva(
      [
        { cuenta: '44571', debe: 0, haber: 100.4 },
        { cuenta: '44566', debe: 300.2, haber: 0 },
      ],
      { linea22: 50, linea27: 250, linea28: 0 },
    );
    expect(lineas).toEqual([
      { cuenta: '44571', debe: 100.4, haber: 0 },
      { cuenta: '44566', debe: 0, haber: 300.2 },
      { cuenta: '44567', debe: 0, haber: 50 },
      { cuenta: '44567', debe: 250, haber: 0 },
      { cuenta: '758', debe: 0, haber: 0.2 },
    ]);
    expect(validarOperacionDiversa(lineas, 'x', '2026-12-01')).toBeNull();
  });

  it('ignora cuentas que no son de liquidación (44574, 44551 de un pago anterior)', () => {
    const { lineas } = construirLiquidacionTva(
      [
        { cuenta: '44574', debe: 0, haber: 20 },
        { cuenta: '44551', debe: 1218, haber: 0 },
        { cuenta: '44571', debe: 0, haber: 10 },
      ],
      { linea22: 0, linea27: 0, linea28: 10 },
    );
    expect(lineas).toEqual([
      { cuenta: '44571', debe: 10, haber: 0 },
      { cuenta: '44551', debe: 0, haber: 10 },
    ]);
  });

  it('concepto igual al de la liquidación manual de septiembre', () => {
    expect(conceptoLiquidacionTva('2026-09')).toBe('Liquidation TVA septembre 2026 (CA3)');
  });
});

describe('pago de la CA3', () => {
  it('mismo concepto que el pago de septiembre registrado a mano', () => {
    expect(conceptoPagoTva('2026-09')).toBe('Paiement TVA septembre 2026 (CA3) — DGFiP');
  });
  it('44551 contra 512: no es un gasto y cuadra', () => {
    const lineas = lineasPagoTva(380);
    expect(lineas.map((l) => l.cuenta)).toEqual(['44551', '512']);
    expect(lineas.some((l) => l.cuenta.startsWith('6'))).toBe(false);
    expect(validarOperacionDiversa(lineas, conceptoPagoTva('2026-10'), '2026-12-02')).toBeNull();
  });
});
