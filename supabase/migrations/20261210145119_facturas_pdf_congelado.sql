-- PDF congelado de cada factura emitida (2026-12-10, aprobado por Gabriel). Hasta ahora el PDF se
-- regeneraba cada vez con los datos ACTUALES (plantilla, datos de empresa, IBAN, condiciones...): una
-- factura ya enviada al cliente podía salir distinta al volver a descargarla. Ahora el PDF se genera
-- una vez al numerarse (o la primera vez que se abre, para las ya emitidas) y se guarda en el bucket
-- privado `facturas-emitidas`; «Descargar PDF» de una factura numerada usa siempre ese fichero.
alter table public.facturas add column if not exists pdf_congelado_path text;
alter table public.facturas add column if not exists pdf_congelado_en timestamptz;
comment on column public.facturas.pdf_congelado_path is
  'Ruta en el bucket facturas-emitidas del PDF tal como se emitió. Una vez fijada no cambia (trigger proteger_factura_emitida).';

-- Bucket privado: el frontend descarga con la sesión del equipo. Sin UPDATE ni DELETE para
-- authenticated: un PDF emitido no se sobrescribe ni se borra desde el CRM.
insert into storage.buckets (id, name, public)
values ('facturas-emitidas', 'facturas-emitidas', false)
on conflict (id) do update set public = false;

drop policy if exists "facturas_emitidas_select_auth" on storage.objects;
create policy "facturas_emitidas_select_auth" on storage.objects
  for select to authenticated using (bucket_id = 'facturas-emitidas' and public.es_miembro_equipo());

drop policy if exists "facturas_emitidas_insert_auth" on storage.objects;
create policy "facturas_emitidas_insert_auth" on storage.objects
  for insert to authenticated with check (bucket_id = 'facturas-emitidas' and public.es_miembro_equipo());

-- Misma función de 20261001110442_integridad_facturas_y_libro.sql + la ruta del PDF congelado: una vez
-- guardada no se puede cambiar ni vaciar.
create or replace function public.proteger_factura_emitida()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.numero is not null and (
       new.numero is distinct from old.numero
    or new.tipo is distinct from old.tipo
    or new.fecha_factura is distinct from old.fecha_factura
    or new.lineas is distinct from old.lineas
    or new.tipo_iva is distinct from old.tipo_iva
    or new.pais is distinct from old.pais
    or new.estructura_anterior is distinct from old.estructura_anterior
    or new.factura_original_id is distinct from old.factura_original_id
    or new.fraccion_tva_exigible is distinct from old.fraccion_tva_exigible
  ) then
    raise exception 'La factura % ya está emitida: no se pueden cambiar importes, fechas, IVA, país ni tipo. Corrígela con una factura rectificativa.', old.numero;
  end if;
  if old.pdf_congelado_path is not null and new.pdf_congelado_path is distinct from old.pdf_congelado_path then
    raise exception 'El PDF emitido de la factura % ya está guardado y no se puede sustituir.', old.numero;
  end if;
  return new;
end;
$$;
