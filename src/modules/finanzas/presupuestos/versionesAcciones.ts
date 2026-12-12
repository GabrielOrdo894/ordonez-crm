import type { QueryClient } from '@tanstack/react-query';
import { supabase } from '../../../lib/supabase';
import { registrarEvento } from '../../../lib/eventos';
import { notaSistema } from '../../../lib/notaSistema';
import { congelarTerminosCondicionesPorId } from '../../../lib/terminos';
import { enviarPresupuestoAFirmar } from '../../../lib/documenso';
import { calcularTotales } from '../lineas';
import { traduccionDesactualizada } from './traduccion';
import { snapshotDe, type CambioVersion } from './versiones';
import type { Presupuesto, SnapshotVersion, VersionPresupuesto } from './types';

// Acciones de versiones de presupuesto (2026-12-12): llamadas a las RPC congelar_version_presupuesto,
// restaurar_version_presupuesto y marcar_version_aceptada, y los pasos que van detrás (enlace de firma,
// traducción, historial). Lanzan el error de Supabase para que quien llama lo enseñe con un toast.

/** Todo lo que cambia después de una acción sobre las versiones de un presupuesto. */
export function invalidarPresupuesto(queryClient: QueryClient, id: string) {
  queryClient.invalidateQueries({ queryKey: ['presupuesto', id] });
  queryClient.invalidateQueries({ queryKey: ['presupuestos'] });
  queryClient.invalidateQueries({ queryKey: ['presupuesto_versiones', id] });
  queryClient.invalidateQueries({ queryKey: ['presupuesto_registro', id] });
  queryClient.invalidateQueries({ queryKey: ['documento_eventos', 'presupuesto', id] });
  queryClient.invalidateQueries({ queryKey: ['facturas', 'cobro-por-presupuesto', id] });
}

type DatosVersion = { etiqueta: string; motivo?: string | null; autor: string; cambios?: CambioVersion[] };

/** Congela la fila viva como versión nueva y la deja como versión en curso. Devuelve el id de la versión. */
export async function congelarVersion(presupuestoId: string, d: DatosVersion): Promise<string> {
  const { data, error } = await supabase.rpc('congelar_version_presupuesto', {
    p_presupuesto: presupuestoId,
    p_etiqueta: d.etiqueta,
    p_motivo: d.motivo ?? null,
    p_autor: d.autor,
    p_cambios: d.cambios ?? [],
  });
  if (error) throw error;
  return data as string;
}

/** Guarda una propuesta (después de aceptar) sin tocar la fila viva. Devuelve el id de la versión. */
export async function guardarPropuesta(presupuestoId: string, snapshot: SnapshotVersion, d: DatosVersion): Promise<string> {
  const { data, error } = await supabase.rpc('congelar_version_presupuesto', {
    p_presupuesto: presupuestoId,
    p_etiqueta: d.etiqueta,
    p_motivo: d.motivo ?? null,
    p_autor: d.autor,
    p_cambios: d.cambios ?? [],
    p_contenido: snapshot,
  });
  if (error) throw error;
  return data as string;
}

function filaVersion(s: SnapshotVersion) {
  const { totalSinIva, totalConIva } = calcularTotales(s.lineas ?? []);
  return { ...s, total_ht: totalSinIva, total_ttc: totalConIva };
}

/** Sustituye el contenido de una versión (corrección de la Vx, o edición de una propuesta). El trigger
 * presupuesto_versiones_inmutable lo rechaza si es la versión aceptada. */
export async function actualizarVersion(versionId: string, snapshot: SnapshotVersion) {
  const { error } = await supabase.from('presupuesto_versiones').update(filaVersion(snapshot)).eq('id', versionId);
  if (error) throw error;
}

/** «Corrección de la Vx»: la versión en curso pasa a tener el contenido nuevo, con su entrada en el registro. */
export async function corregirVersion(
  presupuestoId: string,
  version: Pick<VersionPresupuesto, 'id' | 'etiqueta'>,
  snapshot: SnapshotVersion,
  d: { autor: string; motivo?: string | null; cambios: CambioVersion[] },
) {
  await actualizarVersion(version.id, snapshot);
  const { error } = await supabase.from('presupuesto_registro').insert({
    presupuesto_id: presupuestoId,
    tipo: 'version',
    titulo: `Corrección de la ${version.etiqueta}${d.motivo ? `: ${d.motivo}` : ''}`,
    autor: d.autor,
    datos: {
      version_id: version.id,
      etiqueta: version.etiqueta,
      total_ttc: calcularTotales(snapshot.lineas ?? []).totalConIva,
      cambios: d.cambios,
      correccion: true,
    },
  });
  if (error) throw error;
}

/** Mantiene la versión en curso igual que la fila viva cuando no hace falta preguntar (borrador, cambios que no
 * ve el cliente). Si el presupuesto todavía no tiene versión, crea la primera. No toca la versión aceptada. */
