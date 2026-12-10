-- Arqueo del banco — 2026-12-10 (petición de Gabriel). Saldo del extracto bancario a una fecha, para
-- compararlo cada mes con el saldo de la 512 en el libro. Se guarda el LEDGERBAL de cada OFX importado
-- (origen 'ofx') y el que se teclea a mano en Contabilidad → Cierre mensual (origen 'manual').
create table if not exists public.saldos_banco (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  fecha date not null,
  saldo numeric(14, 2) not null,
  origen text not null check (origen in ('ofx', 'manual', 'sincronizacion')),
  archivo text,
  creado_por text,
  constraint saldos_banco_fecha_origen_uk unique (fecha, origen)
);

alter table public.saldos_banco enable row level security;
drop policy if exists "acceso equipo autenticado" on public.saldos_banco;
create policy "acceso equipo autenticado" on public.saldos_banco
  for all to authenticated using (es_miembro_equipo()) with check (es_miembro_equipo());

comment on table public.saldos_banco is 'Saldo del extracto bancario (cuenta de la EURL) a una fecha: del OFX importado (LEDGERBAL) o tecleado a mano. Base del arqueo mensual contra la cuenta 512.';
