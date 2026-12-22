import { describe, expect, it } from 'vitest';
import { hoyLocalIso, sumarDiasIso } from '../../lib/fechas';
import { CATALOGOS_VISITAS_DEFECTO } from './catalogos';
import {
  avisoContactoIncompleto,
  conHoraInicio,
  conLugar,
  construirVisita,
  validarVisita,
  VISITA_VACIA,
  zonaDesdeCiudad,
  type DatosVisita,
} from './datosVisita';

const completa: DatosVisita = {
  ...VISITA_VACIA,
  nombre: 'Ana',
  apellidos: 'Etxe',
  telefono: '+34 659 88 47 06',
  email: 'ana@example.com',
  direccion: 'Calle Mayor 1, Irún, España',
  tipo: 'Cocina',
  fecha_visita: hoyLocalIso(),
  empleado: 'Ricardo Ordoñez',
};

describe('validarVisita', () => {
  it('acepta una visita completa para hoy', () => {
    expect(validarVisita(completa, { rechazarPasadas: true })).toEqual({});
  });
  it('exige tipo, empleado, fecha y dirección', () => {
    expect(Object.keys(validarVisita(VISITA_VACIA)).sort()).toEqual(
      [
        'apellidos',
        'direccion',
        'email',
        'empleado',
        'fecha_visita',
        'nombre',
        'telefono',
        'tipo',
      ].sort(),
    );
  });
  it('basta con teléfono o email, pero el teléfono lleva prefijo', () => {
    expect(validarVisita({ ...completa, telefono: '' })).toEqual({});
    expect(validarVisita({ ...completa, email: '' })).toEqual({});
    expect(validarVisita({ ...completa, telefono: '659884706' }).telefono).toContain('prefijo');
    expect(validarVisita({ ...completa, telefono: '+34 65' }).telefono).toContain('incompleto');
  });
  it('rechaza un email mal escrito', () => {
    expect(validarVisita({ ...completa, email: 'ana@' }).email).toBeTruthy();
  });
  it('rechaza una fecha pasada solo si se pide (borrador antiguo del móvil)', () => {
    const ayer = { ...completa, fecha_visita: sumarDiasIso(hoyLocalIso(), -1) };
    expect(validarVisita(ayer)).toEqual({});
    expect(validarVisita(ayer, { rechazarPasadas: true }).fecha_visita).toContain('pasado');
  });
});

describe('avisoContactoIncompleto', () => {
  it('avisa del que falta', () => {
    expect(avisoContactoIncompleto(completa)).toBeNull();
    expect(avisoContactoIncompleto({ ...completa, telefono: '' })?.titulo).toContain('teléfono');
    expect(avisoContactoIncompleto({ ...completa, email: '' })?.titulo).toContain('email');
  });
});

describe('zonas y horas', () => {
  it('reconoce la zona por la ciudad del país', () => {
    expect(zonaDesdeCiudad('San Sebastián', 'España', CATALOGOS_VISITAS_DEFECTO)).toBe(
      'Donostia/San Sebastián',
    );
    expect(zonaDesdeCiudad('Ciboure', 'Francia', CATALOGOS_VISITAS_DEFECTO)).toBe('Ciboure');
    expect(zonaDesdeCiudad('Lasarte-Oria', 'España', CATALOGOS_VISITAS_DEFECTO)).toBeNull();
  });
  it('al cambiar de país sin zona conocida pone la de ese país', () => {
    const r = conLugar(
      completa,
      { direccion: 'x', lat: 1, lng: 2, pais: 'Francia', ciudad: 'Pau' },
      CATALOGOS_VISITAS_DEFECTO,
    );
    expect(r).toMatchObject({ pais: 'Francia', zona: 'Hendaye', lat: 1, lng: 2 });
  });
  it('mantiene la duración al cambiar la hora y no genera NaN', () => {
    const larga = { ...completa, hora_visita: '12:00', hora_fin_visita: '13:30' };
    expect(conHoraInicio(larga, '18:00')).toMatchObject({
      hora_visita: '18:00',
      hora_fin_visita: '19:30',
    });
    const vacia = conHoraInicio(larga, '');
    expect(vacia.hora_visita).toBe('');
    expect(conHoraInicio(vacia, '17:00').hora_fin_visita).toBe('18:00');
  });
});

describe('construirVisita', () => {
  it('guarda vacíos como null, teléfono internacional y estado Pendiente', () => {
    const v = construirVisita({ ...completa, email: '', telefono: '+34659884706' }, []);
    expect(v).toMatchObject({
      telefono: '+34 659 88 47 06',
      email: null,
      descripcion: null,
      estado: 'Pendiente',
      estado_pipeline: 'Contacto',
      google_event_id: null,
      proyecto_id: null,
    });
  });
});
