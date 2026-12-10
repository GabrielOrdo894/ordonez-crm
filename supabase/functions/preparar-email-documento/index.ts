// Edge Function: «Preparar email» de un presupuesto o una factura (2026-12-10, aprobado por Gabriel).
// Crea un BORRADOR en el Gmail del equipo (users.drafts.create) con el PDF adjunto, en el idioma del
// documento y dirigido al email del cliente guardado en el CRM. Nunca envía nada: Gabriel lo revisa y
// lo manda él desde Gmail (y revisar-gmail pasa el presupuesto de Borrador a Pendiente al verlo en
// Enviados, como hasta ahora). Necesita el scope gmail.compose en la conexión de Gmail.
// Invocada desde src/lib/prepararEmail.ts.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { esLlamadaAutorizada } from '../_shared/autorizacion.ts';
import { obtenerTokenGmail } from '../_shared/gmail.ts';
import { codificarCabeceraMime } from '../_shared/correo.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://ordonezrenov.com',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

const WHATSAPP_GABRIEL = '+33 7 44 50 11 73';
// Cuenta bancaria nueva de la EURL desde esta fecha: a quien pagó antes se le avisa del cambio.
const FECHA_CUENTA_NUEVA = '2026-09-25';

const escapar = (t: string) =>
  t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function utf8ABase64(texto: string): string {
  const bytes = new TextEncoder().encode(texto);
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

const enLineas = (b64: string) => b64.replace(/.{1,76}/g, '$&\r\n').trimEnd();

type Documento = {
  numero: string | null;
  cliente_nombre: string | null;
  cliente_email: string | null;
  idioma: string | null;
  visita_id: string | null;
  tipo: string | null;
  documenso_signing_url?: string | null;
  firmado?: boolean | null;
};

// ¿El cliente pagó algo antes del cambio de cuenta y nada después? Entonces hay que avisarle.
async function necesitaAvisoCuenta(supabase: ReturnType<typeof createClient>, email: string): Promise<boolean> {
  const { data: facturas, error } = await supabase
    .from('facturas')
    .select('id')
    .ilike('cliente_email', email)
    .is('eliminado_en', null);
  if (error || !facturas?.length) return false;
  const { data: pagos, error: errorPagos } = await supabase
    .from('pagos_factura')
    .select('fecha, monto')
    .in('factura_id', facturas.map((f: { id: string }) => f.id))
    .is('anulado_en', null)
    .gt('monto', 0);
  if (errorPagos || !pagos?.length) return false;
  const fechas = pagos.map((p: { fecha: string }) => p.fecha);
  return fechas.some((f) => f < FECHA_CUENTA_NUEVA) && !fechas.some((f) => f >= FECHA_CUENTA_NUEVA);
}

function redactar(tipo: 'presupuesto' | 'factura', d: Documento, avisoCuenta: boolean) {
  const fr = d.idioma === 'Français';
  const numero = d.numero ?? '';
  const nombre = escapar((d.cliente_nombre ?? '').trim());
  const saludo = fr ? `Bonjour${nombre ? ` ${nombre}` : ''},` : `Hola${nombre ? ` ${nombre}` : ''}:`;
  const parrafos: string[] = [];
  let asunto: string;

  if (tipo === 'presupuesto') {
    asunto = fr ? `Devis ${numero} — Reformas Ordoñez` : `Presupuesto ${numero} — Reformas Ordoñez`;
    parrafos.push(
      fr
        ? `Veuillez trouver ci-joint le devis ${numero} pour vos travaux.`
        : `Le adjunto el presupuesto ${numero} de su reforma.`,
    );
    if (d.documenso_signing_url && !d.firmado) {
      const enlace = `<a href="${escapar(d.documenso_signing_url)}">${fr ? 'signer le devis en ligne' : 'firmar el presupuesto en línea'}</a>`;
      parrafos.push(
        fr
          ? `Prenez le temps de le lire. S'il vous convient, vous pouvez le ${enlace}.`
          : `Revíselo con calma y, si está de acuerdo, puede ${enlace}.`,
      );
    }
    parrafos.push(
      fr
        ? `Pour toute question ou si vous souhaitez modifier quelque chose, vous pouvez me répondre ici ou m'écrire sur WhatsApp au ${WHATSAPP_GABRIEL}.`
        : `Si tiene cualquier duda o quiere cambiar algo, puede responder a este correo o escribirme por WhatsApp al ${WHATSAPP_GABRIEL}.`,
    );
  } else {
    const titulo =
      d.tipo === 'acompte'
        ? fr ? "Facture d'acompte" : 'Factura de anticipo'
        : d.tipo === 'rectificativa'
          ? fr ? 'Facture rectificative' : 'Factura rectificativa'
          : fr ? 'Facture' : 'Factura';
    asunto = `${titulo} ${numero} — Reformas Ordoñez`;
    parrafos.push(
      fr
        ? `Veuillez trouver ci-joint la ${titulo.toLowerCase()} ${numero}.`
        : `Le adjunto la ${titulo.toLowerCase()} ${numero}.`,
    );
    if (d.tipo !== 'rectificativa')
      parrafos.push(
        fr
          ? 'Les coordonnées bancaires pour le virement figurent sur la facture.'
          : 'Los datos bancarios para la transferencia figuran en la factura.',
      );
    parrafos.push(
      fr
        ? `Pour toute question, vous pouvez me répondre ici ou m'écrire sur WhatsApp au ${WHATSAPP_GABRIEL}.`
        : `Para cualquier duda, puede responder a este correo o escribirme por WhatsApp al ${WHATSAPP_GABRIEL}.`,
    );
  }

  if (avisoCuenta && !(tipo === 'factura' && d.tipo === 'rectificativa'))
    parrafos.push(
      fr
        ? '<strong>Important :</strong> nous avons changé de compte bancaire. Merci de faire le virement sur le nouveau compte indiqué sur le document, et non sur celui utilisé lors de vos paiements précédents.'
        : '<strong>Importante:</strong> hemos cambiado de cuenta bancaria. Haga la transferencia a la cuenta nueva que figura en el documento, no a la que usó en pagos anteriores.',
    );

  const despedida = fr ? 'Bien cordialement,' : 'Un saludo,';
  const html = [
    `<p>${saludo}</p>`,
    ...parrafos.map((p) => `<p>${p}</p>`),
    `<p>${despedida}<br>Gabriel<br>Reformas Ordoñez<br>WhatsApp : ${WHATSAPP_GABRIEL}</p>`,
  ].join('\n');
  return { asunto, html };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!(await esLlamadaAutorizada(req))) return jsonResponse({ error: 'No autorizado' }, 401);

  try {
    const { tipo, id, pdfBase64 } = await req.json();
    if ((tipo !== 'presupuesto' && tipo !== 'factura') || !id || !pdfBase64)
      return jsonResponse({ error: 'Faltan datos: tipo, id o pdfBase64' }, 400);

    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const tabla = tipo === 'presupuesto' ? 'presupuestos' : 'facturas';
    const campos =
      tipo === 'presupuesto'
        ? 'numero, cliente_nombre, cliente_email, idioma, visita_id, tipo, documenso_signing_url, firmado'
        : 'numero, cliente_nombre, cliente_email, idioma, visita_id, tipo';
    const { data, error } = await supabase.from(tabla).select(campos).eq('id', id).maybeSingle();
    if (error) return jsonResponse({ error: error.message }, 500);
    const doc = data as Documento | null;
    if (!doc) return jsonResponse({ error: 'Documento no encontrado' }, 404);
    if (!doc.numero) return jsonResponse({ error: 'El documento aún no tiene número' }, 409);
    const email = doc.cliente_email?.trim();
    if (!email) return jsonResponse({ error: 'El cliente no tiene email en el CRM' }, 409);

    const avisoCuenta = await necesitaAvisoCuenta(supabase, email);
    const { asunto, html } = redactar(tipo, doc, avisoCuenta);

    const frontera = `=_ordonez_${crypto.randomUUID()}`;
    const mime = [
      `To: ${email}`,
      `Subject: ${codificarCabeceraMime(asunto)}`,
      'MIME-Version: 1.0',
      `Content-Type: multipart/mixed; boundary="${frontera}"`,
      '',
      `--${frontera}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      enLineas(utf8ABase64(html)),
      `--${frontera}`,
      `Content-Type: application/pdf; name="${doc.numero}.pdf"`,
      `Content-Disposition: attachment; filename="${doc.numero}.pdf"`,
      'Content-Transfer-Encoding: base64',
      '',
      enLineas(String(pdfBase64).replace(/\s/g, '')),
      `--${frontera}--`,
      '',
    ].join('\r\n');
    const raw = btoa(mime).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

    const token = await obtenerTokenGmail(supabase);
    const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { raw } }),
    });
    if (!res.ok) {
      const detalle = await res.text().catch(() => '');
      const sinPermiso = res.status === 403 || /insufficient/i.test(detalle);
      return jsonResponse(
        {
          error: sinPermiso
            ? 'La conexión de Gmail no tiene permiso para crear borradores: reconecta Gmail en Configuración.'
            : `Gmail no creó el borrador (${res.status}): ${detalle}`,
        },
        502,
      );
    }
    const borrador = await res.json();

    // Registro solo cuando el borrador existe: evento del documento, nota en la ficha y, en
    // presupuestos, la etapa presupuesto_enviado del embudo (una sola vez, como revisar-gmail).
    const avisos: string[] = [];
    const texto = `Borrador de email preparado en Gmail para ${email} (${doc.numero}.pdf adjunto)`;
    const { error: errorEvento } = await supabase
      .from('documento_eventos')
      .insert({ documento_tipo: tipo, documento_id: id, evento: texto });
    if (errorEvento) avisos.push(`evento: ${errorEvento.message}`);
    if (doc.visita_id) {
      const { error: errorNota } = await supabase
        .from('notas_cliente')
        .insert({ visita_id: doc.visita_id, tipo: 'sistema', texto: `${texto} — ${doc.numero}`, autor: 'Sistema' });
      if (errorNota) avisos.push(`nota: ${errorNota.message}`);
    }
    if (tipo === 'presupuesto') {
      const { data: ya, error: errorYa } = await supabase
        .from('funnel_eventos')
        .select('id')
        .eq('etapa', 'presupuesto_enviado')
        .eq('presupuesto_id', id)
        .limit(1);
      if (errorYa) avisos.push(`embudo: ${errorYa.message}`);
      else if (!ya?.length) {
        const { error: errorFunnel } = await supabase
          .from('funnel_eventos')
          .insert({ etapa: 'presupuesto_enviado', presupuesto_id: id, fuente: 'email_directo' });
        if (errorFunnel) avisos.push(`embudo: ${errorFunnel.message}`);
      }
    }

    return jsonResponse({ draftId: borrador.id, email, avisoCuenta, avisos });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
