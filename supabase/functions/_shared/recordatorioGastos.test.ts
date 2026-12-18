import { describe, expect, it } from 'vitest';
import { etapaRecordatorioGastos, fechaLimite, nombreMes, textosRecordatorio } from './recordatorioGastos.ts';

describe('etapaRecordatorioGastos', () => {
  it('avisa el último día del mes sobre ese mismo mes', () => {
    expect(etapaRecordatorioGastos('2026-12-31')).toEqual({ periodo: '2026-12', nivel: 1 });
    expect(etapaRecordatorioGastos('2027-02-28')).toEqual({ periodo: '2027-02', nivel: 1 });
    expect(etapaRecordatorioGastos('2028-02-29')).toEqual({ periodo: '2028-02', nivel: 1 });
    expect(etapaRecordatorioGastos('2026-11-30')).toEqual({ periodo: '2026-11', nivel: 1 });
  });

  it('sube de nivel los días 3, 6, 7 y 8 sobre el mes anterior', () => {
    expect(etapaRecordatorioGastos('2027-01-03')).toEqual({ periodo: '2026-12', nivel: 2 });
    expect(etapaRecordatorioGastos('2027-01-06')).toEqual({ periodo: '2026-12', nivel: 3 });
    expect(etapaRecordatorioGastos('2027-01-07')).toEqual({ periodo: '2026-12', nivel: 4 });
    expect(etapaRecordatorioGastos('2027-03-08')).toEqual({ periodo: '2027-02', nivel: 5 });
  });

  it('no toca nada el resto de días', () => {
    for (const d of ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-09', '2026-12-18', '2027-02-27', '2028-02-28']) {
      expect(etapaRecordatorioGastos(d)).toBeNull();
    }
  });
});

describe('textos', () => {
  it('nombra el mes y la fecha límite', () => {
    expect(nombreMes('2026-12')).toBe('diciembre');
    expect(fechaLimite('2026-12')).toBe('2027-01-08');
    expect(fechaLimite('2027-03')).toBe('2027-04-08');
    expect(textosRecordatorio({ periodo: '2026-12', nivel: 5 }).asunto).toContain('HOY');
    expect(textosRecordatorio({ periodo: '2026-12', nivel: 1 }).asunto).toContain('diciembre');
  });
});
