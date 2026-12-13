import type { User } from '@supabase/supabase-js';
import { supabase } from './supabase';

// Registro de cambios de Configuración (tabla config_cambios, 2026-12-13). Cada guardado anota los ajustes
// que de verdad cambiaron con su valor antes → después. Igual que notificarCambioConfig, es un efecto
// secundario: si el insert falla (p. ej. la migración aún no está aplicada) no tumba el guardado principal.

export type ParCampo = {
  ajuste: string;
  antes: unknown;
  despues: unknown;
  // texto-largo: se resume en nº de caracteres; iban: solo primeros 4 y últimos 4.
  tipo?: 'texto-largo' | 'iban';
};

export type CambioConfig = { ajuste: string; antes: string; despues: string };

export type FilaCambioConfig = {
  id: string;
  creado_en: string;
  autor_id: string | null;
  autor_nombre: string;
  seccion: string;
  ajuste: string;
  valor_antes: string | null;
  valor_despues: string | null;
};

const VACIO = '(vacío)';

function normalizar(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v.trim();
  return JSON.stringify(v);
}

export function formatearValorCambio(v: unknown, tipo?: ParCampo['tipo']): string {
  if (v === null || v === undefined || (typeof v === 'string' && v.trim() === '')) return VACIO;
  if (typeof v === 'boolean') return v ? 'Activado' : 'Desactivado';
  if (Array.isArray(v)) return v.length === 1 ? '1 elemento' : `${v.length} elementos`;
  const texto = typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : String(v);
  if (tipo === 'iban') {
    const s = texto.replace(/\s/g, '');
    return s.length > 8 ? `${s.slice(0, 4)} … ${s.slice(-4)}` : s;
  }
  if (tipo === 'texto-largo') return texto.length === 1 ? '1 carácter' : `${texto.length} caracteres`;
  return texto.length > 60 ? `${texto.slice(0, 57)}…` : texto;
}

// Solo los pares cuyo valor cambió (vacío, null y undefined cuentan como iguales).
export function diffCampos(pares: ParCampo[]): CambioConfig[] {
  return pares
    .filter((p) => normalizar(p.antes) !== normalizar(p.despues))
    .map((p) => ({ ajuste: p.ajuste, antes: formatearValorCambio(p.antes, p.tipo), despues: formatearValorCambio(p.despues, p.tipo) }));
}

// Tabla aún no creada: Postgres 42P01 o PostgREST PGRST205 («Could not find the table»).
export function esTablaInexistente(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42P01' || error.code === 'PGRST205') return true;
  const mensaje = error.message ?? '';
  return /config_cambios/.test(mensaje) && /not find|does not exist/i.test(mensaje);
}

export function nombreAutor(user: User | null): string {
  return ((user?.user_metadata?.nombre as string) || user?.email || 'Alguien').trim();
}

export async function registrarCambiosConfig(user: User | null, seccion: string, pares: ParCampo[]) {
  if (!user) return;
  const cambios = diffCampos(pares);
  if (cambios.length === 0) return;
  const autor = nombreAutor(user);
  const { error } = await supabase.from('config_cambios').insert(
    cambios.map((c) => ({
      autor_id: user.id,
      autor_nombre: autor,
      seccion,
      ajuste: c.ajuste,
      valor_antes: c.antes,
      valor_despues: c.despues,
    })),
  );
  if (error) console.warn('No se pudo anotar el cambio en el registro de Configuración:', error.message);
}
