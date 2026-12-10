import { normalizarTelefono } from '../clientes/types';

// Detección de duplicados al ver una solicitud (2026-12-10): otra solicitud, visita o presupuesto
// con el mismo teléfono (últimos 9 dígitos, normalizarTelefono) o el mismo email. Sin cruce por
// nombre a propósito: el nombre solo no identifica a una persona de forma segura.

export type ContactoCandidato = {
  id: string;
  telefono: string | null;
  email: string | null;
};

export type MotivoCoincidencia = 'telefono' | 'email' | 'telefono_email';

export function motivoCoincidencia(
  contacto: { telefono: string | null; email: string | null },
  candidato: { telefono: string | null; email: string | null },
): MotivoCoincidencia | null {
  const tel = contacto.telefono ? normalizarTelefono(contacto.telefono) : '';
  const telCand = candidato.telefono ? normalizarTelefono(candidato.telefono) : '';
  // Menos de 9 dígitos no basta para identificar un número (p. ej. «-» o un fijo cortado).
  const mismoTel = tel.length === 9 && tel === telCand;
  const email = contacto.email?.trim().toLowerCase() ?? '';
  const mismoEmail = email.length > 0 && email === (candidato.email?.trim().toLowerCase() ?? '');
  if (mismoTel && mismoEmail) return 'telefono_email';
  if (mismoTel) return 'telefono';
  if (mismoEmail) return 'email';
  return null;
}

export function buscarCoincidencias<T extends ContactoCandidato>(
  contacto: { id?: string; telefono: string | null; email: string | null },
  candidatos: T[],
): (T & { motivo: MotivoCoincidencia })[] {
  return candidatos
    .filter((c) => c.id !== contacto.id)
    .map((c) => ({ ...c, motivo: motivoCoincidencia(contacto, c) }))
    .filter((c): c is T & { motivo: MotivoCoincidencia } => c.motivo !== null);
}

export const ETIQUETA_MOTIVO: Record<MotivoCoincidencia, string> = {
  telefono: 'mismo teléfono',
  email: 'mismo email',
  telefono_email: 'mismo teléfono y email',
};

// Nota que queda en la solicitud marcada como Eliminada al unirla con otra.
export function notaUnion(notasPrevias: string | null, fechaIso: string, destino: string): string {
  const linea = `${fechaIso}: unida a la solicitud de ${destino} (duplicada).`;
  return [notasPrevias?.trim(), linea].filter(Boolean).join('\n');
}
