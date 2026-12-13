import { describe, it, expect } from 'vitest';
import {
  agruparSemana,
  confirmacionCliente,
  cuentaAtras,
  duracionMin,
  estadoVisible,
  franjaDeHora,
  idiomaVisita,
  lunesDe,
  rangoSemana,
  resumenSemana,
} from './semanaVisitas';

describe('estadoVisible / idiomaVisita', () => {
  it('solo tres estados: lo desconocido o null se ve como Pendiente', () => {
    expect(estadoVisible('Realizada')).toBe('Realizada');
    expect(estadoVisible('Cancelada')).toBe('Cancelada');
    expect(estadoVisible('Pendiente')).toBe('Pendiente');
    expect(estadoVisible(null)).toBe('Pendiente');
    expect(estadoVisible('Confirmada')).toBe('Pendiente');
  });

  it('traduce los valores guardados a FR / ES', () => {
    expect(idiomaVisita('Français')).toBe('FR');
    expect(idiomaVisita('Español')).toBe('ES');
    expect(idiomaVisita(null)).toBeNull();
    expect(idiomaVisita('Euskera')).toBeNull();
  });
});

describe('confirmacionCliente', () => {
  const base = { estado: 'Pendiente' as const, aviso_cliente_programado_en: null, aviso_enviado_en: null, aviso_cliente_email: null };
  it('programada solo si sigue pendiente', () => {
    expect(confirmacionCliente({ ...base, aviso_cliente_programado_en: '2026-12-14T07:00:00Z' })).toEqual({
      tipo: 'programada',
      cuando: '2026-12-14T07:00:00Z',
    });
    expect(confirmacionCliente({ ...base, estado: 'Cancelada', aviso_cliente_programado_en: '2026-12-14T07:00:00Z' }).tipo).toBe('sin');
  });
  it('enviada cuando salió el aviso con email de cliente', () => {
    expect(confirmacionCliente({ ...base, aviso_enviado_en: '2026-12-10T10:00:00Z', aviso_cliente_email: 'a@b.fr' }).tipo).toBe('enviada');
    expect(confirmacionCliente({ ...base, aviso_enviado_en: '2026-12-10T10:00:00Z' }).tipo).toBe('sin');
  });
});

describe('semana y franjas', () => {
  it('lunesDe devuelve el lunes, también desde domingo y cruzando año', () => {
    expect(lunesDe('2026-12-12')).toBe('2026-12-07'); // sábado
    expect(lunesDe('2026-12-13')).toBe('2026-12-07'); // domingo
    expect(lunesDe('2026-12-07')).toBe('2026-12-07');
    expect(lunesDe('2027-01-01')).toBe('2026-12-28');
  });

  it('franjaDeHora corta a las 15:00', () => {
    expect(franjaDeHora('09:00:00')).toBe('manana');
    expect(franjaDeHora('14:59')).toBe('manana');
    expect(franjaDeHora('15:00')).toBe('tarde');
    expect(franjaDeHora('18:00:00')).toBe('tarde');
    expect(franjaDeHora(null)).toBe('manana');
  });

  it('agruparSemana reparte lunes a sábado en mañana/tarde, ordena por hora y aparta el domingo', () => {
    const v = (id: string, fecha: string | null, hora: string | null) => ({ id, fecha_visita: fecha, hora_visita: hora });
    const { dias, domingo } = agruparSemana(
      [
        v('a', '2026-12-07', '18:00:00'),
        v('b', '2026-12-07', '12:30:00'),
        v('c', '2026-12-07', '12:00:00'),
        v('d', '2026-12-12', '12:00:00'),
        v('e', '2026-12-13', '11:00:00'),
        v('f', '2026-12-14', '12:00:00'), // semana siguiente
        v('g', null, null),
      ],
      '2026-12-07',
    );
    expect(dias.map((d) => d.fecha)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']);
    expect(dias[0].manana.map((x) => x.id)).toEqual(['c', 'b']);
    expect(dias[0].tarde.map((x) => x.id)).toEqual(['a']);
    expect(dias[5].manana.map((x) => x.id)).toEqual(['d']);
    expect(domingo.map((x) => x.id)).toEqual(['e']);
    expect(dias.flatMap((d) => [...d.manana, ...d.tarde]).some((x) => x.id === 'f')).toBe(false);
  });

  it('resumenSemana cuenta sin canceladas y separa FR / ES', () => {
    const r = resumenSemana(
      [
        { fecha_visita: '2026-12-08', estado: 'Pendiente', idioma: 'Français' },
        { fecha_visita: '2026-12-09', estado: 'Realizada', idioma: 'Español' },
        { fecha_visita: '2026-12-10', estado: 'Cancelada', idioma: 'Français' },
        { fecha_visita: '2026-12-13', estado: 'Pendiente', idioma: 'Français' },
        { fecha_visita: '2026-12-14', estado: 'Pendiente', idioma: 'Español' },
      ],
      '2026-12-07',
    );
    expect(r).toEqual({ total: 3, fr: 2, es: 1 });
  });

  it('rangoSemana de lunes a sábado', () => {
    expect(rangoSemana('2026-12-07')).toBe('7 – 12 dic 2026');
    expect(rangoSemana('2026-11-30')).toBe('30 nov – 5 dic 2026');
    expect(rangoSemana('2026-12-28')).toBe('28 dic 2026 – 2 ene 2027');
  });
});

describe('duracionMin / cuentaAtras', () => {
  it('duración por defecto 60 min', () => {
    expect(duracionMin({ hora_visita: '12:00:00', hora_fin_visita: '13:30:00' })).toBe(90);
    expect(duracionMin({ hora_visita: '12:00:00', hora_fin_visita: null })).toBe(60);
  });

  it('cuenta atrás relativa a la hora local', () => {
    const ahora = new Date(2026, 11, 12, 12, 40); // sáb 12 dic 12:40
    const v = (fecha: string, hora: string, fin: string | null = null) => ({ fecha_visita: fecha, hora_visita: hora, hora_fin_visita: fin });
    expect(cuentaAtras(v('2026-12-12', '13:00:00'), ahora)).toBe('en 20 min');
    expect(cuentaAtras(v('2026-12-12', '17:00:00'), ahora)).toBe('en 4 h 20');
    expect(cuentaAtras(v('2026-12-12', '15:40:00'), ahora)).toBe('en 3 h');
    expect(cuentaAtras(v('2026-12-12', '12:00:00', '13:00:00'), ahora)).toBe('en curso');
    expect(cuentaAtras(v('2026-12-12', '11:00:00', '12:00:00'), ahora)).toBe('hoy, ya pasada');
    expect(cuentaAtras(v('2026-12-13', '12:00:00'), ahora)).toBe('mañana');
    expect(cuentaAtras(v('2026-12-16', '12:00:00'), ahora)).toBe('en 4 días');
    expect(cuentaAtras(v('2026-12-09', '12:00:00'), ahora)).toBe('hace 3 d');
  });
});
