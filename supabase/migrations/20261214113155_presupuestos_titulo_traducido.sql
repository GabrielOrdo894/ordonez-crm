alter table public.presupuestos add column if not exists titulo_traducido text;
comment on column public.presupuestos.titulo_traducido is 'Título del presupuesto en el otro idioma (ES↔FR). Lo rellena traducir-presupuesto; uso interno (listados), nunca se envía al cliente.';
