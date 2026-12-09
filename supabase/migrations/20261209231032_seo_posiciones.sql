-- Seguimiento de posiciones SEO por keyword (Gabriel, 10/12/2026): dashboard de Marketing.
-- seo_posiciones: una fila por día, keyword, página y fuente.
--   fuente 'gsc': Search Console (posición media del día, con clics e impresiones), la trae a diario la
--   Edge Function seo-posiciones; ubicacion = país de Search Console ('esp', 'fra').
--   fuente 'dataforseo': la pasada semanal de estudios-kw/seguimiento (posición exacta en una ciudad);
--   ubicacion = ciudad.
-- seo_keywords: las keywords que se siguen, con la página que debería posicionar.
create table public.seo_keywords (
  id bigint generated always as identity primary key,
  keyword text not null,
  idioma text not null check (idioma in ('es', 'fr')),
  pagina_objetivo text,
  activa boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (keyword, idioma)
);

create table public.seo_posiciones (
  fecha date not null,
  fuente text not null check (fuente in ('gsc', 'dataforseo')),
  keyword text not null,
  pagina text not null default '',
  ubicacion text not null default '',
  posicion numeric(6, 2),
  clics integer not null default 0,
  impresiones integer not null default 0,
  creado_en timestamptz not null default now(),
  primary key (fecha, fuente, keyword, pagina, ubicacion)
);
create index seo_posiciones_keyword_fecha on public.seo_posiciones (keyword, fecha);

alter table public.seo_keywords enable row level security;
alter table public.seo_posiciones enable row level security;
create policy seo_keywords_equipo on public.seo_keywords for all to authenticated
  using (public.es_miembro_equipo()) with check (public.es_miembro_equipo());
create policy seo_posiciones_equipo on public.seo_posiciones for all to authenticated
  using (public.es_miembro_equipo()) with check (public.es_miembro_equipo());

-- permiso de Google aparte para leer Search Console (como Calendar y Gmail)
alter table public.google_config add column if not exists refresh_token_gsc text;
alter table public.google_oauth_state drop constraint google_oauth_state_purpose_check;
alter table public.google_oauth_state add constraint google_oauth_state_purpose_check
  check (purpose = any (array['calendar'::text, 'gmail'::text, 'searchconsole'::text]));
