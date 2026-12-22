import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { hoyLocalIso } from '../../lib/fechas';
import { agruparClientes, normalizarTelefono } from '../clientes/types';
import { consultaFacturasConTelefono } from '../clientes/useDatosCliente';
import type { LineaCatalogo } from '../finanzas/lineas';
import type { Visita } from '../visitas/types';
import { useCopiaLocal } from './copiaLocal';
import type { Presupuesto } from '../finanzas/presupuestos/types';
import { aligerar } from './listaPresupuestos';
import { pendientePorTelefono } from './presupuestoMovil';

// Lecturas de la app móvil. Cada una con la misma queryKey y el mismo select que el resto del CRM
// (Clientes, ficha de cliente, LineasEditor) y con copia en el móvil para verlas sin cobertura.

export function useClientesMovil() {
  const consulta = useQuery({
    queryKey: ['visitas'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('visitas')
        .select('*')
        .is('eliminado_en', null)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Visita[];
    },
  });
  const { datos: visitas, copiaDe } = useCopiaLocal('rapido_visitas_todas', consulta.data);
  const clientes = useMemo(() => agruparClientes(visitas ?? []), [visitas]);
  return {
    clientes,
    cargado: visitas !== undefined,
    copiaDe,
    isError: consulta.isError,
    error: consulta.error,
  };
}

// Misma queryKey y mismo select que PresupuestosPage. La copia del móvil va sin firmas, condiciones ni
// traducción (ver aligerar): con todo, la lista no cabría en el almacenamiento del teléfono.
export function usePresupuestosMovil() {
  const consulta = useQuery({
    queryKey: ['presupuestos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos')
        .select('*')
        .is('eliminado_en', null);
      if (error) throw error;
      return data as Presupuesto[];
    },
  });
  const ligeros = useMemo(() => consulta.data?.map(aligerar), [consulta.data]);
  const { datos, copiaDe } = useCopiaLocal('rapido_presupuestos', ligeros);
  return {
    /** Con conexión, los completos (hacen falta para el PDF); sin ella, la copia. */
    presupuestos: consulta.data ?? datos ?? [],
    cargado: consulta.data !== undefined || datos !== undefined,
    actualizando: consulta.isFetching,
    copiaDe,
  };
}

/** Clave del cliente de una visita: la misma que usa agruparClientes(). */
export function claveClienteDeVisita(v: Pick<Visita, 'telefono' | 'email' | 'id'>): string {
  return (v.telefono ? normalizarTelefono(v.telefono) : '') || v.email || v.id;
}

export function usePendientesCobro() {
  const { data } = useQuery(consultaFacturasConTelefono);
  return useMemo(() => pendientePorTelefono(data ?? []), [data]);
}

export function useCatalogoLineas() {
  const consulta = useQuery({
    queryKey: ['lineas_catalogo'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('lineas_catalogo')
        .select('*')
        .order('designacion');
      if (error) throw error;
      return data as LineaCatalogo[];
    },
  });
  const { datos } = useCopiaLocal('rapido_lineas_catalogo', consulta.data);
  return datos ?? [];
}

// Visitas pendientes de hoy en adelante (pantalla Hoy, hoja de visitas y kilometraje).
function useVisitasPendientes() {
  const hoy = hoyLocalIso();
  return useQuery({
    queryKey: ['visitas', 'rapido-pendientes', hoy],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('visitas')
        .select('*')
        .is('eliminado_en', null)
        .eq('estado', 'Pendiente')
        .gte('fecha_visita', hoy)
        .order('fecha_visita')
        .order('hora_visita');
      if (error) throw error;
      return data as Visita[];
    },
  });
}

// Sin cobertura, la última lista descargada (guardada en el móvil) — también la usa el kilometraje
// para enlazar el gasto a la visita de hoy sin conexión.
export function useVisitasConCopia() {
  const consulta = useVisitasPendientes();
  const { datos, copiaDe } = useCopiaLocal('rapido_visitas_pendientes', consulta.data);
  return { ...consulta, visitas: datos, copiaDe };
}