export async function sincronizarVersionEnCurso(p: Presupuesto, autor: string) {
  if (!p.version_id) {
    await congelarVersion(p.id, { etiqueta: 'V1', motivo: 'Versión inicial', autor });
    return;
  }
  if (p.version_id === p.version_aceptada_id) return;
  await actualizarVersion(p.version_id, snapshotDe(p));
}

/** Copia la traducción de la fila viva a su versión en curso (la traducción no forma parte del contrato). */
export async function sincronizarTraduccionVersion(presupuestoId: string) {
  const { data, error } = await supabase
    .from('presupuestos')
    .select('version_id, traduccion')
    .eq('id', presupuestoId)
    .single();
  if (error) throw error;
  if (!data?.version_id) return;
  const { error: errorVersion } = await supabase
    .from('presupuesto_versiones')
    .update({ traduccion: data.traduccion })
    .eq('id', data.version_id);
  if (errorVersion) throw errorVersion;
}

async function cargarPresupuesto(id: string): Promise<Presupuesto> {
  const { data, error } = await supabase.from('presupuestos').select('*').eq('id', id).single();
  if (error) throw error;
  return data as Presupuesto;
}

async function traducirSiHaceFalta(p: Presupuesto): Promise<string | null> {
  if (p.pais !== 'Francia' || !p.traduccion || !traduccionDesactualizada(p)) return null;
  const { data, error } = await supabase.functions.invoke('traducir-presupuesto', { body: { id: p.id } });
  if (error) return `la traducción interna no se pudo actualizar (${error.message})`;
  if (data?.error) return `la traducción interna no se pudo actualizar (${data.error})`;
  await sincronizarTraduccionVersion(p.id);
  return null;
}

/** «Trabajar sobre esta versión» (solo antes de aceptar): la versión pasa a ser la versión en curso, se genera un
 * enlace de firma nuevo y se actualiza la traducción si hace falta. Devuelve los avisos no bloqueantes. */
export async function trabajarSobreVersion(
  presupuestoId: string,
  version: Pick<VersionPresupuesto, 'id' | 'etiqueta'>,
  autor: string,
): Promise<string[]> {
  const avisos: string[] = [];
  const { error } = await supabase.rpc('restaurar_version_presupuesto', { p_version: version.id, p_autor: autor });
  if (error) throw error;
  const p = await cargarPresupuesto(presupuestoId);
  if (p.tipo !== 'orientativo' && p.cliente_email && !p.firmado) {
    try {
      await enviarPresupuestoAFirmar(p, { regenerar: true });
    } catch (err) {
      avisos.push(
        `no se pudo generar el enlace de firma nuevo (${err instanceof Error ? err.message : String(err)}): usa «Generar nuevo enlace» antes de enviarlo`,
      );
    }
  }
  const avisoTraduccion = await traducirSiHaceFalta(p);
  if (avisoTraduccion) avisos.push(avisoTraduccion);
  await registrarEvento('presupuesto', presupuestoId, `Se vuelve a la ${version.etiqueta} como versión en curso (por ${autor})`);
  if (p.visita_id) {
    await notaSistema(p.visita_id, `Presupuesto ${p.numero ?? ''}: se vuelve a la ${version.etiqueta} (por ${autor})`);
  }
  return avisos;
}

/** Aceptación manual de la versión en curso (lista, ficha, factura): fija version_aceptada_id. */
export async function marcarVersionEnCursoAceptada(presupuestoId: string) {
  const { error } = await supabase.rpc('marcar_version_aceptada', { p_presupuesto: presupuestoId });
  if (error) throw error;
}

/** «Marcar Vx como aceptada» de una propuesta: copia su contenido a la fila viva y la deja como aceptada. El estado
 * no cambia (ya era Aceptado), así que el acompte automático no vuelve a saltar. */
export async function aceptarPropuesta(
  presupuestoId: string,
  version: Pick<VersionPresupuesto, 'id' | 'etiqueta'>,
  autor: string,
): Promise<string[]> {
  const avisos: string[] = [];
  const { error } = await supabase.rpc('marcar_version_aceptada', { p_presupuesto: presupuestoId, p_version: version.id });
  if (error) throw error;
  await congelarTerminosCondicionesPorId(presupuestoId);
  const p = await cargarPresupuesto(presupuestoId);
  const avisoTraduccion = await traducirSiHaceFalta(p);
  if (avisoTraduccion) avisos.push(avisoTraduccion);
  await registrarEvento('presupuesto', presupuestoId, `${version.etiqueta} marcada como aceptada por ${autor}`);
  if (p.visita_id) {
    await notaSistema(p.visita_id, `Presupuesto ${p.numero ?? ''}: ${version.etiqueta} marcada como aceptada por ${autor}`);
  }
  return avisos;
}
