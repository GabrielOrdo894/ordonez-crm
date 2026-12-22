import { supabase } from '../../lib/supabase';
import { normalizarTelefono } from './types';

export type ClienteRepetido = { id: string; nombre: string; totalObras: number };

/**
 * ¿Ya existe un cliente con este teléfono o email? Por los últimos 9 dígitos (columna generada
 * telefono_digitos, mismo criterio que normalizarTelefono), que cruza "0612345678", "+33612345678" y
 * "+33 6 12 34 56 78" (auditoría 2026-10-01). El id es la misma clave que agruparClientes(), para
 * poder enlazar a su ficha. Lanza si falla la consulta.
 */
export async function buscarClienteRepetido(
  telefono: string,
  email: string,
): Promise<ClienteRepetido | null> {
  const buscar = async (columna: 'telefono_digitos' | 'email', valor: string) => {
    if (!valor) return [];
    const { data, error } = await supabase
      .from('visitas')
      .select('nombre, apellidos, telefono, email')
      .eq(columna, valor)
      .is('eliminado_en', null)
      .order('created_at', { ascending: true });
    if (error) throw error;
    return data ?? [];
  };
  let previas = await buscar('telefono_digitos', normalizarTelefono(telefono.trim()));
  if (previas.length === 0) previas = await buscar('email', email.trim());
  const primera = previas[0];
  if (!primera) return null;
  const id = (primera.telefono ? normalizarTelefono(primera.telefono) : '') || primera.email || '';
  if (!id) return null;
  return { id, nombre: `${primera.nombre} ${primera.apellidos}`, totalObras: previas.length };
}
