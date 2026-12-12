-- Versiones de presupuesto (2026-12-12, plan aprobado por Gabriel). Cada versión guarda congelado el contenido que
-- ve o firma el cliente (líneas, plan de pago, nota, traducción, formato, título, IVA, T&C, condiciones de pago,
-- portada y fechas). La fila de `presupuestos` sigue siendo la «versión en curso» (facturas, acomptes, PDF y
-- traducción leen de ella); `version_id` apunta a la versión que tiene ahora y `version_aceptada_id` a la que
-- aceptó el cliente. Después de aceptar, una versión nueva se guarda aquí como propuesta y no toca la fila viva
-- hasta que el cliente la acepta (firma por Documenso o «Marcar Vx como aceptada»).
create table if not exists public.presupuesto_versiones (
  id uuid primary key default gen_random_uuid(),
  presupuesto_id uuid not null references public.presupuestos(id) on delete cascade,
  orden int not null,
  etiqueta text not null,
  motivo text,
  autor text,
  origen text not null default 'crm' check (origen in ('crm', 'claude', 'reconstruida')),
  lineas jsonb not null default '[]'::jsonb,
  plan_pago jsonb not null default '[]'::jsonb,
  nota text,
  traduccion jsonb,
  formato text,
  titulo text,
  tipo_iva text,
  terminos_condiciones text,
  condiciones_pago jsonb,
  portada_foto_url text,
  fecha_emision date,
  fecha_validez date,
  total_ht numeric not null default 0,
  total_ttc numeric not null default 0,
  documenso_envelope_id text,
  documenso_signing_url text,
  created_at timestamptz not null default now(),
  unique (presupuesto_id, orden),
  unique (presupuesto_id, etiqueta)
);
create index if not exists presupuesto_versiones_envelope_idx
  on public.presupuesto_versiones (documenso_envelope_id) where documenso_envelope_id is not null;
comment on table public.presupuesto_versiones is
  'Versiones congeladas de cada presupuesto. La fila de presupuestos es la versión en curso (version_id); version_aceptada_id es la que aceptó el cliente y su contenido no se puede cambiar.';

alter table public.presupuesto_versiones enable row level security;
drop policy if exists "equipo lee versiones" on public.presupuesto_versiones;
create policy "equipo lee versiones" on public.presupuesto_versiones
  for select to authenticated using (es_miembro_equipo());
drop policy if exists "equipo crea versiones" on public.presupuesto_versiones;
create policy "equipo crea versiones" on public.presupuesto_versiones
  for insert to authenticated with check (es_miembro_equipo());
drop policy if exists "equipo actualiza versiones" on public.presupuesto_versiones;
create policy "equipo actualiza versiones" on public.presupuesto_versiones
  for update to authenticated using (es_miembro_equipo()) with check (es_miembro_equipo());
-- Sin política de delete a propósito: una versión no se borra (solo con el presupuesto, por cascade).

alter table public.presupuestos
  add column if not exists version_id uuid references public.presupuesto_versiones(id) on delete set null,
  add column if not exists version_aceptada_id uuid references public.presupuesto_versiones(id) on delete set null;
comment on column public.presupuestos.version_id is 'Versión (presupuesto_versiones) que corresponde a la fila en curso.';
comment on column public.presupuestos.version_aceptada_id is 'Versión que aceptó el cliente (firma o aceptación manual). Inmutable.';

-- Suma de los totales de las líneas (mismo criterio que calcularTotales del frontend).
create or replace function public.totales_lineas_presupuesto(p_lineas jsonb, out total_ht numeric, out total_ttc numeric)
language sql immutable set search_path = public as $$
  select coalesce(sum((l->>'total_sin_iva')::numeric), 0), coalesce(sum((l->>'total_con_iva')::numeric), 0)
  from jsonb_array_elements(case when jsonb_typeof(p_lineas) = 'array' then p_lineas else '[]'::jsonb end) l;
$$;

-- Siguiente etiqueta entera libre: V1, V2… (después de V2.1 viene V3).
create or replace function public.siguiente_etiqueta_version(p_presupuesto uuid)
returns text language sql stable set search_path = public as $$
  select 'V' || (coalesce(max((substring(etiqueta from '^V(\d+)'))::int), 0) + 1)
  from public.presupuesto_versiones where presupuesto_id = p_presupuesto;
$$;

-- Plan de pago sin la fecha prevista de cobro (dato interno, no forma parte de lo que firma el cliente).
create or replace function public.plan_pago_sin_fechas(p_plan jsonb)
returns jsonb language sql immutable set search_path = public as $$
  select coalesce(jsonb_agg(e - 'fecha_prevista' order by o), '[]'::jsonb)
  from jsonb_array_elements(case when jsonb_typeof(p_plan) = 'array' then p_plan else '[]'::jsonb end)
    with ordinality x(e, o);
