-- Rediseño del panel de posiciones (2026-12-10): tendencia por keyword y gráfico diario.
create or replace function public.seo_series(p_desde date, p_hasta date)
returns table (keyword text, idioma text, serie numeric[], ultima numeric, mejor numeric)
language sql stable security invoker set search_path = public as $$
  with d as (
    select s.keyword,
      case when s.pagina like '/fr/%' or s.pagina = '/fr' then 'fr' else 'es' end as idioma,
      s.fecha,
      round(case when sum(s.impresiones) > 0 then sum(s.posicion * s.impresiones) / sum(s.impresiones)
                 else min(s.posicion) end, 1) as p
    from seo_posiciones s
    where s.fuente = 'gsc' and s.fecha between p_desde and p_hasta and s.posicion is not null
    group by 1, 2, 3
  )
  select d.keyword, d.idioma, array_agg(d.p order by d.fecha), (array_agg(d.p order by d.fecha desc))[1], min(d.p)
  from d group by d.keyword, d.idioma;
$$;

create or replace function public.seo_diario(p_desde date, p_hasta date, p_idioma text default null)
returns table (fecha date, posicion numeric, impresiones bigint, clics bigint)
language sql stable security invoker set search_path = public as $$
  select s.fecha,
    round(sum(s.posicion * s.impresiones) / nullif(sum(s.impresiones), 0), 1),
    sum(s.impresiones), sum(s.clics)
  from seo_posiciones s
  where s.fuente = 'gsc' and s.fecha between p_desde and p_hasta and s.posicion is not null
    and (p_idioma is null or (case when s.pagina like '/fr/%' or s.pagina = '/fr' then 'fr' else 'es' end) = p_idioma)
  group by s.fecha
  order by s.fecha;
$$;

revoke execute on function public.seo_series(date, date) from public, anon;
revoke execute on function public.seo_diario(date, date, text) from public, anon;
grant execute on function public.seo_series(date, date) to authenticated;
grant execute on function public.seo_diario(date, date, text) to authenticated;
