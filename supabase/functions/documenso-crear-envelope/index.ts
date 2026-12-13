// Edge Function: crea un envelope en Documenso a partir del PDF de un presupuesto,
// lo distribuye para firma y guarda el enlace de firma en la fila del presupuesto.
// Invocada por el frontend vía supabase.functions.invoke('documenso-crear-envelope')
// desde src/lib/documenso.ts.
//
// Versiones (2026-12-12): sin `versionId` el sobre es el de la versión en curso y se guarda en la fila del
// presupuesto y en su versión (presupuestos.version_id), para que documenso-webhook sepa qué versión se firmó.
// Con `versionId` es el sobre de una PROPUESTA posterior a la aceptación: se guarda solo en esa versión, se
// cancela solo el sobre anterior de esa propuesta y se permite aunque el presupuesto ya esté firmado (si el
// cliente firma la propuesta, sustituye a la versión firmada).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { esLlamadaAutorizada } from '../_shared/autorizacion.ts';
import { cancelarEnvelope, cancelarFirmaPendiente, llamarDocumenso } from '../_shared/documenso.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://ordonezrenov.com',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function base64ABytes(base64: string): Uint8Array {
  const binario = atob(base64);
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

type Recipient = { email?: string; token?: string; signingUrl?: string };

function extraerSigningUrl(recipientes: Recipient[] | undefined, email: string): string | null {
  if (!recipientes?.length) return null;
  const recipiente = recipientes.find((r) => r.email?.toLowerCase() === email.toLowerCase()) ?? recipientes[0];
  if (recipiente?.signingUrl) return recipiente.signingUrl;
  if (recipiente?.token) return `https://firma.ordonezrenov.com/sign/${recipiente.token}`;
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!(await esLlamadaAutorizada(req))) return jsonResponse({ error: 'No autorizado' }, 401);

  try {
    const apiKey = Deno.env.get('DOCUMENSO_API_KEY');
    if (!apiKey) return jsonResponse({ error: 'Falta el secreto DOCUMENSO_API_KEY en la Edge Function' }, 500);

    const cuerpo = await req.json();
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

    // Cancelar el enlace pendiente (2026-12-10): al rechazar un presupuesto o mandarlo a la papelera.
    // Si falla, el CRM avisa pero el cambio de estado ya está hecho.
    if (cuerpo?.accion === 'cancelar') {
      if (!cuerpo.presupuestoId) return jsonResponse({ error: 'Falta presupuestoId' }, 400);
      const resultado = await cancelarFirmaPendiente(supabase, cuerpo.presupuestoId, cuerpo.motivo || 'Presupuesto cancelado en el CRM');
      return jsonResponse(resultado, resultado.error && !resultado.cancelado ? 502 : 200);
    }

    const { presupuestoId, numero, clienteNombre, clienteEmail, pdfBase64, campoFirma, regenerar, versionId } = cuerpo;
    if (!presupuestoId || !clienteEmail || !pdfBase64) {
      return jsonResponse({ error: 'Faltan datos: presupuestoId, clienteEmail o pdfBase64' }, 400);
    }
    if (!campoFirma || typeof campoFirma.pagina !== 'number') {
      return jsonResponse({ error: 'Falta la posición del recuadro de firma (campoFirma) del PDF' }, 400);
    }

    // Idempotencia: si el guardado del envelope falló la vez anterior DESPUÉS de que Documenso ya
    // lo creara y distribuyera, el frontend permitía reintentar y se creaba un SEGUNDO envelope —
    // un segundo email de firma real al mismo cliente (bug real corregido 2026-08-11). Si ya hay
    // un envelope guardado y no se pide explícitamente "regenerar" (botón "Generar nuevo enlace"),
    // se reutiliza el existente en vez de crear otro.
    const { data: existente, error: errorExistente } = await supabase
      .from('presupuestos')
      .select('documenso_envelope_id, documenso_signing_url, documenso_estado, firmado, version_id, version_aceptada_id')
      .eq('id', presupuestoId)
      .maybeSingle();
    if (errorExistente) return jsonResponse({ error: errorExistente.message }, 500);
    if (!existente) return jsonResponse({ error: 'Presupuesto no encontrado' }, 404);

    let envelopeAnterior: string | null;
    if (versionId) {
      const { data: version, error: errorVersion } = await supabase
        .from('presupuesto_versiones')
        .select('id, etiqueta, documenso_envelope_id, documenso_signing_url')
        .eq('id', versionId)
        .eq('presupuesto_id', presupuestoId)
        .maybeSingle();
      if (errorVersion) return jsonResponse({ error: errorVersion.message }, 500);
      if (!version) return jsonResponse({ error: 'La versión no es de este presupuesto' }, 400);
      if (version.id === existente.version_aceptada_id) {
        return jsonResponse({ error: `La ${version.etiqueta} ya está aceptada: no se vuelve a mandar a firmar` }, 409);
      }
      if (!regenerar && version.documenso_envelope_id && version.documenso_signing_url) {
        return jsonResponse({ signingUrl: version.documenso_signing_url, envelopeId: version.documenso_envelope_id });
      }
      envelopeAnterior = version.documenso_envelope_id ?? null;
    } else {
      // También al regenerar: un presupuesto firmado no se vuelve a mandar a firmar (una versión nueva de un
      // presupuesto firmado se firma como propuesta, con versionId).
      if (existente.firmado) return jsonResponse({ error: 'Este presupuesto ya está firmado' }, 409);
      if (!regenerar && existente.documenso_envelope_id && existente.documenso_signing_url) {
        return jsonResponse({ signingUrl: existente.documenso_signing_url, envelopeId: existente.documenso_envelope_id });
      }
      // Un envelope ya cancelado (presupuesto rechazado o en la papelera) no se vuelve a cancelar.
      envelopeAnterior = existente.documenso_estado === 'CANCELADO' ? null : (existente.documenso_envelope_id ?? null);
    }

    const pdfBytes = base64ABytes(pdfBase64);

    const payloadEnvelope = {
      type: 'DOCUMENT',
      title: `Presupuesto ${numero ?? presupuestoId}`,
      externalId: presupuestoId,
      recipients: [
        {
          email: clienteEmail,
          name: clienteNombre || clienteEmail,
          role: 'SIGNER',
          signingOrder: 1,
          fields: [
            {
              type: 'SIGNATURE',
              page: campoFirma.pagina,
              positionX: campoFirma.positionX,
              positionY: campoFirma.positionY,
              width: campoFirma.width,
              height: campoFirma.height,
            },
          ],
        },
      ],
      meta: {
        subject: `Presupuesto ${numero ?? ''} — Reformas Ordoñez`,
        message: 'Por favor, revisa y firma el presupuesto adjunto para aceptarlo.',
      },
    };

    const formData = new FormData();
    formData.append('payload', JSON.stringify(payloadEnvelope));
    formData.append('files', new Blob([pdfBytes], { type: 'application/pdf' }), `${numero ?? 'presupuesto'}.pdf`);

    const creado = await llamarDocumenso('/envelope/create', apiKey, { method: 'POST', body: formData });
    const envelopeId: string | undefined = creado?.id ?? creado?.envelope?.id ?? creado?.envelopeId;
    if (!envelopeId) throw new Error('Documenso no devolvió el id del envelope creado');

    const distribuido = await llamarDocumenso('/envelope/distribute', apiKey, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ envelopeId }),
    });

    let recipientes: Recipient[] | undefined = distribuido?.recipients ?? distribuido?.envelope?.recipients;
    let signingUrl = extraerSigningUrl(recipientes, clienteEmail);

    if (!signingUrl) {
      const detalle = await llamarDocumenso(`/envelope/${envelopeId}`, apiKey, { method: 'GET' });
      recipientes = detalle?.recipients ?? detalle?.envelope?.recipients;
      signingUrl = extraerSigningUrl(recipientes, clienteEmail);
    }

    if (!signingUrl) throw new Error('No se pudo obtener el enlace de firma de Documenso');

    if (versionId) {
      const { error: errorVersion } = await supabase
        .from('presupuesto_versiones')
        .update({ documenso_envelope_id: envelopeId, documenso_signing_url: signingUrl })
        .eq('id', versionId);
      if (errorVersion) return jsonResponse({ error: errorVersion.message }, 500);
    } else {
      const { error: updateError } = await supabase
        .from('presupuestos')
        .update({
          documenso_envelope_id: envelopeId,
          documenso_signing_url: signingUrl,
          documenso_estado: 'ENVIADO',
          firma_metodo: 'documenso',
        })
        .eq('id', presupuestoId);
      if (updateError) return jsonResponse({ error: updateError.message }, 500);
      if (existente.version_id) {
        const { error: errorVersion } = await supabase
          .from('presupuesto_versiones')
          .update({ documenso_envelope_id: envelopeId, documenso_signing_url: signingUrl })
          .eq('id', existente.version_id);
        if (errorVersion) console.error('No se pudo guardar el sobre en la versión en curso:', errorVersion.message);
      }
    }

    // El enlace anterior se cancela en Documenso: antes seguía activo y el cliente podía firmar la
    // versión antigua (con el precio antiguo) y dejar el presupuesto aceptado con las líneas nuevas
    // (auditoría 2026-10-01). Si la cancelación falla, el webhook igualmente ignora firmas de un
    // envelope que no sea el vigente.
    let avisoCancelacion: string | null = null;
    if (envelopeAnterior && envelopeAnterior !== envelopeId) {
      try {
        await cancelarEnvelope(envelopeAnterior, apiKey, 'Sustituido por una versión actualizada del presupuesto');
      } catch (errorCancelar) {
        avisoCancelacion = `No se pudo cancelar el enlace anterior en Documenso: ${errorCancelar instanceof Error ? errorCancelar.message : String(errorCancelar)}`;
        console.error(avisoCancelacion);
      }
    }

    return jsonResponse({ signingUrl, envelopeId, avisoCancelacion });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Error desconocido al conectar con Documenso' }, 500);
  }
});
