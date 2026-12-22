import { supabase } from '../../lib/supabase';
import type { ArchivoPrevio } from './types';

const TAMANO_MAX_FOTO = 10 * 1024 * 1024; // 10 MB, mismo límite que justificantes de gastos

/** Sube una foto o PDF previo del cliente al bucket privado `fotos-visita`. */
export async function subirFotoPrevia(file: File): Promise<ArchivoPrevio> {
  if (!file.type.startsWith('image/') && file.type !== 'application/pdf')
    throw new Error(`"${file.name}" no es una imagen ni un PDF`);
  if (file.size > TAMANO_MAX_FOTO) throw new Error(`"${file.name}" pesa demasiado (máximo 10 MB)`);
  const extension = file.name.split('.').pop() ?? 'jpg';
  const path = `visitas/${crypto.randomUUID()}.${extension}`;
  const { error } = await supabase.storage
    .from('fotos-visita')
    .upload(path, file, { contentType: file.type });
  if (error) throw error;
  return { path, etiqueta: null };
}
