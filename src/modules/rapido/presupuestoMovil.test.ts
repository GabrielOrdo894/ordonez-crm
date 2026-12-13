import { describe, expect, it } from 'vitest';
import type { Cliente } from '../clientes/types';
import type { Visita } from '../visitas/types';
import type { LineaCatalogo } from '../finanzas/lineas';
import {
  borradorNuevo,
  cambiarCantidad,
  clienteParaPresupuesto,
  construirNuevoPresupuesto,
  duplicarLinea,
  filtrarClientes,
  iniciales,
  lineaDesdeCatalogo,
  pendientePorTelefono,
  quitarLinea,
  recalcular,
  totalesBorrador,
  urlLlamada,
  urlWhatsapp,
  validarBorrador,
} from './presupuestoMovil';

function visita(p: Partial<Visita>): Visita {
  return {
    id: 'v1',
    created_at: '2026-12-01T10:00:00Z',
    nombre: 'Marie',
    apellidos: 'Dupont',
    telefono: '+33 6 87 52 40 12',
    email: 'marie@example.com',
    idioma: 'Français',
    direccion: '12 rue des Pins, Hendaye',
    direccion_extra: null,
    zona: 'Hendaye',
    pais: 'Francia',
    tipo: 'Baño',
    fecha_visita: '2026-12-13',
    hora_visita: '10:00:00',
    estado: 'Pendiente',
    ...p,
  } as Visita;
}

function cliente(p: Partial<Cliente> = {}, v: Partial<Visita> = {}): Cliente {
  const vs = [visita(v)];
  return {
    id: '687524012',
    nombre: vs[0].nombre,
    apellidos: vs[0].apellidos,
    telefono: vs[0].telefono,
    email: vs[0].email,
    zona: vs[0].zona,
    pais: vs[0].pais,
    visitas: vs,
    ...p,
  };
}

const catalogo: LineaCatalogo = {
  id: 'c1',
  designacion: 'Pose de carrelage',
  referencia: 'CAR-01',
  descripcion: null,
  unidad: 'm2',
  tipo_servicio: 'Travaux',
  precio_unit: 45,
  idioma: 'fr',
};

describe('borrador del creador móvil', () => {
  it('copia los datos del cliente como PresupuestoForm (última visita, país e idioma)', () => {
    const datos = clienteParaPresupuesto(cliente());
    expect(datos).toMatchObject({
      nombre: 'Marie Dupont',
      visitaId: 'v1',
      pais: 'Francia',
      idioma: 'Français',
      direccion: '12 rue des Pins, Hendaye',
    });
    expect(borradorNuevo(cliente()).tipoIva).toBe('TVA_10');
    expect(borradorNuevo(cliente({ pais: 'España' }, { idioma: 'Español' })).tipoIva).toBe(
      'IVA_21',
    );
  });

  it('calcula la línea del catálogo con el IVA del documento', () => {
    const l = lineaDesdeCatalogo(catalogo, 'TVA_10');
    expect(l).toMatchObject({
      referencia: 'CAR-01',
      cantidad: 1,
      total_sin_iva: 45,
      total_con_iva: 49.5,
    });
  });

  it('cambia cantidades, duplica y quita; a 0 la partida desaparece', () => {
    const l = lineaDesdeCatalogo(catalogo, 'TVA_20');
    let lineas = cambiarCantidad([l], 0, 1, 'TVA_20');
    expect(lineas[0]).toMatchObject({ cantidad: 2, total_sin_iva: 90, total_con_iva: 108 });
    lineas = duplicarLinea(lineas, 0);
    expect(lineas).toHaveLength(2);
    expect(lineas[1]).not.toBe(lineas[0]);
    lineas = quitarLinea(lineas, 1);
    expect(lineas).toHaveLength(1);
    expect(cambiarCantidad([l], 0, -1, 'TVA_20')).toHaveLength(0);
  });

  it('recalcula al cambiar el IVA y da base, impuesto y total', () => {
    const lineas = recalcular([lineaDesdeCatalogo(catalogo, 'TVA_10')], 'TVA_20');
    expect(totalesBorrador({ lineas })).toEqual({ base: 45, iva: 9, total: 54 });
  });

  it('exige referencia, designación y tipo de servicio en cada línea', () => {
    const b = borradorNuevo(cliente());
    expect(validarBorrador(b)).toBe('Añade al menos una partida');
    const sinTipo = { ...lineaDesdeCatalogo(catalogo, 'TVA_10'), tipo_servicio: '—' };
    expect(validarBorrador({ ...b, lineas: [sinTipo] })).toMatch(/tipo de servicio/);
    expect(validarBorrador({ ...b, lineas: [lineaDesdeCatalogo(catalogo, 'TVA_10')] })).toBeNull();
  });

  it('construye un Borrador con validez emisión + 15 días y sin firma ni Documenso', () => {
    const b = {
      ...borradorNuevo(cliente()),
      titulo: ' Salle de bain ',
      lineas: [lineaDesdeCatalogo(catalogo, 'TVA_10')],
    };
    const nuevo = construirNuevoPresupuesto(b, '2026-12-25', { iban: 'FR76 0000' });
    expect(nuevo).toMatchObject({
      numero: null,
      estado: 'Borrador',
      tipo: 'normal',
      formato: 'rapido',
      fecha_emision: '2026-12-25',
      fecha_validez: '2027-01-09',
      titulo: 'Salle de bain',
      visita_id: 'v1',
      cliente_tel: '+33 6 87 52 40 12',
      banco_iban: 'FR76 0000',
      documenso_signing_url: null,
      firmado: false,
    });
  });
});

