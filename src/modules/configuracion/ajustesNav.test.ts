import { describe, expect, it } from 'vitest';
import { buscarAjustes, crearIndiceBusqueda, GRUPO_DE_SECCION, SECCIONES } from './ajustesNav';

describe('buscarAjustes', () => {
  const indice = crearIndiceBusqueda([{ etiqueta: 'IBAN', seccion: 'bloque-datos', ajuste: 'datos.fr.iban', palabras: 'cuenta bancaria francia' }]);

  it('encuentra ajustes sin tildes ni mayúsculas', () => {
    expect(buscarAjustes(indice, 'GMAIL')[0].ajuste).toBe('gmail');
    expect(buscarAjustes(indice, 'resena').map((e) => e.seccion)).toContain('bloque-resenas');
    expect(buscarAjustes(indice, 'iban').some((e) => e.ajuste === 'datos.fr.iban')).toBe(true);
  });

  it('exige todas las palabras y no devuelve nada con la consulta vacía', () => {
    expect(buscarAjustes(indice, 'iban francia').every((e) => e.seccion === 'bloque-datos' || e.seccion === 'bloque-banco')).toBe(true);
    expect(buscarAjustes(indice, '   ')).toEqual([]);
    expect(buscarAjustes(indice, 'zzzz')).toEqual([]);
  });

  it('cada sección pertenece a un grupo', () => {
    for (const s of SECCIONES) expect(GRUPO_DE_SECCION[s.id]).toBeDefined();
  });
});
