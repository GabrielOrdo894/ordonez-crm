// Edge Function: avisos-fiscales (2026-12-10, aprobado por Gabriel)
//
// Cron diario (migración 20261210140200, `avisos-fiscales-diario`) que manda un email a
// reformasordonezeus@gmail.com con las échéances fiscales no hechas que vencen en los próximos 7 días.
// Cada échéance se avisa UNA sola vez (echeances_fiscales.aviso_enviado_en, que se marca después de un
// envío correcto). Sin Google Calendar a propósito (el Calendar de la empresa es solo para visitas).
//
// Importes: el guardado en importe_estimado (lo refresca el CRM al abrir Fiscalidad); para una CA3 sin
// importe guardado se estima aquí desde el libro con la misma función que la pantalla
// (_shared/estimacionFiscal.ts), o con lo ya declarado en el asistente de IVA. Siempre «estimado».
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SMTPClient } from 'https://deno.land/x/denomailer/mod.ts';
import { esLlamadaAutorizada } from '../_shared/autorizacion.ts';
import { codificarCabeceraMime, limpiarHtmlCorreo } from '../_shared/correo.ts';
import {
  echeancesParaAvisar,
  importeCa3Declarada,
  mesDeCa3,
  tvaNetaPorMes,
  type EcheanceAviso,
  type MovimientoTva,
} from '../_shared/estimacionFiscal.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://ordonezrenov.com',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const DESTINATARIO = 'reformasordonezeus@gmail.com';
const REMITENTE_ENVIO = Deno.env.get('SMTP_USER') ?? DESTINATARIO;
const DIAS_AVISO = 7;

type Echeance = EcheanceAviso & { organismo: string | null; url_oficial: string | null; importe_estimado: number | null; notas: string | null };

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

// Fecha de hoy en Francia (el cron corre en UTC).
function hoyFrancia(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function finDeMes(mes: string): string {
  const [a, m] = mes.split('-').map(Number);
  return `${mes}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// «12 234,23 €», como formatearPrecio del CRM.
function euros(n: number): string {
  return `${new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n).replace(/[\u202f\u00a0]/g, ' ')} €`;
}

function fechaLarga(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('es', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' });
}

async function enviarSmtp(asunto: string, cuerpoHtml: string): Promise<void> {
  const client = new SMTPClient({
    connection: {
      hostname: Deno.env.get('SMTP_HOST')!,
      port: Number(Deno.env.get('SMTP_PORT') ?? '465'),
      tls: true,
      auth: { username: Deno.env.get('SMTP_USER')!, password: Deno.env.get('SMTP_PASS')! },
    },
    // Asunto y nombre del remitente codificados en un preprocesador (ver alerta-diaria y _shared/correo.ts).
    client: {
      preprocessors: [
        (mail) => ({
          ...mail,
          subject: codificarCabeceraMime(asunto),
          from: { ...mail.from, name: codificarCabeceraMime('Reformas Ordoñez') },
        }),
      ],
    },
  });
  try {
    await client.send({
      from: `Reformas Ordoñez <${REMITENTE_ENVIO}>`,
      to: [DESTINATARIO],
      subject: asunto,
      content: 'auto',
      html: limpiarHtmlCorreo(cuerpoHtml),
    });
  } finally {
    await client.close();
  }
}

function construirHtml(filas: { e: Echeance & { diasRestantes: number }; importe: number | null }[]): string {
  const items = filas
    .map(({ e, importe }) => {
      const cuando = e.diasRestantes === 0 ? 'vence HOY' : `vence en ${e.diasRestantes} día${e.diasRestantes === 1 ? '' : 's'}`;
      const detalle = [`${fechaLarga(e.fecha_limite)} (${cuando})`, e.organismo, importe != null ? `importe estimado: ${euros(importe)}` : null]
        .filter(Boolean)
        .join(' · ');
      return `<tr><td style="padding:8px 0;border-bottom:1px solid #f1f5f9">
        <div style="color:#111827;font-size:13px">${esc(e.titulo)}</div>
        <div style="color:#6b7280;font-size:12px">${esc(detalle)}</div>
        ${e.notas ? `<div style="color:#9ca3af;font-size:11px;margin-top:2px">${esc(e.notas)}</div>` : ''}
      </td></tr>`;
    })
    .join('');
  return `<div style="font-family:Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" style="max-width:560px;margin:0 auto" cellpadding="0" cellspacing="0">
    <tr><td style="background:#0f3d24;padding:20px 24px;border-radius:10px 10px 0 0">
      <div style="color:#ffffff;font-size:16px;font-weight:600">Reformas Ordoñez</div>
      <div style="color:#cdddd5;font-size:12px;margin-top:2px">Vencimientos fiscales de los próximos ${DIAS_AVISO} días</div>
    </td></tr>
    <tr><td style="background:#ffffff;padding:24px;border-left:1px solid #e5e7eb;border-right:1px solid #e5e7eb">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items}</table>
      <div style="color:#6b7280;font-size:12px;margin-top:14px">Los importes son estimaciones del CRM, no los oficiales. Cuando
      presentes o pagues cada una, márcala como hecha en <a href="https://ordonezrenov.com/crm/fiscalidad/calendario" style="color:#1a5c38">Fiscalidad → Calendario fiscal</a>.</div>
    </td></tr>
    <tr><td style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:0 0 10px 10px;padding:14px 24px;text-align:center">
      <div style="color:#9ca3af;font-size:11px">Aviso automático del CRM Reformas Ordoñez — cada vencimiento se avisa una sola vez.</div>
    </td></tr>
  </table>
