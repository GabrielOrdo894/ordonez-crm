import { describe, it, expect } from 'vitest';
import { agruparObrasCliente, claveDireccion, resumenObra } from './obrasCliente';
import type { FacturaObra, GaleriaObra, PresupuestoObra, ProyectoObra, VisitaObra } from './obrasCliente';
import { urlGoogleMaps } from '../../lib/direcciones';
import type { Linea } from '../finanzas/lineas';

const linea = (totalConIva: number): Linea => ({
  designacion: 'x',
  referencia: 'R',
  descripcion: '',
  unidad: 'ud',
  tipo_servicio: 'Obra',
  cantidad: 1,
  precio_unit: totalConIva,
  total_sin_iva: totalConIva,
  total_con_iva: totalConIva,
  es_incluido: false,
});

const DIR = '14 Rue des Mimosas, 64700 Hendaye, France';

const visita = (id: string, fecha: string, extra: Partial<VisitaObra> = {}): VisitaObra => ({
  id,
  fecha_visita: fecha,
  direccion: DIR,
  tipo: 'Baño',
  estado: 'Realizada',
  ...extra,
});
const presupuesto = (id: string, extra: Partial<PresupuestoObra> = {}): PresupuestoObra => ({
  id,
  numero: id.toUpperCase(),
  visita_id: null,
  fecha_emision: '2026-09-29',
  estado: 'Pendiente',
  tipo: 'normal',
  lineas: [linea(1000)],
  ...extra,
});
const factura = (id: string, extra: Partial<FacturaObra> = {}): FacturaObra => ({
  id,
  numero: id.toUpperCase(),
  presupuesto_id: null,
  visita_id: null,
  fecha_factura: '2026-10-06',
  estado_cobro: 'Pendiente',
  monto_pagado: 0,
  lineas: [linea(500)],
  ...extra,
});

const agrupar = (d: {
  visitas?: VisitaObra[];
  presupuestos?: PresupuestoObra[];
  facturas?: FacturaObra[];
  proyectos?: ProyectoObra[];
  galerias?: GaleriaObra[];
}) =>
  agruparObrasCliente({
    visitas: d.visitas ?? [],
    presupuestos: d.presupuestos ?? [],
    facturas: d.facturas ?? [],
    proyectos: d.proyectos ?? [],
    galerias: d.galerias ?? [],
  });

describe('claveDireccion', () => {
  it('cruza la dirección de Google Maps con la escrita a mano en el presupuesto', () => {
    expect(claveDireccion(DIR)).toBe(claveDireccion('14 rue des mimosas 64700 HENDAYE'));
  });
  it('quita acentos y signos', () => {
    expect(claveDireccion('Calle Mayor, 5, Irún')).toBe('calle mayor');
    expect(claveDireccion('Pº de Colón 12, 20302 Irún')).toBe(claveDireccion('Pº de Colon 12 20302 Irun'));
  });
  it('sin calle reconocible no da clave', () => {
    expect(claveDireccion('64700 Hendaye')).toBeNull();
    expect(claveDireccion('')).toBeNull();
    expect(claveDireccion(null)).toBeNull();
  });
});

describe('urlGoogleMaps', () => {
  it('codifica la dirección en el enlace de búsqueda', () => {
    expect(urlGoogleMaps(' 14 Rue des Mimosas, 64700 Hendaye ')).toBe(
      'https://www.google.com/maps/search/?api=1&query=14%20Rue%20des%20Mimosas%2C%2064700%20Hendaye',
    );
  });
});

