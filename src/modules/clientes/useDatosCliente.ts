import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import type { Factura } from '../finanzas/facturas/types';
import type { Proyecto } from '../planning/PlanningObraPage';
import { agruparObrasCliente } from './obrasCliente';
import { normalizarTelefono } from './types';
import type { Cliente, GaleriaFicha, NotaCliente, PagoFicha, PresupuestoFicha } from './types';

/** Facturas con teléfono (sin borrar): la ficha las filtra por cliente y el móvil calcula con ellas lo
 * pendiente de cobro de cada cliente. Misma clave y mismo select en los dos sitios. */
export const consultaFacturasConTelefono = {
  queryKey: ['facturas', 'cliente_tel'],
  queryFn: async () => {
    const { data, error } = await supabase
      .from('facturas')
      .select('*')
      .is('eliminado_en', null)
      .not('cliente_tel', 'is', null);
    if (error) throw error;
    return data as Factura[];
  },
};

// Todo lo que cuelga de un cliente (notas, presupuestos, facturas, pagos, planning, galería y sus obras),
// con las mismas queryKey y select en la ficha de escritorio (ClienteDetalleContenido.tsx) y en la del
// móvil (/rapido): un único sitio para que la regla de «queryKey compartida = mismo select» no se rompa.
export function useDatosCliente(cliente: Cliente) {
  const visitaIds = useMemo(() => cliente.visitas.map((v) => v.id), [cliente]);
  const telefonoCliente = normalizarTelefono(cliente.telefono);

  const { data: notas, isLoading: cargandoNotas } = useQuery({
    queryKey: ['notas_cliente', visitaIds],
    enabled: visitaIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notas_cliente')
        .select('*')
        .in('visita_id', visitaIds)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as NotaCliente[];
    },
  });

  // Clave propia: este select (con los vínculos de obra) no coincide con el de ninguna otra pantalla.
  const { data: presupuestos, isLoading: cargandoPresupuestos } = useQuery({
    queryKey: ['presupuestos', 'ficha_cliente'],
    enabled: !!telefonoCliente,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos')
        .select(
          'id, numero, titulo, visita_id, presupuesto_origen_id, avenant_de_id, cliente_dir, fecha_emision, estado, tipo, cliente_tel, lineas',
        )
        .is('eliminado_en', null)
        .not('cliente_tel', 'is', null);
      if (error) throw error;
      return data as PresupuestoFicha[];
    },
  });

  const { data: facturas, isLoading: cargandoFacturas } = useQuery({
    ...consultaFacturasConTelefono,
    enabled: !!telefonoCliente,
  });

  const { data: proyectos, isLoading: cargandoProyectos } = useQuery({
    queryKey: ['proyectos', 'cliente', visitaIds],
    enabled: visitaIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('proyectos')
        .select('*')
        .in('visita_id', visitaIds);
      if (error) throw error;
      return data as Proyecto[];
    },
  });

  const presupuestosCliente = useMemo(
    () =>
      (presupuestos ?? []).filter(
        (p) => p.cliente_tel && normalizarTelefono(p.cliente_tel) === telefonoCliente,
      ),
    [presupuestos, telefonoCliente],
  );

  const facturasCliente = useMemo(
    () =>
      (facturas ?? []).filter(
        (f) => f.cliente_tel && normalizarTelefono(f.cliente_tel) === telefonoCliente,
      ),
    [facturas, telefonoCliente],
  );

  const facturaIds = useMemo(() => facturasCliente.map((f) => f.id), [facturasCliente]);
  const presupuestoIds = useMemo(() => presupuestosCliente.map((p) => p.id), [presupuestosCliente]);

  const { data: pagos } = useQuery({
    queryKey: ['pagos_factura', 'cliente', facturaIds],
    enabled: facturaIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos_factura')
        .select('id, factura_id, fecha, monto')
        .in('factura_id', facturaIds)
        .is('anulado_en', null);
      if (error) throw error;
      return (data ?? [])
        .map((p) => ({ ...p, monto: Number(p.monto) }) as PagoFicha)
        .sort((a, b) => b.fecha.localeCompare(a.fecha));
    },
  });

  const { data: galerias } = useQuery({
    queryKey: ['galeria', 'cliente', visitaIds, presupuestoIds, facturaIds],
    enabled: !cargandoPresupuestos && !cargandoFacturas && visitaIds.length > 0,
    queryFn: async () => {
      const filtros = [`visita_id.in.(${visitaIds.join(',')})`];
      if (presupuestoIds.length) filtros.push(`presupuesto_id.in.(${presupuestoIds.join(',')})`);
      if (facturaIds.length) filtros.push(`factura_id.in.(${facturaIds.join(',')})`);
      const { data, error } = await supabase
        .from('galeria')
        .select('id, visita_id, proyecto_id, presupuesto_id, factura_id, titulo, fotos')
        .or(filtros.join(','));
      if (error) throw error;
      return data as GaleriaFicha[];
    },
  });

  const obras = useMemo(
    () =>
      agruparObrasCliente({
        visitas: cliente.visitas,
        presupuestos: presupuestosCliente,
        facturas: facturasCliente,
        proyectos: proyectos ?? [],
        galerias: galerias ?? [],
      }),
    [cliente.visitas, presupuestosCliente, facturasCliente, proyectos, galerias],
  );

  return {
    visitaIds,
    notas,
    presupuestosCliente,
    facturasCliente,
    proyectos,
    galerias,
    pagos,
    obras,
    cargando: {
      notas: cargandoNotas,
      presupuestos: cargandoPresupuestos,
      facturas: cargandoFacturas,
      proyectos: cargandoProyectos,
    },
  };
}
