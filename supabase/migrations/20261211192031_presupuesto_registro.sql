-- Registro del presupuesto (2026-12-11, petición de Gabriel): sustituye a la «Nota interna» de texto libre por
-- una lista de entradas con fecha, tipo y autor (origen, versiones, firma, pagos, decisiones, emails,
-- pendientes). Se muestra como línea de tiempo en la ficha del presupuesto. Las versiones guardan en `datos`
-- {version, total_ttc, cambios:[{ref, partida, antes, ahora}]}. La columna presupuestos.nota_interna se
-- conserva (reversible); su contenido se copia aquí como una entrada «nota».
create table if not exists public.presupuesto_registro (
  id uuid primary key default gen_random_uuid(),
  presupuesto_id uuid not null references public.presupuestos(id) on delete cascade,
  fecha date not null default current_date,
  tipo text not null check (tipo in ('origen','version','firma','pago','acuerdo','email','pendiente','nota')),
  titulo text not null,
  detalle text,
  autor text,
  datos jsonb,
  resuelto boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists presupuesto_registro_presupuesto_idx on public.presupuesto_registro (presupuesto_id, fecha desc);
alter table public.presupuesto_registro enable row level security;
drop policy if exists "acceso equipo autenticado" on public.presupuesto_registro;
create policy "acceso equipo autenticado" on public.presupuesto_registro
  for all to authenticated using (es_miembro_equipo()) with check (es_miembro_equipo());
comment on table public.presupuesto_registro is 'Registro (historial de decisiones) de cada presupuesto: origen, versiones, firma, pagos, acuerdos, emails y pendientes. Línea de tiempo de la ficha.';

-- Arranque: la nota interna existente pasa a ser la primera entrada.
insert into public.presupuesto_registro (presupuesto_id, fecha, tipo, titulo, detalle, autor)
select p.id, coalesce(p.created_at::date, p.fecha_emision, current_date), 'nota', 'Nota interna', p.nota_interna, 'Claude'
from public.presupuestos p
where p.nota_interna is not null and btrim(p.nota_interna) <> ''
  and not exists (select 1 from public.presupuesto_registro r where r.presupuesto_id = p.id and r.tipo = 'nota');
