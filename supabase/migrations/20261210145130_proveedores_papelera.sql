-- Proveedores a la papelera en vez de borrado definitivo (2026-12-10, aprobado por Gabriel). Antes
-- «Eliminar» borraba la fila y los gastos vinculados se quedaban sin proveedor (proveedor_id pasa a
-- null por la FK ON DELETE SET NULL). Mismo patrón que visitas/presupuestos/facturas: toda lectura
-- activa filtra eliminado_en is null y desde /papelera se restaura o se purga.
alter table public.proveedores add column if not exists eliminado_en timestamptz;
alter table public.proveedores add column if not exists eliminado_por text;
create index if not exists proveedores_eliminado_en_idx on public.proveedores (eliminado_en);
