import { useQuery } from '@tanstack/react-query';
import { Mail, CalendarClock, MapPin, PenLine, Receipt, Landmark } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { iniciarConexionGmail, iniciarConexionGoogleCalendar } from '../../lib/googleCalendar';
import { useToast } from '../../hooks/useToast';
import { supabase } from '../../lib/supabase';
import { esTablaInexistente, type FilaCambioConfig } from '../../lib/registroCambiosConfig';

// Lecturas que comparten el Centro de control, el hub de Integraciones y el Registro de cambios de
// Configuración. Cada queryKey lleva siempre el mismo select (regla de Tanstack Query del CLAUDE.md).

export type EstadoConexion = 'ok' | 'aviso' | 'caida' | 'off';
export type IdConexion = 'gmail' | 'gcal' | 'maps' | 'documenso' | 'superpdp' | 'banco';
export type Conexion = {
  id: IdConexion;
  nombre: string;
  corto: string;
  estado: EstadoConexion;
  detalle: string;
  comprobado: string | null;
};

export const ETIQUETA_ESTADO: Record<EstadoConexion, string> = {
  ok: 'Conectada',
  aviso: 'Aviso',
  caida: 'Caída',
  off: 'Sin activar',
};

export const ICONO_CONEXION: Record<IdConexion, LucideIcon> = {
  gmail: Mail,
  gcal: CalendarClock,
  maps: MapPin,
  documenso: PenLine,
  superpdp: Receipt,
  banco: Landmark,
};

export const CLASES_ESTADO: Record<EstadoConexion, { pill: string; icono: string; tarjeta: string }> = {
  ok: { pill: 'bg-brand-light text-brand', icono: 'bg-brand-light text-brand', tarjeta: 'border-gray-200' },
  aviso: { pill: 'bg-amber-50 text-amber-800', icono: 'bg-amber-50 text-amber-800', tarjeta: 'border-gray-200' },
  caida: { pill: 'bg-red-50 text-red-800', icono: 'bg-red-50 text-red-800', tarjeta: 'border-red-200' },
  off: { pill: 'bg-gray-100 text-gray-500', icono: 'bg-gray-100 text-gray-500', tarjeta: 'border-gray-200' },
};

// Reconectar solo tiene sentido en las conexiones OAuth de Google; el resto se arregla fuera del CRM.
export function useReconectar() {
  const toast = useToast();
  return (c: Conexion) => {
    const ir = c.id === 'gmail' ? iniciarConexionGmail : c.id === 'gcal' ? iniciarConexionGoogleCalendar : null;
    ir?.('/configuracion').catch((e: Error) => toast.error(e.message));
  };
}

export type GoogleConfig = {
  refresh_token: string | null;
  refresh_token_gmail: string | null;
  updated_at: string | null;
  integraciones_comprobadas_en: string | null;
  calendar_caido_desde: string | null;
  calendar_ultimo_error: string | null;
  gmail_token_caido_desde: string | null;
  gmail_token_ultimo_error: string | null;
  maps_caido_desde: string | null;
  maps_ultimo_error: string | null;
};

export function useGoogleConfig() {
  return useQuery({
    queryKey: ['google_config'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('google_config')
        .select(
          'refresh_token, refresh_token_gmail, updated_at, integraciones_comprobadas_en, calendar_caido_desde, calendar_ultimo_error, gmail_token_caido_desde, gmail_token_ultimo_error, maps_caido_desde, maps_ultimo_error',
        )
        .eq('id', 1)
        .maybeSingle();
      if (error) throw error;
      return data as GoogleConfig | null;
    },
  });
}

// queryKey propia (no ['banco_conexiones']): ese la usa ConexionBancoPanel con otro select.
export function useBancoConectado() {
  return useQuery({
    queryKey: ['banco_conexiones', 'hay-activa'],
    queryFn: async () => {
      const { count, error } = await supabase
        .from('banco_conexiones')
        .select('id', { count: 'exact', head: true })
        .eq('estado', 'activa');
      if (error) throw error;
      return (count ?? 0) > 0;
    },
  });
}

// Mismo select y misma forma que la campana (useNotificaciones): estado del servidor de firmas que anota
// automatizaciones-crm cada 30 min.
function useEstadoFirma() {
  return useQuery({
    queryKey: ['empresa_config', 'estado-firma'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('empresa_config')
        .select('firma_caida_desde, firma_ultimo_error')
        .eq('id', 1)
        .maybeSingle();
      if (error) throw error;
      return data as { firma_caida_desde: string | null; firma_ultimo_error: string | null } | null;
    },
    refetchInterval: 10 * 60 * 1000,
  });
}

