// Edge Function: trae de Search Console las posiciones diarias de ordonezrenov.com (consulta, página,
// país y día) y las guarda en `seo_posiciones` (fuente 'gsc'). La llama cada mañana el cron
// `seo-posiciones-diario`, y el dashboard de Marketing con «Actualizar ahora».
// Search Console publica los datos con 2-3 días de retraso, así que se repiten los últimos 5 días
// (upsert: la fila del día se corrige si Google la ajusta). Usa su propio refresh_token
// (`google_config.refresh_token_gsc`, permiso webmasters.readonly), separado de Calendar y Gmail.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { esLlamadaAutorizada } from '../_shared/autorizacion.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': 'https://ordonezrenov.com',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const SITIO = 'sc-domain:ordonezrenov.com';
const DIAS = 5;

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

type FilaGsc = { keys: string[]; clicks: number; impressions: number; position: number };

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!(await esLlamadaAutorizada(req))) return jsonResponse({ error: 'No autorizado' }, 401);

  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  try {
    const { data: config, error } = await supabase.from('google_config').select('refresh_token_gsc').eq('id', 1).maybeSingle();
    if (error) return jsonResponse({ error: `No se pudo leer google_config: ${error.message}` }, 500);
    if (!config?.refresh_token_gsc) {
      return jsonResponse({ error: 'Search Console no está conectado. Conéctalo desde el dashboard de Marketing.' }, 409);
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
        client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
        refresh_token: config.refresh_token_gsc,
        grant_type: 'refresh_token',
      }),
    });
    const token = await tokenRes.json();
    if (!tokenRes.ok || !token.access_token) {
      return jsonResponse({ error: `Google no renovó el acceso a Search Console: ${token.error ?? tokenRes.status}` }, 502);
    }

    const fin = new Date();
    const inicio = new Date(fin.getTime() - DIAS * 86_400_000);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const filas: FilaGsc[] = [];
    for (let startRow = 0; ; startRow += 25_000) {
      const res = await fetch(`https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(SITIO)}/searchAnalytics/query`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startDate: iso(inicio),
          endDate: iso(fin),
          dimensions: ['date', 'query', 'page', 'country'],
          type: 'web',
          dataState: 'all',
          rowLimit: 25_000,
          startRow,
        }),
      });
      const cuerpo = await res.json();
      if (!res.ok) return jsonResponse({ error: `Search Console respondió ${res.status}: ${cuerpo?.error?.message ?? ''}` }, 502);
      const lote: FilaGsc[] = cuerpo.rows ?? [];
      filas.push(...lote);
      if (lote.length < 25_000) break;
    }

    const registros = filas.map((f) => ({
      fecha: f.keys[0],
      fuente: 'gsc',
      keyword: f.keys[1],
      pagina: f.keys[2].replace('https://ordonezrenov.com', ''),
      ubicacion: f.keys[3],
      posicion: Math.round(f.position * 100) / 100,
      clics: f.clicks,
      impresiones: f.impressions,
    }));
    for (let i = 0; i < registros.length; i += 1000) {
      const { error: errorGuardar } = await supabase
        .from('seo_posiciones')
        .upsert(registros.slice(i, i + 1000), { onConflict: 'fecha,fuente,keyword,pagina,ubicacion' });
      if (errorGuardar) return jsonResponse({ error: `No se pudieron guardar las posiciones: ${errorGuardar.message}` }, 500);
    }
    return jsonResponse({ filas: registros.length, desde: iso(inicio), hasta: iso(fin) });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Error desconocido' }, 500);
  }
});
