import { describe, it, expect } from 'vitest';
import { echeancesParaAvisar, importeCa3Declarada, mesDeCa3, tvaNetaPorMes } from './estimacionFiscal';

describe('tvaNetaPorMes', () => {
  it('reproduce la línea 28 de septiembre de 2026 (1.218 €) con los saldos reales del libro', () => {
    const asientos = [
      { fecha: '2026-09-15', cuenta: '44571', debe: 0, haber: 3907.48, documento_tipo: 'factura' },
      { fecha: '2026-09-15', cuenta: '44574', debe: 3907.48, haber: 0, documento_tipo: 'factura' },
      { fecha: '2026-09-10', cuenta: '4452', debe: 350.18, haber: 2130.15, documento_tipo: 'gasto' },
      { fecha: '2026-09-10', cuenta: '44566', debe: 3703.88, haber: 1013.98, documento_tipo: 'gasto' },
      { fecha: '2026-09-10', cuenta: '445662', debe: 2130.15, haber: 350.18, documento_tipo: 'gasto' },
    ];
    expect(Math.round(tvaNetaPorMes(asientos)['2026-09'])).toBe(1218);
  });

  it('ignora la OD de liquidación y las cuentas que no son de TVA exigible o deducible', () => {
    const asientos = [
      { fecha: '2026-10-31', cuenta: '44571', debe: 3907.48, haber: 0, documento_tipo: 'operacion' },
      { fecha: '2026-10-05', cuenta: '44574', debe: 0, haber: 989.09, documento_tipo: 'factura' },
      { fecha: '2026-10-05', cuenta: '44551', debe: 0, haber: 100, documento_tipo: 'factura' },
      { fecha: '2026-10-05', cuenta: '44566', debe: 100, haber: 0, documento_tipo: 'gasto' },
    ];
    expect(tvaNetaPorMes(asientos)['2026-10']).toBe(-100);
  });
});

describe('importeCa3Declarada y mesDeCa3', () => {
  it('usa la línea 32 (total a pagar) o la 28', () => {
    expect(importeCa3Declarada([{ linea: '28', taxe: 380 }, { linea: '32', taxe: 380 }])).toBe(380);
    expect(importeCa3Declarada([{ linea: '28', taxe: 12 }])).toBe(12);
    expect(importeCa3Declarada(null)).toBeNull();
  });

  it('la CA3 que vence en enero es la de diciembre del año anterior', () => {
    expect(mesDeCa3('2027-01-21')).toBe('2026-12');
    expect(mesDeCa3('2026-11-21')).toBe('2026-10');
  });
});

describe('echeancesParaAvisar', () => {
  const base = { tipo: 'CA3', completada: false, aviso_enviado_en: null };
  const echeances = [
    { ...base, id: 'a', titulo: 'vence hoy', fecha_limite: '2026-12-15' },
    { ...base, id: 'b', titulo: 'vence en 7 días', fecha_limite: '2026-12-22' },
    { ...base, id: 'c', titulo: 'vence en 8 días', fecha_limite: '2026-12-23' },
    { ...base, id: 'd', titulo: 'ya vencida', fecha_limite: '2026-12-14' },
    { ...base, id: 'e', titulo: 'hecha', fecha_limite: '2026-12-16', completada: true },
    { ...base, id: 'f', titulo: 'ya avisada', fecha_limite: '2026-12-16', aviso_enviado_en: '2026-12-09T06:15:00Z' },
  ];

  it('solo las no hechas y sin aviso que vencen entre hoy y dentro de 7 días', () => {
    const r = echeancesParaAvisar(echeances, '2026-12-15');
    expect(r.map((e) => e.id)).toEqual(['a', 'b']);
    expect(r.map((e) => e.diasRestantes)).toEqual([0, 7]);
  });

  it('una vez marcada como avisada no vuelve a salir (una sola vez por échéance)', () => {
    const tras = echeances.map((e) => (e.id === 'b' ? { ...e, aviso_enviado_en: '2026-12-15T06:15:00Z' } : e));
    expect(echeancesParaAvisar(tras, '2026-12-16').map((e) => e.id)).toEqual(['c']);
  });
});
