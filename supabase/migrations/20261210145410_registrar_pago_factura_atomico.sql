-- Pago + asiento en una sola transacción — 2026-12-10 (petición de Gabriel).
-- Hasta ahora src/lib/pagosFactura.ts insertaba el pago y después su asiento en dos llamadas; si el
-- asiento fallaba, anulaba el pago a mano (y si eso también fallaba quedaba un cobro sin asiento).
-- Con esta función las dos cosas se guardan juntas o ninguna. Los asientos los sigue calculando el
-- cliente (construirAsientosFacturaCobro, con tests); aquí solo se insertan con el id del pago nuevo.
-- SECURITY INVOKER: aplican igual RLS (es_miembro_equipo), el bloqueo de periodo y la inalterabilidad.
-- No se ha hecho lo mismo con la emisión de facturas: el número lo asigna un trigger en el INSERT y el
-- concepto del asiento lo lleva, y se crean desde la pantalla de facturas y desde acompte-automatico.
create or replace function public.registrar_pago_factura(
  p_factura_id uuid,
  p_fecha date,
  p_monto numeric,
  p_creado_por text,
  p_asientos jsonb default '[]'::jsonb
)
returns public.pagos_factura
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_pago public.pagos_factura;
  v_debe numeric;
  v_haber numeric;
begin
  if jsonb_typeof(p_asientos) <> 'array' then
    raise exception 'p_asientos tiene que ser una lista de apuntes.';
  end if;
  select coalesce(sum((a ->> 'debe')::numeric), 0), coalesce(sum((a ->> 'haber')::numeric), 0)
    into v_debe, v_haber
    from jsonb_array_elements(p_asientos) a;
  if v_debe <> v_haber then
    raise exception 'El asiento del cobro no cuadra (debe %, haber %).', v_debe, v_haber;
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_asientos) a
    where (a ->> 'documento_id')::uuid is distinct from p_factura_id or a ->> 'tipo_evento' is distinct from 'cobro'
  ) then
    raise exception 'Los apuntes no son del cobro de esta factura.';
  end if;

  insert into public.pagos_factura (factura_id, fecha, monto, creado_por)
  values (p_factura_id, p_fecha, p_monto, p_creado_por)
  returning * into v_pago;

  insert into public.asientos_contables (fecha, cuenta, debe, haber, concepto, documento_tipo, documento_id, tipo_evento, pago_id)
  select (a ->> 'fecha')::date,
         a ->> 'cuenta',
         (a ->> 'debe')::numeric,
         (a ->> 'haber')::numeric,
         a ->> 'concepto',
         a ->> 'documento_tipo',
         p_factura_id,
         'cobro',
         v_pago.id
  from jsonb_array_elements(p_asientos) a;

  return v_pago;
end;
$$;

revoke execute on function public.registrar_pago_factura(uuid, date, numeric, text, jsonb) from public, anon;
grant execute on function public.registrar_pago_factura(uuid, date, numeric, text, jsonb) to authenticated;
