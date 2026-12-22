import { describe, expect, it } from 'vitest';
import { hoyLocalIso, sumarDiasIso } from '../../lib/fechas';
import type { Cliente, ClientePotencial } from '../clientes/types';
import type { Visita } from '../visitas/types';
import {
  erroresDePaso,
  potencialCompleto,
  primerPasoConErrores,
  visitaDeCliente,
  visitaDePotencial,
  visitaNueva,
  visitasSolapadas,
} from './borradorVisita';

const completo = {
  nombre: 'Ana',
  apellidos: 'Etxe',
  telefono: '+34 659 88 47 06',
  email: '',
  direccion: 'Calle Mayor 1',
  tipo: 'Cocina',
  fecha_visita: hoyLocalIso(),
  empleado: 'Ricardo Ordoñez',
};

describe('pasos', () => {
  it('cada paso exige solo lo suyo', () => {
    const b = visitaNueva('nuevo');
    expect(Object.keys(erroresDePaso(b, 1))).toEqual(['nombre', 'apellidos', 'telefono', 'email']);
    expect(Object.keys(erroresDePaso(b, 2))).toEqual(['direccion', 'tipo']);
    expect(Object.keys(erroresDePaso(b, 3))).toEqual(['fecha_visita', 'empleado']);
    expect(primerPasoConErrores(b)).toBe(1);
  });
  it('completa: ninguno; con la fecha ya pasada o sin hora vuelve al paso 3', () => {
    expect(primerPasoConErrores(visitaNueva('nuevo', completo))).toBeNull();
    const ayer = sumarDiasIso(hoyLocalIso(), -1);
    expect(primerPasoConErrores(visitaNueva('nuevo', { ...completo, fecha_visita: ayer }))).toBe(3);
    expect(primerPasoConErrores(visitaNueva('nuevo', { ...completo, hora_visita: '' }))).toBe(3);
  });
});

describe('de dónde sale el cliente', () => {
  it('un cliente trae la dirección de su última visita, pero no el tipo ni el empleado', () => {
    const b = visitaDeCliente({
      nombre: 'Ana',
      apellidos: 'Etxe',
      telefono: '+33 6 87 52 40 12',
      email: null,
      visitas: [
        { idioma: 'Français', direccion: 'Rue 1', pais: 'Francia', zona: 'Hendaye', tipo: 'Baño' },
      ],
    } as unknown as Cliente);
    expect(b.datos).toMatchObject({
      idioma: 'Français',
      direccion: 'Rue 1',
      zona: 'Hendaye',
      tipo: '',
      empleado: '',
    });
  });
  it('un potencial divide el nombre y detecta si le faltan datos', () => {
    const p: ClientePotencial = {
      id: '1',
      origen: 'solicitud',
      nombre: 'Beñat Estala',
      telefono: '+34 695 71 46 04',
      email: 'b@example.com',
      idioma: 'es',
      detalle: null,
    };
    expect(potencialCompleto(p)).toBe(true);
    expect(visitaDePotencial(p).datos).toMatchObject({
      nombre: 'Beñat',
      apellidos: 'Estala',
      contacto: 'Formulario',
    });
    const sinNombre = { ...p, nombre: 'b@example.com' };
    expect(potencialCompleto(sinNombre)).toBe(false);
    expect(visitaDePotencial(sinNombre).datos.nombre).toBe('');
  });
});

describe('visitasSolapadas', () => {
  const v = (x: Partial<Visita>) =>
    ({
      id: 'v',
      estado: 'Pendiente',
      fecha_visita: completo.fecha_visita,
      hora_visita: '18:00:00',
      hora_fin_visita: null,
      ...x,
    }) as Visita;
  const d = visitaNueva('nuevo', {
    ...completo,
    hora_visita: '18:30',
    hora_fin_visita: '19:30',
  }).datos;
  it('avisa si coinciden y no si una empieza al acabar la otra', () => {
    expect(visitasSolapadas(d, [v({})], 'n')).toHaveLength(1);
    expect(visitasSolapadas(d, [v({ hora_fin_visita: '18:30:00' })], 'n')).toHaveLength(0);
    expect(visitasSolapadas(d, [v({ estado: 'Cancelada' }), v({ id: 'n' })], 'n')).toHaveLength(0);
  });
});
