// Cancelación de enlaces de firma de Documenso (2026-12-10, aprobado por Gabriel). Antes solo se
// cancelaba el enlace anterior al regenerarlo (documenso-crear-envelope); un presupuesto rechazado,
// caducado o mandado a la papelera dejaba su enlace vivo y el cliente podía seguir firmándolo (caso
// real P-2026-0066). Lo usan documenso-crear-envelope (acción «cancelar» desde el CRM y al regenerar)
// y automatizaciones-crm (presupuestos caducados).
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2';

// Autoalojado desde 2026-09-14 — ver docs/tecnico/documenso.md.
export const DOCUMENSO_API = 'https://firma.ordonezrenov.com/api/v2';

export async function llamarDocumenso(path: string, apiKey: string, init: RequestInit) {
  const res = await fetch(`${DOCUMENSO_API}${path}`, {
    ...init,
    headers: { Authorization: apiKey, ...(init.headers ?? {}) },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(data?.message ?? data?.error ?? `Documenso devolvió ${res.status} en ${path}`);
  }
  return data;
}

export async function cancelarEnvelope(envelopeId: string, apiKey: string, motivo: string): Promise<void> {
  await llamarDocumenso('/envelope/cancel', apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ envelopeId, reason: motivo }),
  });
}

export type ResultadoCancelacion = { cancelado: boolean; error: string | null };

/**
 * Cancela en Documenso el enlace de firma pendiente de un presupuesto y lo anota en la ficha. No hace
 * nada si no hay enlace, si ya está firmado o si ya se canceló. Nunca lanza: devuelve el error para
 * que quien llama avise sin bloquear el cambio de estado.
 */
export async function cancelarFirmaPendiente(
  supabase: SupabaseClient,
  presupuestoId: string,
  motivo: string,
): Promise<ResultadoCancelacion> {
  try {
    const apiKey = Deno.env.get('DOCUMENSO_API_KEY');
    if (!apiKey) return { cancelado: false, error: 'Falta el secreto DOCUMENSO_API_KEY' };
    const { data: p, error } = await supabase
      .from('presupuestos')
      .select('id, numero, firmado, documenso_envelope_id, documenso_estado')
      .eq('id', presupuestoId)
      .maybeSingle();
    if (error) return { cancelado: false, error: error.message };
    if (!p?.documenso_envelope_id || p.firmado) return { cancelado: false, error: null };
    if (p.documenso_estado === 'COMPLETED' || p.documenso_estado === 'CANCELADO') {
      return { cancelado: false, error: null };
    }

    await cancelarEnvelope(p.documenso_envelope_id, apiKey, motivo);

    // Se borra el enlace guardado: si el presupuesto se reactiva, «Obtener enlace de firma» crea uno
    // nuevo en vez de enseñar el cancelado. El id del envelope se conserva (el webhook ignora firmas
    // de un envelope que no esté vigente).
    const { error: errorUpdate } = await supabase
      .from('presupuestos')
      .update({ documenso_estado: 'CANCELADO', documenso_signing_url: null })
      .eq('id', presupuestoId)
      .eq('firmado', false);
    if (errorUpdate) return { cancelado: true, error: `Enlace cancelado, pero no se pudo anotar: ${errorUpdate.message}` };

    const { error: errorEvento } = await supabase.from('documento_eventos').insert({
      documento_tipo: 'presupuesto',
      documento_id: presupuestoId,
      evento: `Enlace de firma cancelado en Documenso (${motivo})`,
    });
    if (errorEvento) console.error('cancelarFirmaPendiente: no se pudo anotar el evento:', errorEvento.message);
    return { cancelado: true, error: null };
  } catch (err) {
    return { cancelado: false, error: err instanceof Error ? err.message : String(err) };
  }
}