const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString('es', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export function useEstadoIntegraciones() {
  const google = useGoogleConfig();
  const banco = useBancoConectado();
  const firma = useEstadoFirma();
  const g = google.data;
  const comprobado = g?.integraciones_comprobadas_en ? fechaHora(g.integraciones_comprobadas_en) : null;
  const caida = (desde: string, error: string | null) => `Falla desde el ${fechaHora(desde)}: ${error ?? 'sin detalle'}`;

  const gmail: Conexion = g?.gmail_token_caido_desde
    ? { id: 'gmail', nombre: 'Gmail', corto: 'Gmail', estado: 'caida', detalle: caida(g.gmail_token_caido_desde, g.gmail_token_ultimo_error), comprobado }
    : g?.refresh_token_gmail
      ? { id: 'gmail', nombre: 'Gmail', corto: 'Gmail', estado: 'ok', detalle: 'Lee las solicitudes web y envía los avisos al equipo.', comprobado }
      : g?.refresh_token
        ? { id: 'gmail', nombre: 'Gmail', corto: 'Gmail', estado: 'aviso', detalle: 'Usa todavía la conexión combinada antigua de Calendar. Conviene conectarlo por separado.', comprobado }
        : { id: 'gmail', nombre: 'Gmail', corto: 'Gmail', estado: 'off', detalle: 'Sin conectar: no entran solicitudes web.', comprobado };

  const gcal: Conexion = g?.calendar_caido_desde
    ? { id: 'gcal', nombre: 'Google Calendar', corto: 'Calendar', estado: 'caida', detalle: caida(g.calendar_caido_desde, g.calendar_ultimo_error), comprobado }
    : g?.refresh_token
      ? { id: 'gcal', nombre: 'Google Calendar', corto: 'Calendar', estado: 'ok', detalle: 'Crea el evento de cada visita, con recordatorio y el idioma de la visita en el título.', comprobado }
      : { id: 'gcal', nombre: 'Google Calendar', corto: 'Calendar', estado: 'off', detalle: 'Sin conectar: las visitas no crean evento.', comprobado };

  const hayClaveMaps = !!import.meta.env.VITE_GMAPS_API_KEY;
  const maps: Conexion = g?.maps_caido_desde
    ? { id: 'maps', nombre: 'Google Maps', corto: 'Maps', estado: 'caida', detalle: caida(g.maps_caido_desde, g.maps_ultimo_error), comprobado }
    : hayClaveMaps
      ? { id: 'maps', nombre: 'Google Maps', corto: 'Maps', estado: 'ok', detalle: 'Autocompletado de direcciones, rutas y kilometraje.', comprobado }
      : { id: 'maps', nombre: 'Google Maps', corto: 'Maps', estado: 'off', detalle: 'Sin clave de API: las direcciones se escriben a mano.', comprobado };

  const f = firma.data;
  const documenso: Conexion = f?.firma_caida_desde
    ? { id: 'documenso', nombre: 'Documenso', corto: 'Documenso', estado: 'caida', detalle: `firma.ordonezrenov.com no responde desde el ${fechaHora(f.firma_caida_desde)} (${f.firma_ultimo_error ?? 'sin respuesta'}). Reinicia el servidor de Documenso.`, comprobado }
    : { id: 'documenso', nombre: 'Documenso', corto: 'Documenso', estado: 'ok', detalle: 'Servidor de firmas en firma.ordonezrenov.com. Sus envíos de email están desactivados: generar un enlace no manda nada al cliente.', comprobado };

  const superpdp: Conexion = {
    id: 'superpdp',
    nombre: 'Super PDP',
    corto: 'Super PDP',
    estado: 'off',
    detalle: 'Facturación electrónica: recibe facturas en Super PDP desde el 05/11; la conexión con el CRM está pendiente.',
    comprobado: null,
  };

  const bancoCx: Conexion = banco.data
    ? { id: 'banco', nombre: 'Sincronización bancaria', corto: 'Banco', estado: 'ok', detalle: 'open-banking.io: los movimientos se descargan cada mañana.', comprobado: null }
    : { id: 'banco', nombre: 'Sincronización bancaria', corto: 'Banco', estado: 'off', detalle: 'open-banking.io preparado sin activar: se usa la importación manual OFX.', comprobado: null };

  const conexiones = [gmail, gcal, maps, documenso, superpdp, bancoCx];
  return {
    conexiones,
    enMarcha: conexiones.filter((c) => c.estado === 'ok' || c.estado === 'aviso').length,
    caidas: conexiones.filter((c) => c.estado === 'caida').length,
    avisos: conexiones.filter((c) => c.estado === 'aviso').length,
    cargando: google.isLoading || firma.isLoading || banco.isLoading,
    google,
    bancoConectado: banco.data,
  };
}

// Registro de cambios: si la tabla aún no existe (migración sin aplicar) devuelve vacío sin avisar de error.
export function useRegistroCambiosConfig() {
  return useQuery({
    queryKey: ['config_cambios'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('config_cambios')
        .select('*')
        .order('creado_en', { ascending: false })
        .limit(500);
      if (error) {
        if (esTablaInexistente(error)) return { filas: [] as FilaCambioConfig[], disponible: false };
        throw error;
      }
      return { filas: (data ?? []) as FilaCambioConfig[], disponible: true };
    },
  });
}

// Misma clave y misma consulta que SolicitudDetalle: gasto de IA del mes en curso (USD).
export function useUsoIaMes() {
  return useQuery({
    queryKey: ['uso-ia'],
    queryFn: async () => {
      const primerDiaMes = new Date();
      primerDiaMes.setDate(1);
      primerDiaMes.setHours(0, 0, 0, 0);
      const { data, error } = await supabase.from('llamadas_ia').select('costo_usd').gte('created_at', primerDiaMes.toISOString());
      if (error) throw error;
      return (data ?? []).reduce((s, r) => s + Number(r.costo_usd), 0);
    },
  });
}

export function useRecuentoPapelera() {
  return useQuery({
    queryKey: ['papelera', 'recuento'],
    queryFn: async () => {
      const tablas = ['visitas', 'presupuestos', 'facturas'] as const;
      const recuentos = await Promise.all(
        tablas.map(async (t) => {
          const { count, error } = await supabase.from(t).select('id', { count: 'exact', head: true }).not('eliminado_en', 'is', null);
          if (error) throw error;
          return count ?? 0;
        }),
      );
      return recuentos.reduce((a, b) => a + b, 0);
    },
  });
}

export function useDirectricesActivas() {
  return useQuery({
    queryKey: ['directrices', 'recuento-activas'],
    queryFn: async () => {
      const { count, error } = await supabase.from('directrices').select('id', { count: 'exact', head: true }).eq('activo', true);
      if (error) throw error;
      return count ?? 0;
    },
  });
}
