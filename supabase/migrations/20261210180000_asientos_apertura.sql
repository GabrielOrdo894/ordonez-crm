-- Asientos de apertura (à-nouveaux) — 2026-12-10, pendiente L10 de la auditoría fiscal 2026-10-09.
-- Foto de los saldos de balance (clases 1 a 5 + resultado) al cierre de un ejercicio, fechada el
-- primer día del siguiente. El FEC de ese ejercicio la exporta la primera, en el diario AN.
-- Tabla propia y no filas de asientos_contables: todos los cálculos del CRM acumulan el libro desde el
-- origen y contarían estos saldos dos veces.
create table if not exists public.asientos_apertura (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  ejercicio integer not null,
  fecha date not null,
  cuenta text not null,
  debe numeric(14, 2) not null default 0,
  haber numeric(14, 2) not null default 0,
  concepto text not null,
  constraint asientos_apertura_importes_check check (debe >= 0 and haber >= 0 and ((debe = 0) <> (haber = 0))),
  -- Idempotencia: una sola línea por cuenta y ejercicio; una segunda apertura falla entera.
  constraint asientos_apertura_cuenta_uk unique (ejercicio, cuenta)
);

alter table public.asientos_apertura enable row level security;
drop policy if exists "lectura equipo" on public.asientos_apertura;
create policy "lectura equipo" on public.asientos_apertura
  for select to authenticated using (es_miembro_equipo());
drop policy if exists "alta equipo" on public.asientos_apertura;
create policy "alta equipo" on public.asientos_apertura
  for insert to authenticated with check (es_miembro_equipo());

-- Inalterable como el libro diario.
revoke update, delete, truncate on public.asientos_apertura from anon, authenticated, service_role;
drop trigger if exists asientos_apertura_inalterable_filas on public.asientos_apertura;
create trigger asientos_apertura_inalterable_filas before update or delete on public.asientos_apertura
  for each row execute function public.libro_inalterable();
drop trigger if exists asientos_apertura_inalterable_truncate on public.asientos_apertura;
create trigger asientos_apertura_inalterable_truncate before truncate on public.asientos_apertura
  for each statement execute function public.libro_inalterable();

-- Sin trigger de bloqueo de periodo a propósito: la apertura se genera tras aprobar las cuentas
-- (mayo), cuando las CA3 de enero a abril ya han bloqueado el 01/01. No cambia ningún saldo: repite
-- los del cierre.

comment on table public.asientos_apertura is 'Asientos de apertura (à-nouveaux) de cada ejercicio: saldos de balance al cierre del anterior. Solo los usa el FEC (diario AN); los saldos internos del CRM salen de asientos_contables acumulado.';
