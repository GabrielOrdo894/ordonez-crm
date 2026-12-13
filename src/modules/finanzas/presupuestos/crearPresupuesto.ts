import { supabase } from '../../../lib/supabase';
import { notaSistema } from '../../../lib/notaSistema';
import { siguienteNumero } from '../../../lib/numeracion';
import { registrarEvento } from '../../../lib/eventos';
import { vincularSolicitudPorContacto } from '../../../lib/funnelTracking';
import type { NuevoPresupuesto, Presupuesto } from './types';

// Alta de un presupuesto nuevo con sus efectos de negocio (2026-12-13): número de la serie (contador
// atómico en Postgres, `siguiente_numero_atomico`), nota en la visita, eventos de la línea de tiempo y
// cruce con las solicitudes del embudo. Antes vivía dentro de PresupuestoForm.tsx; se sacó aquí para
// que el creador del móvil (/rapido) haga exactamente lo mismo sin duplicar la lógica. Lo que va
// detrás (versión V1, enlace de Documenso, traducción) lo decide cada pantalla.

type OpcionesAlta = {
  autor: string;
  avenantDe?: Pick<Presupuesto, 'id' | 'numero'> | null;
  desdeOrientativo?: Pick<Presupuesto, 'id'> | null;
  /** Id fijo (cola sin conexión del móvil): un reintento no crea un segundo presupuesto. */
  id?: string;
};

export async function insertarPresupuestoNuevo(
  nuevo: NuevoPresupuesto,
  opciones: OpcionesAlta,
): Promise<Presupuesto> {
  const { autor, avenantDe, desdeOrientativo, id } = opciones;
  // Un avenant no gasta número de la serie: es <número del original>-A<n>.
  let numero: string;
  if (avenantDe) {
    const { count, error: errorCuenta } = await supabase
      .from('presupuestos')
      .select('id', { count: 'exact', head: true })
      .eq('avenant_de_id', avenantDe.id);
    if (errorCuenta) throw errorCuenta;
    numero = `${avenantDe.numero ?? 'P'}-A${(count ?? 0) + 1}`;
  } else {
    numero = await siguienteNumero('seq_presupuesto');
  }
  const { data, error } = await supabase
    .from('presupuestos')
    .insert({ ...nuevo, numero, ...(id ? { id } : {}) })
    .select()
    .single();
  if (error) throw error;
  if (nuevo.visita_id) {
    await notaSistema(nuevo.visita_id, `Presupuesto ${numero} creado por ${autor}`);
  }
  await registrarEvento(
    'presupuesto',
    data.id,
    avenantDe ? `Avenant del presupuesto ${avenantDe.numero} creado` : 'Presupuesto creado',
  );
  if (avenantDe) {
    await registrarEvento('presupuesto', avenantDe.id, `Avenant ${numero} creado`);
  } else {
    // Un avenant no es un cliente nuevo: no se cruza con las solicitudes del embudo.
    await vincularSolicitudPorContacto(data.id, {
      telefono: nuevo.cliente_tel,
      email: nuevo.cliente_email,
      nombre: nuevo.cliente_nombre,
    });
  }
  if (desdeOrientativo) {
    await registrarEvento(
      'presupuesto',
      desdeOrientativo.id,
      `Presupuesto normal ${numero} creado a partir de este orientativo`,
    );
  }
  return data as Presupuesto;
}
