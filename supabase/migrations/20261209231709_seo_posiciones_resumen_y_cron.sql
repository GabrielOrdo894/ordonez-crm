-- Resúmenes para el panel de posiciones del dashboard de Marketing (2026-12-10). Se calculan en la base
-- de datos porque Search Console da ~300 filas por día (consulta × página × país).
-- Idioma = el de la página (/fr/… = francés), no el país de quien busca.
-- Posición media ponderada por impresiones, como la calcula Search Console.

create or replace function public.seo_resumen(p_desde date, p_hasta date)
returns table (
  keyword text,
  idioma text,
  seguida boolean,
  pagina text,
  posicion numeric,
  posicion_anterior numeric,
  impresiones bigint,
  clics bigint
)
language sql stable security invoker set search_path = public as $$
  with dias as (select (p_hasta - p_desde + 1) as n),
  base as (
    select s.keyword,
      case when s.pagina like '/fr/%' or s.pagina = '/fr' then 'fr' else 'es' end as idioma,
      s.pagina, s.posicion, s.impresiones, s.clics,
      s.fecha >= p_desde as actual
    from seo_posiciones s, dias
    where s.fuente = 'gsc' and s.fecha between p_desde - dias.n and p_hasta
  ),
  agg as (
    select b.keyword, b.idioma,
      round(sum(b.posicion * b.impresiones) filter (where b.actual) / nullif(sum(b.impresiones) filter (where b.actual), 0), 1) as posicion,
      round(sum(b.posicion * b.impresiones) filter (where not b.actual) / nullif(sum(b.impresiones) filter (where not b.actual), 0), 1) as posicion_anterior,
      coalesce(sum(b.impresiones) filter (where b.actual), 0) as impresiones,
      coalesce(sum(b.clics) filter (where b.actual), 0) as clics
    from base b group by b.keyword, b.idioma
  ),
  pag as (
    select distinct on (b.keyword, b.idioma) b.keyword, b.idioma, b.pagina
    from base b where b.actual
    group by b.keyword, b.idioma, b.pagina
    order by b.keyword, b.idioma, sum(b.impresiones) desc
  )
  select a.keyword, a.idioma,
    exists (select 1 from seo_keywords k where k.activa and lower(k.keyword) = lower(a.keyword)) as seguida,
    p.pagina, a.posicion, a.posicion_anterior, a.impresiones, a.clics
  from agg a join pag p on p.keyword = a.keyword and p.idioma = a.idioma
  where a.impresiones > 0
  -- las seguidas sin ninguna impresión también salen (sin posición), para ver que aún no aparecen
  union all
  select k.keyword, k.idioma, true, k.pagina_objetivo, null, null, 0, 0
  from seo_keywords k
  where k.activa and not exists (select 1 from agg a where lower(a.keyword) = lower(k.keyword) and a.impresiones > 0);
$$;

create or replace function public.seo_evolucion(p_keyword text, p_desde date, p_hasta date)
returns table (fecha date, fuente text, pagina text, posicion numeric, impresiones bigint, clics bigint)
language sql stable security invoker set search_path = public as $$
  select s.fecha, s.fuente,
    (array_agg(s.pagina order by s.impresiones desc, s.posicion))[1] as pagina,
    round(case when sum(s.impresiones) > 0 then sum(s.posicion * s.impresiones) / sum(s.impresiones)
               else min(s.posicion) end, 1) as posicion,
    sum(s.impresiones) as impresiones, sum(s.clics) as clics
  from seo_posiciones s
  where lower(s.keyword) = lower(p_keyword) and s.fecha between p_desde and p_hasta and s.posicion is not null
  group by s.fecha, s.fuente
  order by s.fecha;
$$;

revoke execute on function public.seo_resumen(date, date) from public, anon;
revoke execute on function public.seo_evolucion(text, date, date) from public, anon;
grant execute on function public.seo_resumen(date, date) to authenticated;
grant execute on function public.seo_evolucion(text, date, date) to authenticated;
-- Cron diario de seo-posiciones (2026-12-10): trae de Search Console los últimos días a las 07:30 UTC.
select cron.schedule(
  'seo-posiciones-diario',
  '30 7 * * *',
  $$
  select net.http_post(
    url := 'https://mhbicdrquinlwhasrvgo.supabase.co/functions/v1/seo-posiciones',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb
  );
  $$
);