$$;

-- ¿La fila viva difiere de una versión en lo que ve o firma el cliente? (mismo criterio que difiereDeSnapshot)
create or replace function public.presupuesto_difiere_de_version(p public.presupuestos, v public.presupuesto_versiones)
returns boolean language sql immutable set search_path = public as $$
  select row(
      coalesce(p.lineas, '[]'::jsonb), coalesce(p.tipo_iva, ''), public.plan_pago_sin_fechas(p.plan_pago),
      coalesce(nullif(p.nota, ''), ''), coalesce(nullif(p.titulo, ''), ''),
      coalesce(nullif(p.terminos_condiciones, ''), ''), coalesce(p.condiciones_pago, 'null'::jsonb))
    is distinct from row(
      coalesce(v.lineas, '[]'::jsonb), coalesce(v.tipo_iva, ''), public.plan_pago_sin_fechas(v.plan_pago),
      coalesce(nullif(v.nota, ''), ''), coalesce(nullif(v.titulo, ''), ''),
      coalesce(nullif(v.terminos_condiciones, ''), ''), coalesce(v.condiciones_pago, 'null'::jsonb));
$$;

-- Protección: el contenido de la versión aceptada por el cliente no se cambia (la traducción interna sí, no es
-- parte del contrato). Para cambiar algo después de aceptar se guarda una versión nueva como propuesta.
create or replace function public.presupuesto_versiones_inmutable()
returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from public.presupuestos where id = old.presupuesto_id and version_aceptada_id = old.id)
     and row(new.presupuesto_id, new.orden, new.lineas, new.plan_pago, new.nota, new.formato, new.titulo, new.tipo_iva,
             new.terminos_condiciones, new.condiciones_pago, new.portada_foto_url, new.fecha_emision,
             new.fecha_validez, new.total_ht, new.total_ttc)
       is distinct from
         row(old.presupuesto_id, old.orden, old.lineas, old.plan_pago, old.nota, old.formato, old.titulo, old.tipo_iva,
             old.terminos_condiciones, old.condiciones_pago, old.portada_foto_url, old.fecha_emision,
             old.fecha_validez, old.total_ht, old.total_ttc)
  then
    raise exception 'La % es la versión que aceptó el cliente: su contenido no se puede cambiar. Guarda los cambios como una versión nueva (propuesta).', old.etiqueta;
  end if;
  return new;
end;
$$;
drop trigger if exists presupuesto_versiones_inmutable on public.presupuesto_versiones;
create trigger presupuesto_versiones_inmutable before update on public.presupuesto_versiones
  for each row execute function public.presupuesto_versiones_inmutable();

-- Congela una versión. Sin p_contenido copia la fila viva y la deja como versión en curso (version_id). Con
-- p_contenido (snapshot jsonb) guarda una PROPUESTA posterior a la aceptación sin tocar la fila viva.
-- Añade la entrada «version» al registro con datos.version_id y datos.etiqueta.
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
    jsonb_build_object('version_id', v_id, 'etiqueta', v_etiqueta, 'total_ttc', v_ttc,
                       'cambios', coalesce(p_cambios, '[]'::jsonb)));
  return v_id;
end;
$$;

-- Vuelve a una versión anterior (solo antes de aceptar): congela antes la fila viva si difiere de su versión,
-- copia el contenido y renueva las fechas (hoy + 15 días de validez).
create or replace function public.restaurar_version_presupuesto(p_version uuid, p_autor text)
returns uuid language plpgsql set search_path = public as $$
declare
  v public.presupuesto_versiones%rowtype;
  p public.presupuestos%rowtype;
  actual public.presupuesto_versiones%rowtype;
  hoy date := (now() at time zone 'Europe/Paris')::date;
  v_guardada text := null;
