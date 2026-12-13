import { describe, expect, it } from 'vitest';
import { presupuestosPorCaducar, visitasSinPresupuestoEnviado, type PresupuestoAviso, type VisitaRealizada } from './avisos';

const visita = (id: string, extra: Partial<VisitaRealizada> = {}): VisitaRealizada => ({
  id,
  nombre: 'Ana',
  apellidos: id,
  fecha_visita: '2026-12-01',
  email: null,
  telefono: null,
  idioma: null,
  contacto: null,
  ...extra,
});
const presupuesto = (id: string, extra: Partial<PresupuestoAviso> = {}): PresupuestoAviso => ({
  id,
  numero: id,
  cliente_nombre: null,
  estado: 'Pendiente',
  visita_id: null,
  created_at: '2026-12-01T10:00:00Z',
  fecha_validez: null,
  ...extra,
});

describe('visitasSinPresupuestoEnviado', () => {
  it('un borrador no cuenta como enviado', () => {
    const r = visitasSinPresupuestoEnviado(
      [visita('v1'), visita('v2')],
      [presupuesto('p1', { visita_id: 'v1', estado: 'Borrador' }), presupuesto('p2', { visita_id: 'v2' })],
      [],
    );
    expect(r.map((v) => v.id)).toEqual(['v1']);
  });
  it('excluye las visitas de una solicitud cerrada por teléfono', () => {
    const r = visitasSinPresupuestoEnviado(
      [visita('v1', { telefono: '+34 659 88 47 06' })],
      [],
      [{ id: 's', nombre: null, email: null, telefono: '659884706', created_at: '', visita_id: null, estado: 'No concretada' }],
    );
    expect(r).toEqual([]);
  });
});

describe('presupuestosPorCaducar', () => {
  it('solo Pendientes con validez hasta el límite', () => {
    const r = presupuestosPorCaducar(
      [
        presupuesto('a', { fecha_validez: '2026-12-12' }),
        presupuesto('b', { fecha_validez: '2026-12-30' }),
        presupuesto('c', { fecha_validez: '2026-12-12', estado: 'Aceptado' }),
        presupuesto('d'),
      ],
      '2026-12-17',
    );
    expect(r.map((p) => p.id)).toEqual(['a']);
  });
});
