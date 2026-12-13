-- Registro de cambios de Configuración (2026-12-13, rediseño de Ajustes «propuesta 9» elegido por Gabriel el
-- 12/12): cada guardado en Configuración anota qué ajuste cambió, quién, cuándo y el valor antes → después.
-- Lo leen el «Centro de control» (3 últimos) y Sistema › Registro de cambios (filtrable por persona y grupo).
-- `seccion` es el id del bloque de Configuración (p. ej. 'bloque-tc') para poder volver al ajuste.
-- Solo INSERT y SELECT: el registro no se edita ni se borra desde el CRM.
-- PENDIENTE DE APLICAR en producción: hasta entonces la pantalla muestra el registro vacío y los guardados
-- funcionan igual (el insert falla en silencio con un aviso en consola).
create table if not exists public.config_cambios (
  id uuid primary key default gen_random_uuid(),
  creado_en timestamptz not null default now(),
  autor_id uuid references auth.users(id) on delete set null,
  autor_nombre text not null,
  seccion text not null,
  ajuste text not null,
  valor_antes text,
  valor_despues text
);
create index if not exists config_cambios_creado_en_idx on public.config_cambios (creado_en desc);

alter table public.config_cambios enable row level security;
drop policy if exists "leer equipo" on public.config_cambios;
create policy "leer equipo" on public.config_cambios
  for select to authenticated using (es_miembro_equipo());
drop policy if exists "anotar equipo" on public.config_cambios;
create policy "anotar equipo" on public.config_cambios
  for insert to authenticated with check (es_miembro_equipo());

comment on table public.config_cambios is 'Registro de cambios de Configuración: fecha, quién, ajuste y valor antes/después. Solo se inserta y se lee.';
