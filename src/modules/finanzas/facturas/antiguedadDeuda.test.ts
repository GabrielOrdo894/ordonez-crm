import { describe, it, expect } from 'vitest';
import { cobradoEnPeriodo, diasRetraso, resumenTramos, tramoDeuda } from './antiguedadDeuda';

describe('antigüedad de la deuda', () => {
  it('diasRetraso cuenta solo lo ya vencido', () => {
    expect(diasRetraso('2026-12-20', '2026-12-12')).toBe(0);
    expect(diasRetraso('2026-12-12', '2026-12-12')).toBe(0);
    expect(diasRetraso('2026-12-05', '2026-12-12')).toBe(7);
    expect(diasRetraso(null, '2026-12-12')).toBe(0);
  });

  it('tramoDeuda reparte en 0 / 1-7 / 8-30 / más de 30', () => {
    expect(tramoDeuda(0)).toBe(0);
    expect(tramoDeuda(1)).toBe(1);
    expect(tramoDeuda(7)).toBe(1);
    expect(tramoDeuda(8)).toBe(2);
    expect(tramoDeuda(30)).toBe(2);
    expect(tramoDeuda(31)).toBe(3);
  });

  it('resumenTramos suma importe y cantidad por tramo', () => {
    const r = resumenTramos([
      { saldo: 100.1, retraso: 0 },
      { saldo: 200.2, retraso: 0 },
      { saldo: 50, retraso: 9 },
      { saldo: 10, retraso: 40 },
    ]);
    expect(r[0]).toEqual({ k: 0, importe: 300.3, cantidad: 2 });
    expect(r[1]).toEqual({ k: 1, importe: 0, cantidad: 0 });
    expect(r[2]).toEqual({ k: 2, importe: 50, cantidad: 1 });
    expect(r[3]).toEqual({ k: 3, importe: 10, cantidad: 1 });
  });

  it('cobradoEnPeriodo solo cuenta entradas del periodo y no las excluidas', () => {
    const pagos = [
      { factura_id: 'a', monto: 100, fecha: '2026-12-01' },
      { factura_id: 'b', monto: 50, fecha: '2026-12-31' },
      { factura_id: 'c', monto: -30, fecha: '2026-12-10' },
      { factura_id: 'd', monto: 70, fecha: '2026-11-30' },
      { factura_id: 'e', monto: 40, fecha: '2026-12-05' },
    ];
    expect(cobradoEnPeriodo(pagos, '2026-12-01', '2026-12-31', new Set(['e']))).toBe(150);
  });
});
