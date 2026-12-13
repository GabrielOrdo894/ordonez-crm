// Lógica pura de la pantalla de Visitas y del calendario semanal «Equipo» (diseño elegido por
// Gabriel el 12/12, propuesta 9 del artefacto «CRM · Visitas · 8 propuestas»). Sin React ni Supabase
// para poder probarla con Vitest.
import { isoLocal, sumarDiasIso, diasEntreIso } from '../../lib/fechas';
import { minutosDesdeMedianoche, minutosEntre } from '../../lib/horas';
import type { EstadoVisita, Visita } from './types';

export const ESTADOS_VISIBLES: EstadoVisita[] = ['Pendiente', 'Realizada', 'Cancelada'];
export const DURACION_DEFECTO_MIN = 60;
/** Hora (minutos desde medianoche) a partir de la cual una visita cuenta como «tarde». */
export const CORTE_TARDE_MIN = 15 * 60;

/** Solo hay tres estados visibles. Lo que no sea Realizada o Cancelada (hoy solo null, y únicamente
 * en visitas de la papelera) se muestra como Pendiente. No cambia nada en la base de datos. */
export function estadoVisible(estado: string | null | undefined): EstadoVisita {
  return estado === 'Realizada' || estado === 'Cancelada' ? estado : 'Pendiente';
}

export type CodigoIdioma = 'FR' | 'ES';

/** «Français» / «Español» (valores guardados en visitas.idioma) → FR / ES. Sin idioma: null. */
export function idiomaVisita(idioma: string | null | undefined): CodigoIdioma | null {
  const t = (idioma ?? '').trim().toLowerCase();
  if (!t) return null;
  if (t.startsWith('fr')) return 'FR';
  if (t.startsWith('es')) return 'ES';
  return null;
}

export type Confirmacion = { tipo: 'enviada' } | { tipo: 'programada'; cuando: string } | { tipo: 'sin' };

/** Confirmación al cliente: un dato de la visita, no un estado. */
export function confirmacionCliente(
  v: Pick<Visita, 'estado' | 'aviso_cliente_programado_en' | 'aviso_enviado_en' | 'aviso_cliente_email'>,
): Confirmacion {
  if (estadoVisible(v.estado) === 'Pendiente' && v.aviso_cliente_programado_en)
    return { tipo: 'programada', cuando: v.aviso_cliente_programado_en };
  if (v.aviso_enviado_en && v.aviso_cliente_email) return { tipo: 'enviada' };
  return { tipo: 'sin' };
}

/** Duración en minutos (60 si la visita no tiene hora de fin, como en visitas antiguas). */
export function duracionMin(v: Pick<Visita, 'hora_visita' | 'hora_fin_visita'>): number {
  if (!v.hora_visita || !v.hora_fin_visita) return DURACION_DEFECTO_MIN;
  const d = minutosEntre(v.hora_visita, v.hora_fin_visita);
  return d > 0 ? d : DURACION_DEFECTO_MIN;
}

/** Lunes de la semana de una fecha "YYYY-MM-DD". */
export function lunesDe(fechaIso: string): string {
  const dow = new Date(`${fechaIso}T00:00:00Z`).getUTCDay(); // 0 = domingo
  return sumarDiasIso(fechaIso, -((dow + 6) % 7));
}

export type Franja = 'manana' | 'tarde';

/** Mañana hasta las 14:59, tarde desde las 15:00. Sin hora cuenta como mañana. */
export function franjaDeHora(hora: string | null | undefined): Franja {
  if (!hora) return 'manana';
  return minutosDesdeMedianoche(hora) < CORTE_TARDE_MIN ? 'manana' : 'tarde';
}

type VisitaSemana = Pick<Visita, 'fecha_visita' | 'hora_visita'>;

export type DiaSemana<T> = { fecha: string; manana: T[]; tarde: T[] };

/** Reparte las visitas de la semana (lunes a sábado) en mañana y tarde, ordenadas por hora.
 * Las del domingo van aparte (el calendario no tiene columna de domingo, pero se avisa). */
export function agruparSemana<T extends VisitaSemana>(visitas: T[], lunes: string): { dias: DiaSemana<T>[]; domingo: T[] } {
  const dias: DiaSemana<T>[] = Array.from({ length: 6 }, (_, i) => ({ fecha: sumarDiasIso(lunes, i), manana: [], tarde: [] }));
  const domingoIso = sumarDiasIso(lunes, 6);
  const domingo: T[] = [];
  const porHora = [...visitas].sort((a, b) => (a.hora_visita ?? '').localeCompare(b.hora_visita ?? ''));
  for (const v of porHora) {
    if (!v.fecha_visita) continue;
    if (v.fecha_visita === domingoIso) {
      domingo.push(v);
      continue;
    }
    const dia = dias.find((d) => d.fecha === v.fecha_visita);
    if (dia) dia[franjaDeHora(v.hora_visita)].push(v);
  }
  return { dias, domingo };
}

/** Visitas de la semana (lunes a domingo) sin contar las canceladas, con el reparto por idioma. */
export function resumenSemana(
  visitas: Pick<Visita, 'fecha_visita' | 'estado' | 'idioma'>[],
  lunes: string,
): { total: number; fr: number; es: number } {
  const domingo = sumarDiasIso(lunes, 6);
  const activas = visitas.filter(
    (v) => v.fecha_visita && v.fecha_visita >= lunes && v.fecha_visita <= domingo && estadoVisible(v.estado) !== 'Cancelada',
  );
  return {
    total: activas.length,
    fr: activas.filter((v) => idiomaVisita(v.idioma) === 'FR').length,
    es: activas.filter((v) => idiomaVisita(v.idioma) === 'ES').length,
  };
}

/** «en 2 h 15», «mañana», «hace 3 d»… relativo a `ahora` (hora local). */
export function cuentaAtras(v: Pick<Visita, 'fecha_visita' | 'hora_visita' | 'hora_fin_visita'>, ahora: Date): string {
  if (!v.fecha_visita) return '';
  const dd = diasEntreIso(isoLocal(ahora), v.fecha_visita);
  if (dd < 0) return `hace ${-dd} d`;
  if (dd === 1) return 'mañana';
  if (dd > 1) return `en ${dd} días`;
  if (!v.hora_visita) return 'hoy';
  const ahoraMin = ahora.getHours() * 60 + ahora.getMinutes();
  const inicio = minutosDesdeMedianoche(v.hora_visita);
  const m = inicio - ahoraMin;
  if (m <= 0) return inicio + duracionMin(v) > ahoraMin ? 'en curso' : 'hoy, ya pasada';
  if (m < 60) return `en ${m} min`;
  return `en ${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;
}

/** «7 – 12 dic 2026» o «28 dic – 2 ene 2027» (lunes a sábado). */
export function rangoSemana(lunes: string): string {
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const a = new Date(`${lunes}T00:00:00Z`);
  const b = new Date(`${sumarDiasIso(lunes, 5)}T00:00:00Z`);
  const mesA = a.getUTCMonth() !== b.getUTCMonth() ? ` ${MESES[a.getUTCMonth()]}` : '';
  const anioA = a.getUTCFullYear() !== b.getUTCFullYear() ? ` ${a.getUTCFullYear()}` : '';
  return `${a.getUTCDate()}${mesA}${anioA} – ${b.getUTCDate()} ${MESES[b.getUTCMonth()]} ${b.getUTCFullYear()}`;
}