begin
  select * into v from public.presupuesto_versiones where id = p_version;
  if not found then raise exception 'Versión no encontrada'; end if;
  select * into p from public.presupuestos where id = v.presupuesto_id for update;
  if p.eliminado_en is not null then raise exception 'El presupuesto está en la papelera'; end if;
  if p.estado = 'Aceptado' then
    raise exception 'El presupuesto ya está aceptado: no se puede volver a otra versión. Guarda los cambios como una versión nueva (propuesta).';
  end if;
  if exists (select 1 from public.facturas f where f.presupuesto_id = p.id and f.tipo = 'normal' and f.eliminado_en is null) then
    raise exception 'Este presupuesto ya tiene factura final: no se puede volver a otra versión.';
  end if;
  if p.version_id = v.id then raise exception 'La % ya es la versión en curso.', v.etiqueta; end if;

  select * into actual from public.presupuesto_versiones where id = p.version_id;
  if actual.id is null or public.presupuesto_difiere_de_version(p, actual) then
    v_guardada := public.siguiente_etiqueta_version(p.id);
    perform public.congelar_version_presupuesto(
      p.id, v_guardada, 'Cambios sin versionar guardados antes de volver a la ' || v.etiqueta, p_autor, null, null);
  end if;

  update public.presupuestos set
    lineas = v.lineas, plan_pago = v.plan_pago, nota = v.nota, traduccion = v.traduccion, formato = v.formato,
    titulo = v.titulo, tipo_iva = v.tipo_iva, terminos_condiciones = v.terminos_condiciones,
    condiciones_pago = v.condiciones_pago, portada_foto_url = v.portada_foto_url,
    fecha_emision = hoy, fecha_validez = hoy + 15, version_id = v.id
  where id = p.id;

  insert into public.presupuesto_registro (presupuesto_id, fecha, tipo, titulo, detalle, autor, datos)
  values (p.id, hoy, 'version', 'Se vuelve a la ' || v.etiqueta || ' como versión en curso',
          case when v_guardada is not null then 'Los cambios que no tenían versión se guardaron antes como ' || v_guardada || '.' end,
          p_autor, jsonb_build_object('version_id', v.id, 'etiqueta', v.etiqueta, 'total_ttc', v.total_ttc, 'restaurada', true));
  return v.id;
end;
$$;

-- Marca la versión aceptada. Sin p_version ni p_envelope (o si el sobre es el de la versión en curso) acepta la
-- versión en curso y la sincroniza con la fila viva. Con una propuesta (p_version, o el sobre firmado de una
-- propuesta) la promueve: copia su contenido a la fila viva. No cambia el estado (eso lo hace quien llama), así
-- que el acompte automático no vuelve a saltar.
create or replace function public.marcar_version_aceptada(p_presupuesto uuid, p_envelope text default null, p_version uuid default null)
returns uuid language plpgsql set search_path = public as $$
declare
  p public.presupuestos%rowtype;
  v public.presupuesto_versiones%rowtype;
  anterior public.presupuesto_versiones%rowtype;
  v_id uuid;
  promueve boolean := false;
  detalle text := null;
begin
  select * into p from public.presupuestos where id = p_presupuesto for update;
  if not found then raise exception 'Presupuesto no encontrado'; end if;

  if p_version is not null then
    select * into v from public.presupuesto_versiones where id = p_version and presupuesto_id = p.id;
    if v.id is null then raise exception 'La versión no es de este presupuesto'; end if;
  elsif p_envelope is not null then
    select * into v from public.presupuesto_versiones
      where presupuesto_id = p.id and documenso_envelope_id = p_envelope order by orden desc limit 1;
  end if;

  if v.id is null or v.id = p.version_id then
    if p.version_id is null then
      v_id := public.congelar_version_presupuesto(p.id, null, null, 'Sistema', null, null);
      select * into p from public.presupuestos where id = p_presupuesto;
      select * into v from public.presupuesto_versiones where id = v_id;
    else
      select * into v from public.presupuesto_versiones where id = p.version_id;
      if v.id is distinct from p.version_aceptada_id and public.presupuesto_difiere_de_version(p, v) then
        update public.presupuesto_versiones set
          lineas = p.lineas, plan_pago = coalesce(p.plan_pago, '[]'::jsonb), nota = p.nota, traduccion = p.traduccion,
          formato = p.formato, titulo = p.titulo, tipo_iva = p.tipo_iva, terminos_condiciones = p.terminos_condiciones,
          condiciones_pago = p.condiciones_pago, portada_foto_url = p.portada_foto_url,
          fecha_emision = p.fecha_emision, fecha_validez = p.fecha_validez,
          total_ht = (public.totales_lineas_presupuesto(p.lineas)).total_ht,
          total_ttc = (public.totales_lineas_presupuesto(p.lineas)).total_ttc
        where id = v.id;
      end if;
    end if;
  else
    promueve := true;
  end if;

  if promueve then
    if exists (select 1 from public.facturas f where f.presupuesto_id = p.id and f.tipo = 'normal' and f.eliminado_en is null) then
      raise exception 'Este presupuesto ya tiene factura final: no se puede aceptar otra versión.';
    end if;
    select * into anterior from public.presupuesto_versiones where id = coalesce(p.version_aceptada_id, p.version_id);
    detalle := 'Sustituye a la ' || coalesce(anterior.etiqueta, 'versión anterior') || ' como versión con la que se trabaja.';
    if p.firmado and p_envelope is null then
      detalle := detalle || ' La firma anterior (' || coalesce(p.firma_nombre, 'cliente') || ', '
        || coalesce(to_char(p.firma_fecha at time zone 'Europe/Paris', 'DD/MM/YYYY'), 's/f') || ') era de la '
        || coalesce(anterior.etiqueta, 'versión anterior') || ' y queda sustituida.';
    end if;
    update public.presupuestos set
      lineas = v.lineas, plan_pago = v.plan_pago, nota = v.nota, traduccion = v.traduccion, formato = v.formato,
      titulo = v.titulo, tipo_iva = v.tipo_iva, terminos_condiciones = v.terminos_condiciones,
      condiciones_pago = v.condiciones_pago, portada_foto_url = v.portada_foto_url,
      fecha_emision = v.fecha_emision, fecha_validez = v.fecha_validez, version_id = v.id,
      documenso_envelope_id = v.documenso_envelope_id, documenso_signing_url = v.documenso_signing_url
    where id = p.id;
    -- Aceptación manual de una propuesta: la firma electrónica guardada era de otra versión.
    if p_envelope is null then
      update public.presupuestos set firmado = false, firma_nombre = null, firma_fecha = null, firma_metodo = 'manual',
        documenso_estado = null, documenso_pdf_firmado_path = null
      where id = p.id;
    end if;
  end if;

  update public.presupuestos set version_aceptada_id = v.id where id = p.id;

  insert into public.presupuesto_registro (presupuesto_id, fecha, tipo, titulo, detalle, autor, datos)
  values (p.id, (now() at time zone 'Europe/Paris')::date, 'firma',
          v.etiqueta || ' aceptada' || case when p_envelope is not null then ' (firmada por Documenso)' else ' (marcada a mano)' end,
          detalle, case when p_envelope is not null then 'Documenso' else 'Sistema' end,
          jsonb_build_object('version_id', v.id, 'etiqueta', v.etiqueta, 'total_ttc', v.total_ttc));
  return v.id;