describe('buscador de clientes', () => {
  const lista = [
    cliente(),
    cliente(
      {
        id: '659884706',
        nombre: 'José',
        apellidos: 'García',
        telefono: '+34 659 88 47 06',
        zona: 'Irún',
      },
      { id: 'v2', direccion: 'Calle Mayor 3' },
    ),
  ];

  it('busca por nombre sin acentos, por calle y por teléfono', () => {
    expect(filtrarClientes(lista, 'jose garcia').map((c) => c.id)).toEqual(['659884706']);
    expect(filtrarClientes(lista, 'mayor').map((c) => c.id)).toEqual(['659884706']);
    expect(filtrarClientes(lista, '0687 52').map((c) => c.id)).toEqual(['687524012']);
    expect(filtrarClientes(lista, '+34 659 88').map((c) => c.id)).toEqual(['659884706']);
    expect(filtrarClientes(lista, '')).toHaveLength(2);
  });
});

describe('pendiente de cobro por cliente', () => {
  it('agrupa por los últimos 9 dígitos y descuenta lo cobrado', () => {
    const linea = {
      ...lineaDesdeCatalogo(catalogo, 'TVA_10'),
      total_sin_iva: 1000,
      total_con_iva: 1100,
    };
    const mapa = pendientePorTelefono([
      {
        cliente_tel: '+33 6 87 52 40 12',
        estado_cobro: 'Pendiente',
        tipo: 'normal',
        lineas: [linea],
        monto_pagado: 100,
      } as never,
      {
        cliente_tel: '0687524012',
        estado_cobro: 'Cobrada',
        tipo: 'normal',
        lineas: [linea],
        monto_pagado: 1100,
      } as never,
      {
        cliente_tel: '+34 659 88 47 06',
        estado_cobro: 'Cobrada',
        tipo: 'normal',
        lineas: [linea],
        monto_pagado: 1100,
      } as never,
    ]);
    expect(mapa.get('687524012')).toBe(1000);
    expect(mapa.has('659884706')).toBe(false);
  });
});

describe('llamar y WhatsApp', () => {
  it('WhatsApp solo con prefijo de país; nunca se adivina', () => {
    expect(urlWhatsapp('+33 6 87 52 40 12')).toBe('https://wa.me/33687524012');
    expect(urlWhatsapp('06 87 52 40 12')).toBe('https://wa.me/33687524012');
    expect(urlWhatsapp('+34 659 88 47 06')).toBe('https://wa.me/34659884706');
    expect(urlWhatsapp('659884706')).toBeNull();
    expect(urlWhatsapp(null)).toBeNull();
  });

  it('enlace de llamada e iniciales', () => {
    expect(urlLlamada('+34 659 88 47 06')).toBe('tel:+34659884706');
    expect(urlLlamada('—')).toBeNull();
    expect(iniciales('Marie Dupont')).toBe('MD');
    expect(iniciales('')).toBe('·');
  });
});
