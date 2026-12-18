// Edge Function: recordatorio-gastos-mes (2026-12-18, pedido por Gabriel)
//
// Recuerda a Santiago que registre los gastos del mes en el CRM: el último día del mes y los días 3, 6, 7
// y 8 del siguiente, cada vez más urgente (lógica en _shared/recordatorioGastos.ts). Deja de insistir en
// cuanto pulsa «Ya lo he registrado» (recordatorio_gastos_mes.registrado_en del periodo).
//
// POST (timer del VPS a las 09:00 de París, comando en cron.job `recordatorio-gastos-mes`, inactivo en
//   pg_cron): exige esLlamadaAutorizada. Body opcional para probar: { fecha: 'YYYY-MM-DD', destinatario }
//   (destinatario solo puede ser una cuenta de la empresa; la prueba no cuenta como aviso).
// GET ?t=<token>: el botón del correo. Sin verify_jwt porque lo abre Santiago desde Gmail sin sesión;
//   el token es un uuid aleatorio por periodo. Responde en texto plano: Supabase reescribe a text/plain
//   todo HTML servido por GET desde su dominio.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { SMTPClient } from 'https://deno.land/x/denomailer/mod.ts';
import { esLlamadaAutorizada } from '../_shared/autorizacion.ts';
import { codificarCabeceraMime, limpiarHtmlCorreo } from '../_shared/correo.ts';
import {
  etapaRecordatorioGastos,
  fechaLimite,
  nombreMes,
  textosRecordatorio,
  type EtapaRecordatorioGastos,
} from '../_shared/recordatorioGastos.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const DESTINATARIO_SANTIAGO = 'santioe188@gmail.com';
const DESTINATARIOS_PRUEBA = [DESTINATARIO_SANTIAGO, 'reformasordonezeus@gmail.com'];
const REMITENTE_ENVIO = Deno.env.get('SMTP_USER') ?? 'info@ordonezrenov.com';
const URL_GASTOS = 'https://ordonezrenov.com/crm/contabilidad/gastos';

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

function textoResponse(texto: string, status = 200) {
  return new Response(texto, { status, headers: { ...corsHeaders, 'Content-Type': 'text/plain; charset=utf-8' } });
}