end;
$$;

revoke all on function public.congelar_version_presupuesto(uuid, text, text, text, jsonb, jsonb) from public, anon;
revoke all on function public.restaurar_version_presupuesto(uuid, text) from public, anon;
revoke all on function public.marcar_version_aceptada(uuid, text, uuid) from public, anon;
grant execute on function public.congelar_version_presupuesto(uuid, text, text, text, jsonb, jsonb) to authenticated, service_role;
grant execute on function public.restaurar_version_presupuesto(uuid, text) to authenticated, service_role;
grant execute on function public.marcar_version_aceptada(uuid, text, uuid) to authenticated, service_role;

-- Relleno inicial: una versión por cada presupuesto vivo, copiada de la fila actual. Etiqueta = la versión más alta
-- del registro (V2.1, V3…) o V1; orden = número de versiones del registro, para dejar sitio a las anteriores.
insert into public.presupuesto_versiones (
  presupuesto_id, orden, etiqueta, motivo, autor, origen, lineas, plan_pago, nota, traduccion, formato, titulo,
  tipo_iva, terminos_condiciones, condiciones_pago, portada_foto_url, fecha_emision, fecha_validez, total_ht, total_ttc,
  documenso_envelope_id, documenso_signing_url, created_at)
select p.id,
  greatest(1, (select count(*) from public.presupuesto_registro r where r.presupuesto_id = p.id and r.tipo = 'version'))::int,
  'V' || coalesce((select trim_scale(max((r.datos->>'version')::numeric))::text from public.presupuesto_registro r
                   where r.presupuesto_id = p.id and r.tipo = 'version' and r.datos ? 'version'), '1'),
  'Versión vigente al crear el historial de versiones', 'Sistema', 'crm',
  coalesce(p.lineas, '[]'::jsonb), coalesce(p.plan_pago, '[]'::jsonb), p.nota, p.traduccion, p.formato, p.titulo,
  p.tipo_iva, p.terminos_condiciones, p.condiciones_pago, p.portada_foto_url, p.fecha_emision, p.fecha_validez,
  (public.totales_lineas_presupuesto(p.lineas)).total_ht, (public.totales_lineas_presupuesto(p.lineas)).total_ttc,
  p.documenso_envelope_id, p.documenso_signing_url, now()
from public.presupuestos p
where p.eliminado_en is null and p.version_id is null;

update public.presupuestos p set
  version_id = v.id,
  version_aceptada_id = case when p.estado = 'Aceptado' then v.id else p.version_aceptada_id end
from public.presupuesto_versiones v
where v.presupuesto_id = p.id and p.version_id is null and p.eliminado_en is null;

-- Enlaza la entrada del registro de esa versión (las demás quedan como «solo resumen»).
update public.presupuesto_registro r set datos = r.datos || jsonb_build_object('version_id', v.id, 'etiqueta', v.etiqueta)
from public.presupuesto_versiones v
where r.presupuesto_id = v.presupuesto_id and r.tipo = 'version' and r.datos ? 'version'
  and not (r.datos ? 'version_id')
  and 'V' || trim_scale((r.datos->>'version')::numeric)::text = v.etiqueta;
