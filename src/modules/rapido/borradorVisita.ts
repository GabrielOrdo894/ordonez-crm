import type { Cliente, ClientePotencial } from '../clientes/types';
import { dividirNombreCompleto } from '../clientes/types';
import {
  validarVisita,
  VISITA_VACIA,
  type DatosVisita,
  type ErroresVisita,
} from '../visitas/datosVisita';
import type { ArchivoPrevio, Visita } from '../visitas/types';

// Borrador de «Nueva visita» en el móvil (2026-12-22): se guarda en el teléfono para no perder lo
// escrito si se cierra la app o no hay cobertura. Lógica pura, sin Supabase ni React.

export type PasoVisita = 1 | 2 | 3;

export type BorradorVisita = {
  /** Id de la visita, generado aquí: un reintento tras un corte no la duplica (ver registrarVisita). */
  id: string;
  origen: 'cliente' | 'potencial' | 'nuevo';
  datos: DatosVisita;
  fotos: ArchivoPrevio[];
};

export function visitaNueva(
  origen: BorradorVisita['origen'],
  datos: Partial<DatosVisita> = {},
): BorradorVisita {
  return { id: crypto.randomUUID(), origen, datos: { ...VISITA_VACIA, ...datos }, fotos: [] };
}

/** Mismos datos que copia VisitaForm al elegir un cliente existente. */
export function visitaDeCliente(c: Cliente): BorradorVisita {
  const u = c.visitas[0];
  const base = VISITA_VACIA;
  return visitaNueva('cliente', {
    nombre: c.nombre,
    apellidos: c.apellidos,
    telefono: c.telefono,
    email: c.email ?? '',
    idioma: u?.idioma ?? base.idioma,
    direccion: u?.direccion ?? '',
    direccion_extra: u?.direccion_extra ?? '',
    lat: u?.lat ?? null,
    lng: u?.lng ?? null,
    pais: u?.pais ?? base.pais,
    zona: u?.zona ?? base.zona,
  });
}

function nombreReal(p: ClientePotencial): boolean {
  return !!p.nombre && p.nombre !== p.email && p.nombre !== 'Sin nombre';
}

export function potencialCompleto(p: ClientePotencial): boolean {
  return nombreReal(p) && !!p.telefono && !!p.email;
}

export function visitaDePotencial(p: ClientePotencial): BorradorVisita {
  return visitaNueva('potencial', {
    ...(nombreReal(p) ? dividirNombreCompleto(p.nombre) : {}),
    telefono: p.telefono,
    email: p.email ?? '',
    idioma: p.idioma === 'Français' ? 'Français' : VISITA_VACIA.idioma,
    contacto: p.origen === 'solicitud' ? 'Formulario' : VISITA_VACIA.contacto,
  });
}

const CAMPOS_PASO: Record<PasoVisita, (keyof DatosVisita)[]> = {
  1: ['nombre', 'apellidos', 'telefono', 'email'],
  2: ['direccion', 'tipo'],
  3: ['fecha_visita', 'hora_visita', 'empleado'],
};

/** Errores solo de los campos de ese paso: no se pide la fecha cuando aún se escribe el nombre. */
export function erroresDePaso(b: BorradorVisita, paso: PasoVisita): ErroresVisita {
  const todos = validarVisita(b.datos, { rechazarPasadas: true });
  if (!b.datos.hora_visita) todos.hora_visita = 'Obligatorio';
  const res: ErroresVisita = {};
  for (const campo of CAMPOS_PASO[paso]) if (todos[campo]) res[campo] = todos[campo];
  return res;
}

/** Primer paso con algo por corregir; null si está todo. */
export function primerPasoConErrores(b: BorradorVisita): PasoVisita | null {
  return ([1, 2, 3] as const).find((p) => Object.keys(erroresDePaso(b, p)).length > 0) ?? null;
}

/** Visitas pendientes de ese día que coinciden en horario con la que se está creando. */
export function visitasSolapadas(d: DatosVisita, visitas: Visita[], idPropio: string): Visita[] {
  if (!d.fecha_visita || !d.hora_visita) return [];
  const fin = (v: { hora_visita: string | null; hora_fin_visita: string | null }) => {
    if (v.hora_fin_visita) return v.hora_fin_visita.slice(0, 5);
    const [h, m] = (v.hora_visita ?? '00:00').split(':');
    return `${String(Number(h) + 1).padStart(2, '0')}:${m}`; // sin hora de fin, 1 h
  };
  return visitas.filter(
    (v) =>
      v.id !== idPropio &&
      v.estado === 'Pendiente' &&
      v.fecha_visita === d.fecha_visita &&
      !!v.hora_visita &&
      v.hora_visita.slice(0, 5) < fin(d) &&
      d.hora_visita < fin(v),
  );
}
