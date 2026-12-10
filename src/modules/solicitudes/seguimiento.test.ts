import { describe, expect, it } from 'vitest';
import { fechaEnvioPresupuesto, recordatorioQueToca } from './seguimiento';

describe('fechaEnvioPresupuesto', () => {
  it('usa el evento del embudo si existe y si no la fecha de emisión', () => {
    expect(fechaEnvioPresupuesto('2026-12-01', '2026-11-28')).toBe('2026-12-01');
    expect(fechaEnvioPresupuesto(null, '2026-11-28')).toBe('2026-11-28');
    expect(fechaEnvioPresupuesto(null, null)).toBeNull();
  });
});

describe('recordatorioQueToca', () => {
  it('no toca nada antes de 3 días', () => {
    expect(recordatorioQueToca('2026-12-08', '2026-12-10', null)).toBeNull();
  });
  it('toca el de 3 días entre el día 3 y el 6 si no se mandó ninguno', () => {
    expect(recordatorioQueToca('2026-12-07', '2026-12-10', null)).toBe(3);
    expect(recordatorioQueToca('2026-12-04', '2026-12-10', null)).toBe(3);
  });
  it('no repite el de 3 días si ya se mandó', () => {
    expect(recordatorioQueToca('2026-12-05', '2026-12-10', '2026-12-08')).toBeNull();
  });
  it('a los 7 días toca el segundo aunque se mandara el primero', () => {
    expect(recordatorioQueToca('2026-12-03', '2026-12-10', '2026-12-06')).toBe(7);
    expect(recordatorioQueToca('2026-12-01', '2026-12-10', null)).toBe(7);
  });
  it('no toca nada si el de 7 días ya se mandó', () => {
    expect(recordatorioQueToca('2026-12-01', '2026-12-10', '2026-12-08')).toBeNull();
  });
  it('sin fecha de envío no propone nada', () => {
    expect(recordatorioQueToca(null, '2026-12-10', null)).toBeNull();
  });
});
