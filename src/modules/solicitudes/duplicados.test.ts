import { describe, expect, it } from 'vitest';
import { buscarCoincidencias, motivoCoincidencia, notaUnion } from './duplicados';

describe('motivoCoincidencia', () => {
  it('cruza el teléfono por los últimos 9 dígitos', () => {
    expect(motivoCoincidencia({ telefono: '+33 6 87 52 40 12', email: null }, { telefono: '0687524012', email: null })).toBe('telefono');
  });
  it('cruza el email sin mayúsculas ni espacios', () => {
    expect(motivoCoincidencia({ telefono: null, email: ' Ana@Mail.com' }, { telefono: null, email: 'ana@mail.com' })).toBe('email');
  });
  it('marca las dos coincidencias', () => {
    expect(
      motivoCoincidencia({ telefono: '+34 659 88 47 06', email: 'a@b.es' }, { telefono: '659884706', email: 'A@B.es' }),
    ).toBe('telefono_email');
  });
  it('no cruza teléfonos cortos ni vacíos', () => {
    expect(motivoCoincidencia({ telefono: '1234', email: null }, { telefono: '1234', email: null })).toBeNull();
    expect(motivoCoincidencia({ telefono: null, email: null }, { telefono: null, email: null })).toBeNull();
  });
});

describe('buscarCoincidencias', () => {
  it('excluye la propia fila y lo que no coincide', () => {
    const r = buscarCoincidencias({ id: 'a', telefono: '659884706', email: null }, [
      { id: 'a', telefono: '659884706', email: null },
      { id: 'b', telefono: '+34659884706', email: null },
      { id: 'c', telefono: '600000000', email: null },
    ]);
    expect(r.map((x) => x.id)).toEqual(['b']);
  });
});

describe('notaUnion', () => {
  it('añade la línea a las notas previas', () => {
    expect(notaUnion('Previa', '2026-12-10', 'Ana')).toBe('Previa\n2026-12-10: unida a la solicitud de Ana (duplicada).');
    expect(notaUnion(null, '2026-12-10', 'Ana')).toBe('2026-12-10: unida a la solicitud de Ana (duplicada).');
  });
});