function hoyFrancia(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function finDeMes(periodo: string): string {
  const [a, m] = periodo.split('-').map(Number);
  return `${periodo}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
}

function fechaLarga(iso: string): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString('es', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

async function enviarSmtp(destinatario: string, asunto: string, cuerpoHtml: string): Promise<void> {
  const client = new SMTPClient({
    connection: {
      hostname: Deno.env.get('SMTP_HOST')!,
      port: Number(Deno.env.get('SMTP_PORT') ?? '465'),
      tls: true,
      auth: { username: Deno.env.get('SMTP_USER')!, password: Deno.env.get('SMTP_PASS')! },
    },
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
      to: [destinatario],
      subject: asunto,
      content: 'auto',
      html: limpiarHtmlCorreo(cuerpoHtml),
    });
  } finally {
    await client.close();
  }
}

function construirHtml(etapa: EtapaRecordatorioGastos, registrados: number, pendientes: number, enlaceConfirmar: string): string {
  const { titular, color } = textosRecordatorio(etapa);
  const mes = nombreMes(etapa.periodo);
  const lineaPendientes =
    pendientes > 0
      ? `<div style="color:#b45309;font-size:13px;margin-top:6px">Hay ${pendientes} gasto${pendientes === 1 ? '' : 's'} pendiente${pendientes === 1 ? '' : 's'} de revisar (kilometraje, tickets…).</div>`
      : '';
  return `<div style="font-family:Helvetica,Arial,sans-serif">
  <table role="presentation" width="100%" style="max-width:560px;margin:0 auto" cellpadding="0" cellspacing="0">
    <tr><td style="background:#0f3d24;padding:20px 24px;border-radius:10px 10px 0 0">
      <div style="color:#ffffff;font-size:16px;font-weight:600">Reformas Ordoñez</div>
      <div style="color:#cdddd5;font-size:12px;margin-top:2px">Gastos de ${mes} · fecha límite: ${fechaLarga(fechaLimite(etapa.periodo))}</div>
    </td></tr>
    <tr><td style="background:#ffffff;padding:24px;border-left:1px solid #e5e7eb;border-right:1px solid #e5e7eb">
      <div style="color:${color};font-size:15px;font-weight:600;line-height:1.4">${titular}</div>
      <div style="color:#374151;font-size:13px;margin-top:14px">Ahora mismo hay ${registrados} gasto${registrados === 1 ? '' : 's'} de ${mes} registrado${registrados === 1 ? '' : 's'} en el CRM.</div>
      ${lineaPendientes}
      <table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:20px"><tr>
        <td style="padding-right:10px"><a href="${URL_GASTOS}" style="display:inline-block;background:#ffffff;color:#1a5c38;border:1px solid #1a5c38;padding:10px 16px;border-radius:10px;font-size:13px;text-decoration:none">Abrir Gastos en el CRM</a></td>
        <td><a href="${enlaceConfirmar}" style="display:inline-block;background:#1a5c38;color:#ffffff;padding:10px 16px;border-radius:10px;font-size:13px;font-weight:600;text-decoration:none">Ya lo he registrado</a></td>
      </tr></table>
      <div style="color:#6b7280;font-size:12px;margin-top:16px">Cuando pulses «Ya lo he registrado» no te llegarán más recordatorios de ${mes}.</div>
    </td></tr>
    <tr><td style="background:#f8fafc;border:1px solid #e5e7eb;border-radius:0 0 10px 10px;padding:14px 24px;text-align:center">
      <div style="color:#9ca3af;font-size:11px">Aviso automático del CRM Reformas Ordoñez.</div>
    </td></tr>
  </table>
</div>`;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Botón «Ya lo he registrado».
  if (req.method === 'GET') {
    const token = new URL(req.url).searchParams.get('t') ?? '';
    if (!/^[0-9a-f-]{36}$/i.test(token)) return textoResponse('Enlace no válido.', 400);
    const { data, error } = await supabase.from('recordatorio_gastos_mes').select('periodo, registrado_en').eq('token', token).maybeSingle();
    if (error) return textoResponse(`No se pudo guardar: ${error.message}`, 500);
    if (!data) return textoResponse('Enlace no válido o caducado.', 404);
    const mes = nombreMes(data.periodo);
    if (!data.registrado_en) {
      const { error: errorMarcar } = await supabase
        .from('recordatorio_gastos_mes')
        .update({ registrado_en: new Date().toISOString() })
        .eq('token', token);
      if (errorMarcar) return textoResponse(`No se pudo guardar: ${errorMarcar.message}`, 500);
    }
    return textoResponse(`Apuntado: gastos de ${mes} registrados. Gracias, no te llegarán más recordatorios de ${mes}.`);
  }

  if (req.method !== 'POST') return jsonResponse({ ok: false, error: 'Método no permitido' }, 405);
  if (!(await esLlamadaAutorizada(req))) return jsonResponse({ ok: false, error: 'No autorizado' }, 401);

  try {
    const body = (await req.json().catch(() => ({}))) as { fecha?: string; destinatario?: string };
    const hoy = body.fecha && /^\d{4}-\d{2}-\d{2}$/.test(body.fecha) ? body.fecha : hoyFrancia();
    const esPrueba = !!body.destinatario;
    if (esPrueba && !DESTINATARIOS_PRUEBA.includes(body.destinatario!)) {
      return jsonResponse({ ok: false, error: 'Destinatario de prueba no permitido' }, 400);
    }

    const etapa = etapaRecordatorioGastos(hoy);
    if (!etapa) return jsonResponse({ ok: true, enviado: false, motivo: `${hoy}: hoy no toca recordatorio` });

    // Fila del periodo (crea el token la primera vez).
    const { error: errorUpsert } = await supabase
      .from('recordatorio_gastos_mes')
      .upsert({ periodo: etapa.periodo }, { onConflict: 'periodo', ignoreDuplicates: true });
    if (errorUpsert) return jsonResponse({ ok: false, error: `recordatorio_gastos_mes: ${errorUpsert.message}` }, 500);
    const { data: fila, error: errorFila } = await supabase
      .from('recordatorio_gastos_mes')
      .select('periodo, token, registrado_en, avisos_enviados')
      .eq('periodo', etapa.periodo)
      .single();
    if (errorFila) return jsonResponse({ ok: false, error: `recordatorio_gastos_mes: ${errorFila.message}` }, 500);
    if (fila.registrado_en && !esPrueba) {
      return jsonResponse({ ok: true, enviado: false, motivo: `gastos de ${etapa.periodo} ya marcados como registrados` });
    }

    const desde = `${etapa.periodo}-01`;
    const hasta = finDeMes(etapa.periodo);
    const { count: registrados, error: errorReg } = await supabase
      .from('gastos')
      .select('id', { count: 'exact', head: true })
      .gte('fecha', desde)
      .lte('fecha', hasta)
      .neq('estado_gasto', 'pendiente');
    if (errorReg) return jsonResponse({ ok: false, error: `gastos: ${errorReg.message}` }, 500);
    const { count: pendientes, error: errorPend } = await supabase
      .from('gastos')
      .select('id', { count: 'exact', head: true })
      .eq('estado_gasto', 'pendiente')
      .lte('fecha', hasta);
    if (errorPend) return jsonResponse({ ok: false, error: `gastos: ${errorPend.message}` }, 500);

    const enlace = `${Deno.env.get('SUPABASE_URL')}/functions/v1/recordatorio-gastos-mes?t=${fila.token}`;
    const { asunto } = textosRecordatorio(etapa);
    const destinatario = esPrueba ? body.destinatario! : DESTINATARIO_SANTIAGO;
    await enviarSmtp(destinatario, esPrueba ? `[Prueba] ${asunto}` : asunto, construirHtml(etapa, registrados ?? 0, pendientes ?? 0, enlace));

    if (!esPrueba) {
      const { error: errorMarcar } = await supabase
        .from('recordatorio_gastos_mes')
        .update({ avisos_enviados: (fila.avisos_enviados ?? 0) + 1, ultimo_aviso_en: new Date().toISOString(), ultimo_nivel: etapa.nivel })
        .eq('periodo', etapa.periodo);
      if (errorMarcar) return jsonResponse({ ok: false, enviado: true, error: `No se pudo anotar el aviso: ${errorMarcar.message}` }, 500);
    }

    return jsonResponse({ ok: true, enviado: true, periodo: etapa.periodo, nivel: etapa.nivel, destinatario, prueba: esPrueba });
  } catch (err) {
    return jsonResponse({ ok: false, error: String(err instanceof Error ? err.message : err) }, 500);
  }
});
