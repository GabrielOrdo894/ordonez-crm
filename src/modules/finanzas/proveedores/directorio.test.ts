import { describe, it, expect } from 'vitest';
import { datosQueFaltan, digitosTelefono, grupoDeCuenta, inicialesProveedor, resumenGastosPorProveedor, SIN_CUENTA } from './directorio';

describe('directorio de proveedores', () => {
  it('grupoDeCuenta usa los grupos del selector de cuentas', () => {
    expect(grupoDeCuenta('605')).toBe('achats');
    expect(grupoDeCuenta('611')).toBe('soustraitance');
    expect(grupoDeCuenta('6226')).toBe('services');
    expect(grupoDeCuenta(null)).toBe(SIN_CUENTA);
    expect(grupoDeCuenta('999')).toBe(SIN_CUENTA);
  });

  it('resumenGastosPorProveedor suma solo el año y guarda el último gasto', () => {
    const m = resumenGastosPorProveedor(
      [
        { proveedor_id: 'a', fecha: '2026-03-01', importe_base: 100, importe_iva: 20 },
        { proveedor_id: 'a', fecha: '2026-11-10', importe_base: 50, importe_iva: 10.5 },
        { proveedor_id: 'a', fecha: '2025-12-30', importe_base: 999, importe_iva: 0 },
        { proveedor_id: 'b', fecha: '2025-05-01', importe_base: 10, importe_iva: 0 },
        { proveedor_id: null, fecha: '2026-01-01', importe_base: 10, importe_iva: 0 },
      ],
      '2026',
    );
    expect(m.get('a')).toEqual({ total: 180.5, cantidad: 2, ultimo: '2026-11-10' });
    expect(m.get('b')).toEqual({ total: 0, cantidad: 0, ultimo: '2025-05-01' });
  });

  it('datosQueFaltan pide nº TVA solo en Francia', () => {
    expect(datosQueFaltan({ pais: 'Francia', identificador: '123', identificador_extra: null, email: 'a@b.fr' })).toEqual(['nº TVA']);
    expect(datosQueFaltan({ pais: 'España', identificador: null, identificador_extra: null, email: null })).toEqual(['CIF', 'email']);
  });

  it('inicialesProveedor quita la forma jurídica', () => {
    expect(inicialesProveedor('Almacenes Txingudi S.L.')).toBe('AT');
    expect(inicialesProveedor('Plâtres de la Nivelle SAS')).toBe('PN');
    expect(inicialesProveedor(null)).toBe('?');
  });

  it('digitosTelefono deja solo los dígitos', () => {
    expect(digitosTelefono('+34 659 88 47 06')).toBe('34659884706');
  });
});
