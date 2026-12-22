import { hoyLocalIso } from '../../lib/fechas';
import { minutosEntre, sumarMinutos } from '../../lib/horas';
import { formatearTelefonoVisual, tieneCodigoPais } from '../clientes/types';
import type { CatalogosVisitas } from './catalogos';
import type { ArchivoPrevio, EstadoVisita, NuevaVisita } from './types';

// Datos y reglas del alta de una visita, compartidos por el formulario del ordenador (VisitaForm) y el
// del móvil (/rapido, 2026-12-22): los dos validan y guardan exactamente lo mismo.

export type DatosVisita = {
  nombre: string;
  apellidos: string;
  telefono: string;
  email: string;
  idioma: string;
  contacto: string;
  referido_por: string;
  direccion: string;
  direccion_extra: string;
  lat: number | null;
  lng: number | null;
  pais: string;
  zona: string;
  tipo: string;
  descripcion: string;
  fecha_visita: string;
  hora_visita: string;
  hora_fin_visita: string;
  empleado: string;
  estado: EstadoVisita;
  notas: string;
};

export const VISITA_VACIA: DatosVisita = {
  nombre: '',
  apellidos: '',
  telefono: '',
  email: '',
  idioma: 'Español',
  contacto: 'Llamada',
  referido_por: '',
  direccion: '',
  direccion_extra: '',
  lat: null,
  lng: null,
  pais: 'España',
  zona: 'Irún',
  // Tipo y empleado arrancan vacíos y son obligatorios (Gabriel, 2026-10-30): el valor por defecto
  // «Baño» se colaba por olvido e inflaba esa categoría, y el empleado se asignaba sin pensarlo.
  tipo: '',
  descripcion: '',
  fecha_visita: '',
  hora_visita: '12:00',
  hora_fin_visita: '13:00',
  empleado: '',
  estado: 'Pendiente',
  notas: '',
};

export const CONTACTOS_VISITA = [
  'Llamada',
  'WhatsApp',
  'SMS',
  'Formulario',
  'Email',
  'Recomendación',
  'Otro',
];

export function estadoFiscal(pais: string) {
  if (pais === 'España') return 'Régimen fiscal: IVA 21%';
  if (pais === 'Francia') return 'Régimen fiscal: TVA 10%';
  return '';
}

export function zonaDefault(pais: string) {
  return pais === 'España' ? 'Irún' : pais === 'Francia' ? 'Hendaye' : '';
}

