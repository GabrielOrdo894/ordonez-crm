import { describe, expect, it } from 'vitest';
import { fechaEnvioPresupuesto, recordatorioQueToca, respondioTrasEnvio } from './seguimiento';

describe('fechaEnvioPresupuesto', () => {
  it('usa la fecha más reciente entre el evento del embudo y la emisión', () => {
    expect(fechaEnvioPresupuesto('2026-12-01', '2026-11-28')).toBe('2026-12-01');
    expect(fechaEnvioPresupuesto('2026-11-21T10:00:00', '2026-12-12')).toBe('2026-12-12');
    expect(fechaEnvioPresupuesto(null, '2026-11-28')).toBe('2026-11-28');
    expect(fechaEnvioPresupuesto(null, null)).toBeNull();
  });
});

describe('respondioTrasEnvio', () => {
  it('solo cuenta una respuesta del día del envío o posterior', () => {
    expect(respondioTrasEnvio('2026-11-30T09:00:00Z', '2026-12-12')).toBe(false);
    expect(respondioTrasEnvio('2026-12-14T09:00:00Z', '2026-12-12')).toBe(true);
    expect(respondioTrasEnvio(null, '2026-12-12')).toBe(false);
  });
});

describe('recordatorioQueToca', () => {
  it('no toca nada antes de 3 días', () => {
    expect(recordatorioQueToca('2026-12-08', '2026-12-10', null)).toBeNull();
  });
  it('toca el de 3 días entre el día 3 y el 9 si no se mandó ninguno', () => {
    expect(recordatorioQueToca('2026-12-07', '2026-12-10', null)).toBe(3);
    expect(recordatorioQueToca('2026-12-01', '2026-12-10', null)).toBe(3);
  });
  it('no repite el de 3 días si ya se mandó', () => {
    expect(recordatorioQueToca('2026-12-01', '2026-12-09', '2026-12-05')).toBeNull();
  });
  it('a los 10 días toca el segundo y a los 25 el tercero', () => {
    expect(recordatorioQueToca('2026-12-01', '2026-12-11', '2026-12-04')).toBe(10);
    expect(recordatorioQueToca('2026-11-01', '2026-11-11', null)).toBe(10);
    expect(recordatorioQueToca('2026-11-01', '2026-11-26', '2026-11-12')).toBe(25);
  });
  it('no toca nada si el de la etapa actual ya se mandó', () => {
    expect(recordatorioQueToca('2026-11-01', '2026-11-20', '2026-11-12')).toBeNull();
    expect(recordatorioQueToca('2026-10-01', '2026-12-10', '2026-10-27')).toBeNull();
  });
  it('sin fecha de envío no propone nada', () => {
    expect(recordatorioQueToca(null, '2026-12-10', null)).toBeNull();
  });
});
