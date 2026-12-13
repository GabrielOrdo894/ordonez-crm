import { describe, expect, it } from 'vitest';
import { diffCampos, esTablaInexistente, formatearValorCambio } from './registroCambiosConfig';

describe('diffCampos', () => {
  it('solo devuelve los ajustes que cambiaron, con vacío/null/undefined como iguales', () => {
    const cambios = diffCampos([
      { ajuste: 'Umbral', antes: 4000, despues: 5000 },
      { ajuste: 'Web', antes: null, despues: '' },
      { ajuste: 'Email', antes: undefined, despues: '  ' },
      { ajuste: 'Activado', antes: false, despues: true },
    ]);
    expect(cambios).toEqual([
      { ajuste: 'Umbral', antes: '4000', despues: '5000' },
      { ajuste: 'Activado', antes: 'Desactivado', despues: 'Activado' },
    ]);
  });

  it('enmascara el IBAN y resume los textos largos', () => {
    const [iban, tc] = diffCampos([
      { ajuste: 'IBAN', antes: 'ES98 0000 0000 0000 0000 9876', despues: 'ES12 3456 7890 1200 0000 1234', tipo: 'iban' },
      { ajuste: 'T&C', antes: 'abc', despues: 'abcdef', tipo: 'texto-largo' },
    ]);
    expect(iban).toEqual({ ajuste: 'IBAN', antes: 'ES98 … 9876', despues: 'ES12 … 1234' });
    expect(tc).toEqual({ ajuste: 'T&C', antes: '3 caracteres', despues: '6 caracteres' });
  });
});

describe('formatearValorCambio', () => {
  it('cuenta listas y corta textos de más de 60 caracteres', () => {
    expect(formatearValorCambio(['a@b.com'])).toBe('1 elemento');
    expect(formatearValorCambio(['a', 'b'])).toBe('2 elementos');
    expect(formatearValorCambio('x'.repeat(80))).toHaveLength(58);
    expect(formatearValorCambio('')).toBe('(vacío)');
  });
});

describe('esTablaInexistente', () => {
  it('reconoce la tabla sin crear y no confunde otros errores', () => {
    expect(esTablaInexistente({ code: 'PGRST205', message: 'Could not find the table' })).toBe(true);
    expect(esTablaInexistente({ code: '42P01' })).toBe(true);
    expect(esTablaInexistente({ code: '42501', message: 'permission denied' })).toBe(false);
    expect(esTablaInexistente(null)).toBe(false);
  });
});
