import { supabase } from '../../lib/supabase';
import { notaSistema } from '../../lib/notaSistema';
import { EMAIL_RE, ERROR_PREFIJO } from '../visitas/datosVisita';
import type { NuevaVisita, Visita } from '../visitas/types';
import { formatearTelefonoVisual, tieneCodigoPais } from './types';

// Alta de un cliente sin visita, compartida por ClienteForm (ordenador) y la app del móvil
// (2026-12-22). No hay tabla de clientes: es una fila de `visitas` sin fecha ni estado.

export type DatosCliente = {
  nombre: string;
  apellidos: string;
  telefono: string;
  email: string;
  idioma: string;
  direccion: string;
  direccion_extra: string;
  lat: number | null;
  lng: number | null;
  pais: string;
  zona: string;
  esEmpresa: boolean;
  empresaNombre: string;
  empresaCif: string;
  referidoPor: string;
};

export const CLIENTE_VACIO: DatosCliente = {
  nombre: '',
  apellidos: '',
  telefono: '',
  email: '',
  idioma: 'Español',
  direccion: '',
  direccion_extra: '',
  lat: null,
  lng: null,
  pais: 'España',
  zona: 'Irún',
  esEmpresa: false,
  empresaNombre: '',
  empresaCif: '',
  referidoPor: '',
};

export type ErroresCliente = Partial<Record<keyof DatosCliente, string>>;

export function validarCliente(d: DatosCliente): ErroresCliente {
  const e: ErroresCliente = {};
  if (!d.nombre) e.nombre = 'Obligatorio';
  if (!d.apellidos) e.apellidos = 'Obligatorio';
  // Mismas reglas que las visitas (auditoría 2026-10-01): prefijo obligatorio y email válido.
  if (!d.telefono) e.telefono = 'Obligatorio';
  else if (!tieneCodigoPais(d.telefono)) e.telefono = ERROR_PREFIJO;
  if (d.email && !EMAIL_RE.test(d.email.trim())) e.email = 'Formato de email no válido';
  if (!d.direccion) e.direccion = 'Obligatorio';
  if (d.esEmpresa && !d.empresaNombre) e.empresaNombre = 'Obligatorio';
  if (d.esEmpresa && !d.empresaCif) e.empresaCif = 'Obligatorio';
  return e;
}

export async function registrarCliente(
  d: DatosCliente,
  autor: string,
): Promise<{ visita: Visita; avisos: string[] }> {
  const nueva: NuevaVisita = {
    nombre: d.nombre,
    apellidos: d.apellidos,
    telefono: formatearTelefonoVisual(d.telefono),
    email: d.email.trim() || null,
    idioma: d.idioma,
    contacto: null,
    direccion: d.direccion,
    direccion_extra: d.direccion_extra || null,
    lat: d.lat,
    lng: d.lng,
    pais: d.pais,
    zona: d.zona,
    tipo: null,
    descripcion: null,
    fecha_visita: null,
    hora_visita: null,
    hora_fin_visita: null,
    empleado: null,
    estado: null,
    estado_pipeline: 'Contacto',
    pipeline_etapa_maxima: 'Contacto',
    notas: null,
    google_event_id: null,
    es_empresa: d.esEmpresa,
    empresa_nombre: d.esEmpresa ? d.empresaNombre : null,
    empresa_cif: d.esEmpresa ? d.empresaCif : null,
    referido_por: d.referidoPor || null,
  };
  const { data, error } = await supabase.from('visitas').insert(nueva).select().single();
  if (error) throw error;
  const visita = data as Visita;
  try {
    await notaSistema(visita.id, `Cliente registrado por ${autor}`);
    return { visita, avisos: [] };
  } catch (err) {
    return {
      visita,
      avisos: [
        `Cliente registrado, pero no se pudo anotar en el historial: ${(err as Error).message}`,
      ],
    };
  }
}
