-- Porcentaje de comisión de cada persona, guardado en cada cobro liquidado (2026-12-28, petición de
-- Gabriel). Lo ya liquidado queda en 5 % + 5 %. Los de la última liquidación son los que propone la siguiente.
alter table public.comisiones_cobros
  add column if not exists pct_gabriel numeric(5,2) not null default 5 check (pct_gabriel between 0 and 100),
  add column if not exists pct_santiago numeric(5,2) not null default 5 check (pct_santiago between 0 and 100);
comment on table public.comisiones_cobros is 'Comisión de Gabriel y Santiago sobre cada cobro (pct_gabriel + pct_santiago, 5 % + 5 % de partida): una fila = comisión de ese cobro ya recibida. Registro interno, sin efecto contable.';
