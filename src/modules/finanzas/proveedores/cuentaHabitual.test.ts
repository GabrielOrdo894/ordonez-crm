import { describe, expect, it } from 'vitest';
import { cuentaAlCambiarProveedor, sugerirCuentaHabitual } from './cuentaHabitual';

const pagado = (cuenta: string | null) => ({ cuenta_contable: cuenta, estado_gasto: 'pagado' });
const pendiente = (cuenta: string | null) => ({
  cuenta_contable: cuenta,
  estado_gasto: 'pendiente',
});

describe('sugerirCuentaHabitual', () => {
  it('sin gastos o con uno solo no sugiere nada', () => {
    expect(sugerirCuentaHabitual([])).toBeNull();
    expect(sugerirCuentaHabitual([pagado('605')])).toBeNull();
  });

  it('con dos pagados en la misma cuenta la sugiere', () => {
    expect(sugerirCuentaHabitual([pagado('601'), pagado('601')])).toBe('601');
  });

  it('exige al menos el 60 % en la misma cuenta', () => {
    expect(sugerirCuentaHabitual([pagado('6063'), pagado('6063'), pagado('605')])).toBe('6063');
    expect(sugerirCuentaHabitual([pagado('601'), pagado('605')])).toBeNull();
    expect(
      sugerirCuentaHabitual([
        pagado('601'),
        pagado('601'),
        pagado('605'),
        pagado('605'),
        pagado('626'),
      ]),
    ).toBeNull();
  });

  it('ignora los pendientes y los gastos sin cuenta', () => {
    expect(sugerirCuentaHabitual([pagado('626'), pendiente('626')])).toBeNull();
    expect(sugerirCuentaHabitual([pagado('626'), pagado(null)])).toBeNull();
    expect(
      sugerirCuentaHabitual([pagado('626'), pagado('626'), pendiente('605'), pendiente('605')]),
    ).toBe('626');
  });
});

describe('cuentaAlCambiarProveedor', () => {
  const conHabitual = { cuenta_contable_habitual: '605' };
  const sinHabitual = { cuenta_contable_habitual: null };

  it('propone la habitual si la cuenta no se tocó a mano', () => {
    expect(
      cuentaAlCambiarProveedor({
        cuentaActual: '',
        cuentaTocadaAMano: false,
        proveedor: conHabitual,
      }),
    ).toBe('605');
    expect(
      cuentaAlCambiarProveedor({
        cuentaActual: '601',
        cuentaTocadaAMano: false,
        proveedor: conHabitual,
      }),
    ).toBe('605');
  });

  it('nunca pisa una cuenta elegida a mano', () => {
    expect(
      cuentaAlCambiarProveedor({
        cuentaActual: '626',
        cuentaTocadaAMano: true,
        proveedor: conHabitual,
      }),
    ).toBe('626');
    expect(
      cuentaAlCambiarProveedor({
        cuentaActual: '',
        cuentaTocadaAMano: true,
        proveedor: conHabitual,
      }),
    ).toBe('');
  });

  it('sin habitual o sin proveedor deja la cuenta que había', () => {
    expect(
      cuentaAlCambiarProveedor({
        cuentaActual: '601',
        cuentaTocadaAMano: false,
        proveedor: sinHabitual,
      }),
    ).toBe('601');
    expect(
      cuentaAlCambiarProveedor({ cuentaActual: '', cuentaTocadaAMano: false, proveedor: null }),
    ).toBe('');
  });
});
