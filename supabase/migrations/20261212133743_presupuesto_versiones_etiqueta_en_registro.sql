-- Versiones de presupuesto, ajuste (2026-12-12): las entradas «version» del registro guardan también
-- datos.version = la etiqueta sin la «V» (2.2), que es lo que leía la ficha anterior; sin él, la V2.2 de
-- P-2026-0115 salía como «V4». Además el sobre de Documenso de la versión en curso se copia a su versión
-- (la Edge Function anterior solo lo guardaba en la fila del presupuesto).
create or replace function public.numero_etiqueta_version(p_etiqueta text)
returns jsonb language sql immutable set search_path = public as $$
  select case when p_etiqueta ~ '^V\d+(\.\d+)?$' then to_jsonb(substring(p_etiqueta from 2)::numeric) else 'null'::jsonb end;
$$;

create or replace function public.congelar_version_presupuesto(
  p_presupuesto uuid, p_etiqueta text, p_motivo text, p_autor text,
  p_cambios jsonb default null, p_contenido jsonb default null)
returns uuid language plpgsql set search_path = public as $$
declare
  p public.presupuestos%rowtype;
  c jsonb;
  v_etiqueta text;
  v_orden int;
  v_id uuid;
  v_ht numeric;
  v_ttc numeric;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
begin
  select * into p from public.presupuestos where id = p_presupuesto for update;
  if not found then raise exception 'Presupuesto no encontrado'; end if;
  v_etiqueta := coalesce(nullif(btrim(coalesce(p_etiqueta, '')), ''), public.siguiente_etiqueta_version(p_presupuesto));
  if exists (select 1 from public.presupuesto_versiones where presupuesto_id = p_presupuesto and etiqueta = v_etiqueta) then
    raise exception 'Este presupuesto ya tiene una %: elige otra etiqueta.', v_etiqueta;
  end if;
  select coalesce(max(orden), 0) + 1 into v_orden from public.presupuesto_versiones where presupuesto_id = p_presupuesto;
  c := coalesce(p_contenido, to_jsonb(p));
  select t.total_ht, t.total_ttc into v_ht, v_ttc from public.totales_lineas_presupuesto(c->'lineas') t;

  insert into public.presupuesto_versiones (
    presupuesto_id, orden, etiqueta, motivo, autor, origen, lineas, plan_pago, nota, traduccion, formato, titulo,
    tipo_iva, terminos_condiciones, condiciones_pago, portada_foto_url, fecha_emision, fecha_validez, total_ht, total_ttc)
  values (
    p_presupuesto, v_orden, v_etiqueta, v_motivo, p_autor,
    case when coalesce(p_autor, '') ilike 'claude%' then 'claude' else 'crm' end,
    coalesce(nullif(c->'lineas', 'null'::jsonb), '[]'::jsonb), coalesce(nullif(c->'plan_pago', 'null'::jsonb), '[]'::jsonb),
    c->>'nota', nullif(c->'traduccion', 'null'::jsonb), c->>'formato', c->>'titulo', c->>'tipo_iva',
    c->>'terminos_condiciones', nullif(c->'condiciones_pago', 'null'::jsonb), c->>'portada_foto_url',
    (c->>'fecha_emision')::date, (c->>'fecha_validez')::date, v_ht, v_ttc)
  returning id into v_id;

  if p_contenido is null then
    update public.presupuestos set version_id = v_id where id = p_presupuesto;
  end if;

  insert into public.presupuesto_registro (presupuesto_id, fecha, tipo, titulo, detalle, autor, datos)
  values (
    p_presupuesto, (now() at time zone 'Europe/Paris')::date, 'version',
    case when p_contenido is null then v_etiqueta else v_etiqueta || ' (propuesta)' end || coalesce(': ' || v_motivo, ''),
    null, p_autor,
    jsonb_strip_nulls(jsonb_build_object('version_id', v_id, 'etiqueta', v_etiqueta,
      'version', public.numero_etiqueta_version(v_etiqueta), 'total_ttc', v_ttc,
      'cambios', coalesce(p_cambios, '[]'::jsonb))));
  return v_id;
end;
$$;

-- Entradas ya escritas sin datos.version (la V2.2 de Rouquette).
update public.presupuesto_registro
set datos = datos || jsonb_build_object('version', public.numero_etiqueta_version(datos->>'etiqueta'))
where tipo = 'version' and datos ? 'etiqueta' and not (datos ? 'version')
  and public.numero_etiqueta_version(datos->>'etiqueta') <> 'null'::jsonb;

-- Sobre de la versión en curso que solo quedó en la fila del presupuesto.
update public.presupuesto_versiones v
set documenso_envelope_id = p.documenso_envelope_id, documenso_signing_url = p.documenso_signing_url
from public.presupuestos p
where p.version_id = v.id and p.documenso_envelope_id is not null
  and v.documenso_envelope_id is distinct from p.documenso_envelope_id
  and p.version_aceptada_id is distinct from v.id;
