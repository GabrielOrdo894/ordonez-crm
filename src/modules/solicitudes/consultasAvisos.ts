import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { PresupuestoAviso, SolicitudDescartada, VisitaRealizada } from './avisos';

// Consultas de la pestaña Avisos, compartidas con la bandeja «Hoy» (2026-12-10). Viven en un único
// sitio porque comparten queryKey: si una pantalla pidiera otro select bajo la misma clave, la
// última en resolver pisaría la caché de la otra (regla de Tanstack Query de CLAUDE.md).

export function useVisitasRealizadasAvisos() {
  return useQuery({
    queryKey: ['visitas', 'realizadas', 'avisos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('visitas')
        .select('id, nombre, apellidos, fecha_visita, email, telefono, idioma, contacto')
        .eq('estado', 'Realizada')
        .is('eliminado_en', null);
      if (error) throw error;
      return data as VisitaRealizada[];
    },
  });
}

// Solicitudes No concretadas/Rechazadas — 'Eliminada' excluida a propósito (bug real 2026-09-21,
// caso Mickaël Maystre: es un borrado, no una decisión de no presupuestar).
export function useSolicitudesDescartadasContacto() {
  return useQuery({
    queryKey: ['solicitudes', 'descartadas-contacto'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('solicitudes')
        .select('id, nombre, email, telefono, created_at, visita_id, estado')
        .in('estado', ['No concretada', 'Rechazada']);
      if (error) throw error;
      return data as SolicitudDescartada[];
    },
  });
}

export function usePresupuestosAvisos() {
  return useQuery({
    queryKey: ['presupuestos', 'avisos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos')
        .select('id, numero, cliente_nombre, estado, visita_id, created_at, fecha_validez')
        .is('eliminado_en', null);
      if (error) throw error;
      return data as PresupuestoAviso[];
    },
  });
}
