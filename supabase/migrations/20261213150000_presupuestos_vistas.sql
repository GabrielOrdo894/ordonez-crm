-- Vistas guardadas de la lista de Presupuestos (2026-12-13, diseño «Dos países» elegido por Gabriel el 12/12).
-- Compartidas con todo el equipo («las ve todos»): cualquier miembro las ve, crea y borra.
-- `filtros` guarda el estado de la lista: {modo, solo, estado, tipo, subfiltro, busqueda, desde, hasta}.
-- PENDIENTE DE APLICAR EN PRODUCCIÓN: el fichero lleva una versión provisional; al aplicarla, renombrarlo con la
-- versión real. La lista funciona sin la tabla (el selector de vistas sale desactivado).
create table if not exists public.presupuestos_vistas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (btrim(nombre) <> ''),
  filtros jsonb not null default '{}'::jsonb,
  creado_por text,
  created_at timestamptz not null default now()
);
create unique index if not exists presupuestos_vistas_nombre_idx on public.presupuestos_vistas (lower(btrim(nombre)));
alter table public.presupuestos_vistas enable row level security;
drop policy if exists "acceso equipo autenticado" on public.presupuestos_vistas;
create policy "acceso equipo autenticado" on public.presupuestos_vistas
  for all to authenticated using (es_miembro_equipo()) with check (es_miembro_equipo());
comment on table public.presupuestos_vistas is 'Vistas guardadas de la lista de Presupuestos (filtros), compartidas por todo el equipo.';