</div>`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!(await esLlamadaAutorizada(req))) return jsonResponse({ ok: false, error: 'No autorizado' }, 401);

  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
    const hoy = hoyFrancia();

    const { data, error } = await supabase
      .from('echeances_fiscales')
      .select('id, tipo, titulo, fecha_limite, organismo, url_oficial, importe_estimado, notas, completada, aviso_enviado_en')
      .is('aviso_enviado_en', null)
      .or('completada.is.null,completada.eq.false')
      .gte('fecha_limite', hoy);
    if (error) return jsonResponse({ ok: false, error: `echeances_fiscales: ${error.message}` }, 500);

    const avisar = echeancesParaAvisar((data ?? []) as Echeance[], hoy, DIAS_AVISO);
    if (avisar.length === 0) return jsonResponse({ ok: true, enviado: false, motivo: 'ninguna échéance vence en los próximos 7 días' });

    // CA3 sin importe guardado: lo declarado en el asistente de IVA o, si no, la TVA neta del libro.
    const filas: { e: (typeof avisar)[number]; importe: number | null }[] = [];
    for (const e of avisar) {
      let importe = e.importe_estimado == null ? null : Number(e.importe_estimado);
      if (importe == null && e.tipo === 'CA3') {
        const mes = mesDeCa3(e.fecha_limite);
        const { data: declaracion, error: errorDecl } = await supabase.from('declaraciones_iva').select('declarado, datos').eq('mes', mes).maybeSingle();
        if (errorDecl) return jsonResponse({ ok: false, error: `declaraciones_iva: ${errorDecl.message}` }, 500);
        importe = declaracion?.declarado ? importeCa3Declarada(declaracion.datos) : null;
        if (importe == null) {
          const { data: asientos, error: errorAsientos } = await supabase
            .from('asientos_contables')
            .select('fecha, cuenta, debe, haber, documento_tipo')
            .like('cuenta', '445%')
            .gte('fecha', `${mes}-01`)
            .lte('fecha', finDeMes(mes));
          if (errorAsientos) return jsonResponse({ ok: false, error: `asientos_contables: ${errorAsientos.message}` }, 500);
          const neta = tvaNetaPorMes(((asientos ?? []) as MovimientoTva[]).map((a) => ({ ...a, debe: Number(a.debe), haber: Number(a.haber) })))[mes];
          importe = neta == null ? null : Math.max(0, neta);
        }
      }
      filas.push({ e, importe });
    }

    const asunto = `${avisar.length} vencimiento${avisar.length > 1 ? 's' : ''} fiscal${avisar.length > 1 ? 'es' : ''} en los próximos ${DIAS_AVISO} días`;
    await enviarSmtp(asunto, construirHtml(filas));

    // Se marca DESPUÉS de un envío correcto: si el SMTP falla, mañana se vuelve a intentar.
    const { error: errorMarcar } = await supabase
      .from('echeances_fiscales')
      .update({ aviso_enviado_en: new Date().toISOString() })
      .in('id', avisar.map((e) => e.id));
    if (errorMarcar) {
      console.error('avisos-fiscales: email enviado pero no se pudo marcar aviso_enviado_en:', errorMarcar.message);
      return jsonResponse({ ok: false, enviado: true, error: `No se pudo marcar el aviso: ${errorMarcar.message}` }, 500);
    }

    return jsonResponse({ ok: true, enviado: true, avisadas: avisar.map((e) => e.titulo) });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err instanceof Error ? err.message : err) }, 500);
  }
});
