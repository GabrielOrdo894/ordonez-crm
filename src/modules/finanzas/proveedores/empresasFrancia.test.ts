import { describe, it, expect } from 'vitest';
import { tvaIntracomDesdeSiren } from './empresasFrancia';

describe('tvaIntracomDesdeSiren', () => {
  it('calcula la clave oficial a partir del SIREN', () => {
    expect(tvaIntracomDesdeSiren('404833048')).toBe('FR83404833048');
  });
  it('acepta un SIRET (usa sus 9 primeras cifras) y espacios', () => {
    expect(tvaIntracomDesdeSiren('404 833 048 00022')).toBe('FR83404833048');
  });
  it('rellena la clave a dos cifras', () => {
    // SIREN ≡ 30 (mod 97): 12 + 90 = 102 ≡ 5
    const siren = String(97 * 1000000 + 30).padStart(9, '0');
    expect(tvaIntracomDesdeSiren(siren)).toBe(`FR05${siren}`);
  });
  it('devuelve null si no es un SIREN ni un SIRET', () => {
    expect(tvaIntracomDesdeSiren('')).toBeNull();
    expect(tvaIntracomDesdeSiren('12345')).toBeNull();
    expect(tvaIntracomDesdeSiren('ABCDEFGHI')).toBeNull();
  });
});
