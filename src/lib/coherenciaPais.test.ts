import { describe, expect, it } from 'vitest';
import {
  cuentaGuardadaValida,
  entidadConCuenta,
  paisDeDireccion,
  paisDeIban,
  verificarCoherenciaPais,
} from './coherenciaPais';

const IBAN_ES = 'ES1920803622853040082845';
const IBAN_FR = 'FR76 1690 6500 2887 0767 6655 809';
const ENTIDAD_FR = { razon_social: 'Reformas Ordoñez', nombre_titular: 'Reformas Ordoñez', banco: 'Crédit Agricole', iban: IBAN_FR, bic: 'AGRIFRPP869' };

describe('paisDeIban', () => {
  it('lee el prefijo con o sin espacios', () => {
    expect(paisDeIban(IBAN_ES)).toBe('España');
    expect(paisDeIban(IBAN_FR)).toBe('Francia');
    expect(paisDeIban(' fr76 0000')).toBe('Francia');
    expect(paisDeIban('DE89 3704')).toBeNull();
    expect(paisDeIban(null)).toBeNull();
  });
});

describe('paisDeDireccion', () => {
  it.each([
    ['59 Chem. Zapatain Bidea, 64210 Guéthary, France', 'Francia'],
    ['19 Rue des Déportés, 64700 Hendaye', 'Francia'],
    ['Allée des Basques, Socoa, 64500 Ciboure, France', 'Francia'],
    ['All. des Basques, 51100 Reims, Francia', 'Francia'],
    ['Rue des Déportés, Hendaya', 'Francia'],
    ['Sarasate Karrika, 6, 20304 Irun, Gipuzkoa, España', 'España'],
    ['Irún (dirección exacta pendiente de confirmar)', 'España'],
    ['Ola Kalea, 8, 20160 Behea', 'España'],
  ])('%s → %s', (dir, pais) => {
    expect(paisDeDireccion(dir)).toBe(pais);
  });

  it('no adivina si no hay pistas', () => {
    expect(paisDeDireccion('')).toBeNull();
    expect(paisDeDireccion('Calle Mayor 3')).toBeNull();
    expect(paisDeDireccion(null)).toBeNull();
  });
});

describe('entidadConCuenta', () => {
  it('ignora una cuenta española guardada en un presupuesto de Francia (caso P-2026-0115)', () => {
    const p = { pais: 'Francia', banco_titular: 'Mario Ricardo Ordoñez Quevedo', banco_nombre: 'Abanca', banco_iban: IBAN_ES, banco_bic: null };
    expect(cuentaGuardadaValida(p)).toBe(false);
    const e = entidadConCuenta(ENTIDAD_FR, p);
    expect(e.iban).toBe(IBAN_FR);
    expect(e.nombre_titular).toBe('Reformas Ordoñez');
    expect(e.banco).toBe('Crédit Agricole');
  });

  it('respeta la cuenta guardada si es del mismo país (copia del documento)', () => {
    const viejo = 'FR76 1111 2222 3333 4444 5555 365';
    const e = entidadConCuenta(ENTIDAD_FR, { pais: 'Francia', banco_iban: viejo, banco_nombre: 'Credit Agricole' });
    expect(e.iban).toBe(viejo);
    expect(e.banco).toBe('Credit Agricole');
  });

  it('sin cuenta guardada usa la de la entidad', () => {
    expect(entidadConCuenta(ENTIDAD_FR, { pais: 'Francia' }).iban).toBe(IBAN_FR);
  });
});

describe('verificarCoherenciaPais', () => {
  const base = { pais: 'Francia', idioma: 'Français', cliente_dir: '59 Chem. Zapatain Bidea, 64210 Guéthary, France' };

  it('presupuesto correcto: sin avisos', () => {
    expect(verificarCoherenciaPais({ ...base, banco_iban: IBAN_FR })).toEqual([]);
  });

  it('cliente hispanohablante con obra en Francia es normal (caso Jon)', () => {
    expect(verificarCoherenciaPais({ ...base, idioma: 'Español' })).toEqual([]);
  });

  it('detecta la cuenta española en un presupuesto de Francia', () => {
    const a = verificarCoherenciaPais({ ...base, banco_iban: IBAN_ES });
    expect(a.map((x) => x.codigo)).toEqual(['cuenta_otro_pais']);
    expect(a[0].gravedad).toBe('error');
    expect(a[0].texto).toContain('…2845');
  });

  it('detecta un presupuesto de España para una obra en Francia', () => {
    const a = verificarCoherenciaPais({ ...base, pais: 'España' });
    expect(a.map((x) => x.codigo)).toEqual(['direccion_otro_pais', 'frances_en_espana']);
  });

  it('usa la dirección de la visita si el presupuesto no la tiene', () => {
    const a = verificarCoherenciaPais(
      { pais: 'España', idioma: 'Español', cliente_dir: '' },
      { pais: 'Francia', direccion: '19 Rue des Déportés, 64700 Hendaye, France' },
    );
    expect(a.map((x) => x.codigo)).toEqual(['direccion_otro_pais']);
  });

  it('avisa si la visita está en otro país aunque la dirección no lo diga', () => {
    const a = verificarCoherenciaPais({ pais: 'España', idioma: 'Español', cliente_dir: 'Calle Mayor 3' }, { pais: 'Francia', direccion: null });
    expect(a.map((x) => x.codigo)).toEqual(['visita_otro_pais']);
  });
});
