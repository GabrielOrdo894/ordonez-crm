-- Factura emitida: permitir cambiar el IDIOMA del texto de sus líneas (designacion, descripcion,
-- tipo_servicio) sin tocar nada con efecto contable. Caso real: AC-2026-0023 emitida en español para
-- una obra en Francia; el banco del cliente la pide en francés (21/12/2026).
-- Sigue prohibido cambiar número de líneas, cantidades, precios, totales, referencias, unidades,
-- y todos los campos que ya protegía el trigger.
create or replace function public.proteger_factura_emitida()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if old.numero is not null then
    -- Líneas sin los campos de texto traducibles: si esto cambia, cambió algo con efecto contable.
    select coalesce(jsonb_agg(case when jsonb_typeof(e) = 'object'
                                   then e - 'designacion' - 'descripcion' - 'tipo_servicio' else e end
                              order by o), '[]'::jsonb)
      into v_old
      from jsonb_array_elements(case when jsonb_typeof(old.lineas) = 'array' then old.lineas else '[]'::jsonb end)
           with ordinality as t(e, o);
    select coalesce(jsonb_agg(case when jsonb_typeof(e) = 'object'
                                   then e - 'designacion' - 'descripcion' - 'tipo_servicio' else e end
                              order by o), '[]'::jsonb)
      into v_new
      from jsonb_array_elements(case when jsonb_typeof(new.lineas) = 'array' then new.lineas else '[]'::jsonb end)
           with ordinality as t(e, o);

    if new.numero is distinct from old.numero
    or new.tipo is distinct from old.tipo
    or new.fecha_factura is distinct from old.fecha_factura
    or jsonb_typeof(new.lineas) is distinct from jsonb_typeof(old.lineas)
    or v_new is distinct from v_old
    or new.tipo_iva is distinct from old.tipo_iva
    or new.pais is distinct from old.pais
    or new.estructura_anterior is distinct from old.estructura_anterior
    or new.factura_original_id is distinct from old.factura_original_id
    or new.fraccion_tva_exigible is distinct from old.fraccion_tva_exigible
    then
      raise exception 'La factura % ya está emitida: no se pueden cambiar importes, fechas, IVA, país ni tipo. Corrígela con una factura rectificativa.', old.numero;
    end if;
  end if;
  if old.pdf_congelado_path is not null and new.pdf_congelado_path is distinct from old.pdf_congelado_path then
    raise exception 'El PDF emitido de la factura % ya está guardado y no se puede sustituir.', old.numero;
  end if;
  return new;
end;
$function$;