function normalizarTexto(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

// Auto-detecta la zona a partir de la ciudad que devuelve MapsAutocomplete — antes solo se
// reseteaba a la zona por defecto del país (Irún/Hendaye) al cambiar de país, así que elegir una
// dirección de otra zona conocida (Ciboure, Bera...) dejaba la zona equivocada hasta que el
// usuario se acordaba de corregirla a mano (mejora real, 2026-09-01). Compara con includes() en
// ambos sentidos para que "San Sebastián" case con "Donostia/San Sebastián" o "Bera" con "Bera de
// Bidasoa" sin necesitar coincidencia exacta.
export function zonaDesdeCiudad(
  ciudad: string | null,
  pais: string,
  catalogos: CatalogosVisitas,
): string | null {
  if (!ciudad) return null;
  const zonas = pais === 'España' ? catalogos.zonasEs : pais === 'Francia' ? catalogos.zonasFr : [];
  const ciudadNorm = normalizarTexto(ciudad);
  if (!ciudadNorm) return null;
  return (
    zonas.find((z) => {
      const zNorm = normalizarTexto(z);
      return !!zNorm && (ciudadNorm.includes(zNorm) || zNorm.includes(ciudadNorm));
    }) ?? null
  );
}

/** Lugar elegido en el buscador de direcciones: coordenadas, país y zona de esa ciudad. */
export function conLugar<
  T extends Pick<DatosVisita, 'direccion' | 'lat' | 'lng' | 'pais' | 'zona'>,
>(
  d: T,
  lugar: {
    direccion: string;
    lat: number | null;
    lng: number | null;
    pais: string;
    ciudad: string | null;
  },
  catalogos: CatalogosVisitas,
): T {
  const pais = lugar.pais || d.pais;
  const cambioPais = !!lugar.pais && lugar.pais !== d.pais;
  return {
    ...d,
    direccion: lugar.direccion,
    lat: lugar.lat,
    lng: lugar.lng,
    pais,
    zona:
      zonaDesdeCiudad(lugar.ciudad, pais, catalogos) ?? (cambioPais ? zonaDefault(pais) : d.zona),
  };
}

// Cambiar la hora de inicio mantiene la duración ya elegida (desplaza hora_fin_visita en vez de
// dejarla fija) — si no, cambiar la hora de inicio podría dejar una duración negativa o absurda.
// Hora vacía = se acaba de elegir "Otro horario…" y aún no hay nada que desplazar (bug real
// corregido 2026-08-31: sumarMinutos('', ...) generaba "NaN:NaN").
export function conHoraInicio(d: DatosVisita, hora: string): DatosVisita {
  if (!hora) return { ...d, hora_visita: hora };
  // Sin hora anterior (se venía de «Otro horario…») no hay duración que conservar: 1 h, la habitual.
  const duracion = d.hora_visita ? minutosEntre(d.hora_visita, d.hora_fin_visita) : 60;
  return { ...d, hora_visita: hora, hora_fin_visita: sumarMinutos(hora, duracion) };
}

// Un email o teléfono mal escrito rompe en silencio la deduplicación por contacto en el resto
// del CRM (cliente repetido, funnel de Solicitudes, RGPD...) — antes solo se comprobaba
// que no estuvieran vacíos, sin validar el formato (bug real, corregido 2026-09-10).
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const ERROR_PREFIJO =
  'Añade el prefijo del país: +34 (España), +33 (Francia) u «Otro» con su prefijo (+41…)';

export type ErroresVisita = Partial<Record<keyof DatosVisita, string>>;

// Teléfono y email dejaron de ser los dos obligatorios a la vez (petición de Gabriel
// 2026-09-15): algunos clientes solo escriben por SMS sin dar su email, o dan el email sin
// teléfono. Basta con uno de los dos; si falta alguno, el formulario pide confirmación explícita.
export function validarVisita(
  d: DatosVisita,
  { rechazarPasadas = false }: { rechazarPasadas?: boolean } = {},
): ErroresVisita {
  const e: ErroresVisita = {};
  if (!d.nombre) e.nombre = 'Obligatorio';
  if (!d.apellidos) e.apellidos = 'Obligatorio';
  if (!d.telefono && !d.email) {
    e.telefono = 'Falta teléfono o email (al menos uno de los dos)';
    e.email = 'Falta teléfono o email (al menos uno de los dos)';
  }
  if (d.telefono && d.telefono.replace(/\D/g, '').length < 9)
    e.telefono = 'Parece incompleto (menos de 9 dígitos)';
  // Un número sin prefijo es ambiguo (móvil francés sin su 0 = móvil español) y el país del
  // teléfono no es el de la obra — se le pide a quien registra la visita, que sí lo sabe
  // (Gabriel, 2026-09-25). Al guardar se almacena ya en formato internacional.
  else if (d.telefono && !tieneCodigoPais(d.telefono)) e.telefono = ERROR_PREFIJO;
  if (d.email && !EMAIL_RE.test(d.email.trim())) e.email = 'Formato de email no válido';
  if (!d.direccion) e.direccion = 'Obligatorio';
  if (!d.tipo) e.tipo = 'Obligatorio';
  if (!d.fecha_visita) e.fecha_visita = 'Obligatorio';
  else if (rechazarPasadas && d.fecha_visita < hoyLocalIso())
    e.fecha_visita = 'Esa fecha ya ha pasado';
  if (!d.empleado) e.empleado = 'Obligatorio';
  return e;
}

/** Aviso antes de guardar cuando falta uno de los dos contactos; null si están los dos. */
export function avisoContactoIncompleto(
  d: Pick<DatosVisita, 'telefono' | 'email'>,
): { titulo: string; mensaje: string } | null {
  if (d.telefono && d.email) return null;
  const falta = !d.telefono ? 'teléfono' : 'email';
  const consecuencia = !d.telefono
    ? 'el pipeline de este cliente no avanzará solo (habrá que moverlo a mano en Pipeline)'
    : 'más adelante no se podrá enviar el presupuesto a firmar por Documenso (solo firma en papel)';
  return {
    titulo: `Falta el ${falta} del cliente`,
    mensaje: `Vas a guardar la visita sin ${falta}. Esto significa que ${consecuencia}. ¿Guardar igualmente?`,
  };
}

/** Fila nueva de `visitas`. */
export function construirVisita(
  d: DatosVisita,
  fotos: ArchivoPrevio[],
  proyectoId: string | null = null,
): NuevaVisita {
  return {
    ...d,
    telefono: formatearTelefonoVisual(d.telefono),
    email: d.email || null,
    referido_por: d.referido_por || null,
    direccion_extra: d.direccion_extra || null,
    descripcion: d.descripcion || null,
    notas: d.notas || null,
    fotos_previas: fotos,
    google_event_id: null,
    estado_pipeline: 'Contacto',
    pipeline_etapa_maxima: 'Contacto',
    estado: d.estado === 'Realizada' ? 'Realizada' : 'Pendiente',
    proyecto_id: proyectoId,
  };
}