describe('agruparObrasCliente', () => {
  it('une visita, presupuesto, avenant, factura, rectificativa, planning y galería de la misma obra', () => {
    const obras = agrupar({
      visitas: [visita('v1', '2026-09-22')],
      presupuestos: [
        presupuesto('p1', { visita_id: 'v1', estado: 'Aceptado', titulo: 'Rénovation de salle de bain' }),
        presupuesto('p2', { avenant_de_id: 'p1', estado: 'Aceptado' }),
      ],
      facturas: [factura('f1', { presupuesto_id: 'p1' }), factura('f2', { factura_original_id: 'f1', tipo: 'rectificativa' })],
      proyectos: [{ id: 'r1', visita_id: null, presupuesto_id: 'p1', nombre_obra: 'Baño', fecha_inicio: '2026-10-19' }],
      galerias: [{ id: 'g1', visita_id: null, proyecto_id: null, presupuesto_id: 'p2', factura_id: null }],
    });
    expect(obras).toHaveLength(1);
    expect(obras[0].titulo).toBe('Rénovation de salle de bain');
    expect(obras[0].presupuestos.map((p) => p.id).sort()).toEqual(['p1', 'p2']);
    expect(obras[0].facturas).toHaveLength(2);
    expect(obras[0].proyectos).toHaveLength(1);
    expect(obras[0].galerias).toHaveLength(1);
    expect(obras[0].direccion).toBe(DIR);
  });

  it('el normal que sustituye a un orientativo es la misma obra', () => {
    const obras = agrupar({
      presupuestos: [
        presupuesto('o1', { tipo: 'orientativo', estado: 'Aceptado', titulo: 'Orientativo' }),
        presupuesto('n1', { presupuesto_origen_id: 'o1', titulo: 'Cocina' }),
      ],
    });
    expect(obras).toHaveLength(1);
    expect(obras[0].titulo).toBe('Cocina');
  });

  it('dos obras con documentos en la misma dirección no se funden', () => {
    const obras = agrupar({
      visitas: [visita('v1', '2026-09-22'), visita('v2', '2026-11-18', { tipo: 'Cocina' })],
      presupuestos: [
        presupuesto('p1', { visita_id: 'v1', fecha_emision: '2026-09-29' }),
        presupuesto('p2', { visita_id: 'v2', fecha_emision: '2026-12-01' }),
      ],
    });
    expect(obras).toHaveLength(2);
    // La más reciente primero.
    expect(obras[0].presupuestos[0].id).toBe('p2');
  });

  it('la visita de revisión sin documentos va a la obra de la misma dirección anterior a ella', () => {
    const obras = agrupar({
      visitas: [
        visita('v1', '2026-09-22'),
        visita('v2', '2026-11-18', { tipo: 'Cocina' }),
        visita('rev', '2026-12-15', { direccion: '14 rue des Mimosas 64700 Hendaye', tipo: 'Revisión' }),
      ],
      presupuestos: [
        presupuesto('p1', { visita_id: 'v1', fecha_emision: '2026-09-29' }),
        presupuesto('p2', { visita_id: 'v2', fecha_emision: '2026-12-01' }),
      ],
    });
    expect(obras).toHaveLength(2);
    const conRevision = obras.find((o) => o.visitas.some((v) => v.id === 'rev'));
    expect(conRevision?.presupuestos[0].id).toBe('p2');
  });

  it('la visita de seguimiento agendada desde Planning va a su obra aunque la dirección no cruce', () => {
    const obras = agrupar({
      visitas: [visita('v1', '2026-09-22'), visita('seg', '2026-10-25', { direccion: null, proyecto_id: 'r1' })],
      presupuestos: [presupuesto('p1', { visita_id: 'v1' })],
      proyectos: [{ id: 'r1', visita_id: 'v1', presupuesto_id: 'p1', nombre_obra: 'Baño', fecha_inicio: null }],
    });
    expect(obras).toHaveLength(1);
    expect(obras[0].visitas).toHaveLength(2);
  });

  it('visitas sueltas sin documentos: una obra por dirección', () => {
    const obras = agrupar({
      visitas: [
        visita('a', '2026-09-01'),
        visita('b', '2026-09-08'),
        visita('c', '2026-09-10', { direccion: 'Calle Mayor 5, 20302 Irún' }),
      ],
    });
    expect(obras).toHaveLength(2);
    expect(obras.find((o) => o.visitas.length === 2)?.visitas.map((v) => v.id)).toEqual(['b', 'a']);
  });

  it('la clave de la obra no depende del orden de los datos', () => {
    const d = {
      visitas: [visita('v1', '2026-09-22')],
      presupuestos: [presupuesto('p1', { visita_id: 'v1' })],
    };
    const a = agrupar(d)[0].clave;
    const b = agrupar({ visitas: [...d.visitas].reverse(), presupuestos: [...d.presupuestos].reverse() })[0].clave;
    expect(a).toBe(b);
  });
});

describe('resumenObra', () => {
  it('facturado, cobrado, pendiente y en presupuesto', () => {
    const r = resumenObra({
      presupuestos: [
        presupuesto('p1', { estado: 'Aceptado', lineas: [linea(6345)] }),
        presupuesto('p2', { estado: 'Pendiente', lineas: [linea(4212.4)] }),
      ],
      facturas: [
        factura('f1', { lineas: [linea(1903.5)], monto_pagado: 1903.5, estado_cobro: 'Cobrada' }),
        factura('f2', { lineas: [linea(4921.5)], monto_pagado: 3000, estado_cobro: 'Vencida' }),
      ],
      visitas: [],
    });
    expect(r.facturado).toBeCloseTo(6825);
    expect(r.cobrado).toBeCloseTo(4903.5);
    expect(r.pendiente).toBeCloseTo(1921.5);
    expect(r.enPresupuesto).toBeCloseTo(4212.4);
    expect(r.aceptado).toBeCloseTo(6345);
    expect(r.estado).toEqual({ texto: 'Vencida', variante: 'vencida' });
  });

  it('con un normal y un orientativo aceptados cuenta el normal', () => {
    const r = resumenObra({
      presupuestos: [
        presupuesto('o', { tipo: 'orientativo', estado: 'Aceptado', lineas: [linea(900)] }),
        presupuesto('n', { estado: 'Aceptado', lineas: [linea(1200)] }),
      ],
      facturas: [],
      visitas: [],
    });
    expect(r.aceptado).toBe(1200);
    expect(r.estado?.texto).toBe('Aceptado');
  });

  it('sin documentos refleja el estado de la última visita', () => {
    const r = resumenObra({ presupuestos: [], facturas: [], visitas: [{ estado: 'Pendiente' }] });
    expect(r.estado).toEqual({ texto: 'Visita pendiente', variante: 'pendiente' });
  });
});
