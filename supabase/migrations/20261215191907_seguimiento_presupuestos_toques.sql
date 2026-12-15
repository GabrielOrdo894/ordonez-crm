-- Seguimiento automático de presupuestos sin respuesta (2026-12-15, aprobado por Gabriel).
-- Cada mañana (08:30 París, timer `crm-seguimiento-presupuestos` del VPS) se llama a
-- `preparar_seguimiento_presupuestos()`: detecta los presupuestos enviados (Pendiente, no orientativos)
-- sin respuesta del cliente desde el envío y, a los 3, 10 y 25 días, deja un BORRADOR de recordatorio
-- en el idioma del presupuesto (es/fr). Nunca envía nada: el borrador queda en
-- `presupuestos.mensaje_seguimiento_generado` (se ve en Solicitudes · Seguimiento, con copiar y
-- «Marcar como enviado») y en esta tabla. Máximo 3 toques por presupuesto (unique presupuesto+toque).
-- Se respetan `seguimiento_concluido`, el nuevo `seguimiento_no_insistir` y cualquier respuesta del cliente.
-- Los textos son plantillas fijas (sin IA: no cuesta dinero).

alter table public.presupuestos
  add column if not exists seguimiento_no_insistir boolean not null default false;
comment on column public.presupuestos.seguimiento_no_insistir is
  'Si es true no se preparan más recordatorios de seguimiento para este presupuesto.';

create table if not exists public.presupuesto_seguimiento_toques (
  id uuid primary key default gen_random_uuid(),
  presupuesto_id uuid not null references public.presupuestos(id) on delete cascade,
  toque smallint not null check (toque between 1 and 3),
  dias_desde_envio integer not null,
  fecha_envio_presupuesto date not null,
  idioma text not null check (idioma in ('es', 'fr')),
  asunto text not null,
  cuerpo text not null,
  estado text not null default 'borrador' check (estado in ('borrador', 'enviado', 'sustituido', 'descartado')),
  estado_en timestamptz,
  created_at timestamptz not null default now(),
  unique (presupuesto_id, toque)
);
create index if not exists presupuesto_seguimiento_toques_estado_idx
  on public.presupuesto_seguimiento_toques (estado, created_at);
alter table public.presupuesto_seguimiento_toques enable row level security;
drop policy if exists "acceso equipo autenticado" on public.presupuesto_seguimiento_toques;
create policy "acceso equipo autenticado" on public.presupuesto_seguimiento_toques
  for all to authenticated using (es_miembro_equipo()) with check (es_miembro_equipo());
comment on table public.presupuesto_seguimiento_toques is
  'Borradores de recordatorio (toques 1-3 a los 3/10/25 días) de presupuestos sin respuesta. Nunca se envían solos.';

create or replace function public.preparar_seguimiento_presupuestos(p_hoy date default null)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_hoy date := coalesce(p_hoy, (now() at time zone 'Europe/Paris')::date);
  v_marcados integer;
  v_nuevos jsonb;
  v_pendientes jsonb;
  r record;
  v_fr boolean;
  v_nombre text;
  v_tit text;
  v_fecha text;
  v_valido boolean;
  v_asunto text;
  v_cuerpo text;
  v_firma_es constant text := E'\n\nUn saludo,\nGabriel Ordoñez\nReformas Ordoñez';
  v_firma_fr constant text := E'\n\nBien cordialement,\nGabriel Ordoñez\nReformas Ordoñez';
begin
  -- 1. Borradores que Gabriel ya marcó como enviados en el CRM («Marcar como enviado»).
  update presupuesto_seguimiento_toques t
     set estado = 'enviado', estado_en = p.mensaje_seguimiento_enviado_en
    from presupuestos p
   where p.id = t.presupuesto_id and t.estado = 'borrador'
     and p.mensaje_seguimiento_enviado_en >= t.created_at;
  get diagnostics v_marcados = row_count;

  v_nuevos := '[]'::jsonb;
  for r in
    with env as (
      select presupuesto_id, max((created_at at time zone 'Europe/Paris')::date) d
        from funnel_eventos where etapa = 'presupuesto_enviado' and presupuesto_id is not null group by 1
    ), base as (
      select p.*, greatest(env.d, p.fecha_emision) as envio
        from presupuestos p left join env on env.presupuesto_id = p.id
       where p.estado = 'Pendiente' and coalesce(p.tipo, '') <> 'orientativo' and p.eliminado_en is null
         and not coalesce(p.seguimiento_concluido, false) and not p.seguimiento_no_insistir
    ), calc as (
      select b.*, v_hoy - b.envio as dias,
             case when v_hoy - b.envio >= 25 then 3 when v_hoy - b.envio >= 10 then 2 when v_hoy - b.envio >= 3 then 1 else 0 end as etapa,
             -- un recordatorio enviado a mano desde el CRM cuenta como el toque de su etapa
             case when b.mensaje_seguimiento_enviado_en is null
                    or (b.mensaje_seguimiento_enviado_en at time zone 'Europe/Paris')::date < b.envio then 0
                  when (b.mensaje_seguimiento_enviado_en at time zone 'Europe/Paris')::date - b.envio >= 25 then 3
                  when (b.mensaje_seguimiento_enviado_en at time zone 'Europe/Paris')::date - b.envio >= 10 then 2
                  else 1 end as etapa_manual,
             coalesce((select max(t.toque) from presupuesto_seguimiento_toques t where t.presupuesto_id = b.id), 0) as hechos
        from base b
       where b.envio is not null
         and (b.ultima_respuesta_cliente_fecha is null
              or (b.ultima_respuesta_cliente_fecha at time zone 'Europe/Paris')::date < b.envio)
    )
    select * from calc
     where etapa > 0 and etapa > hechos and etapa > etapa_manual
       and dias <= 45  -- no reabrir presupuestos olvidados hace meses
     order by dias desc
  loop
    v_fr := lower(coalesce(r.idioma, '')) like 'fr%';
    v_nombre := nullif(btrim(coalesce(r.cliente_nombre, '')), '');
    v_tit := nullif(btrim(coalesce(r.titulo, '')), '');
    v_fecha := to_char(r.envio, 'DD/MM/YYYY');
    v_valido := r.fecha_validez is not null and r.fecha_validez >= v_hoy;

    if v_fr then
      v_tit := case when v_tit is null then '' else ' (« ' || v_tit || ' »)' end;
      v_cuerpo := 'Bonjour' || coalesce(' ' || v_nombre, '') || E',\n\n';
      if r.etapa = 1 then
        v_asunto := 'Devis ' || r.numero || ' – des questions ?';
        v_cuerpo := v_cuerpo || 'Je me permets de revenir vers vous au sujet du devis ' || r.numero || v_tit
          || ' envoyé le ' || v_fecha || '. Avez-vous pu le consulter ? Si vous avez la moindre question ou souhaitez '
          || 'ajuster un poste, n''hésitez pas à me le dire.' || v_firma_fr;
      elsif r.etapa = 2 then
        v_asunto := 'Devis ' || r.numero || ' – nous restons à votre disposition';
        v_cuerpo := v_cuerpo || 'Je reviens vers vous concernant le devis ' || r.numero || v_tit || '. '
          || case when v_valido then 'Il reste valable jusqu''au ' || to_char(r.fecha_validez, 'DD/MM/YYYY') || '. ' else '' end
          || 'S''il vous convient, nous pouvons vous réserver une date dans notre planning ; et si vous souhaitez '
          || 'modifier quelque chose, nous l''adaptons volontiers.' || v_firma_fr;
      else
        v_asunto := 'Devis ' || r.numero;
        v_cuerpo := v_cuerpo || 'Je ne souhaite pas vous importuner : je voulais simplement savoir si votre projet est '
          || 'toujours d''actualité. '
          || case when v_valido then 'Le devis ' || r.numero || ' reste valable jusqu''au ' || to_char(r.fecha_validez, 'DD/MM/YYYY') || '.'
                  else 'Le devis ' || r.numero || ' n''est plus valable, mais je peux le mettre à jour rapidement si besoin.' end
          || ' Et si vous avez décidé de ne pas donner suite, un simple mot de votre part me suffit pour clore le dossier.'
          || v_firma_fr;
      end if;
    else
      v_tit := case when v_tit is null then '' else ' («' || v_tit || '»)' end;
      v_cuerpo := 'Hola' || coalesce(' ' || v_nombre, '') || E':\n\n';
      if r.etapa = 1 then
        v_asunto := 'Presupuesto ' || r.numero || ' – ¿alguna duda?';
        v_cuerpo := v_cuerpo || 'Le escribo para saber si ha podido revisar el presupuesto ' || r.numero || v_tit
          || ' que le enviamos el ' || v_fecha || '. Si tiene cualquier duda o quiere ajustar alguna partida, '
          || 'dígamelo y lo vemos sin problema.' || v_firma_es;
      elsif r.etapa = 2 then
        v_asunto := 'Presupuesto ' || r.numero || ' – seguimos a su disposición';
        v_cuerpo := v_cuerpo || 'Le escribo de nuevo por el presupuesto ' || r.numero || v_tit || '. '
          || case when v_valido then 'Sigue siendo válido hasta el ' || to_char(r.fecha_validez, 'DD/MM/YYYY') || '. ' else '' end
          || 'Si le encaja, podemos reservarle fecha en nuestra planificación; y si prefiere cambiar algo, lo adaptamos.'
          || v_firma_es;
      else
        v_asunto := 'Presupuesto ' || r.numero;
        v_cuerpo := v_cuerpo || 'No quiero insistir más: solo quería saber si el proyecto sigue en pie. '
          || case when v_valido then 'El presupuesto ' || r.numero || ' sigue siendo válido hasta el ' || to_char(r.fecha_validez, 'DD/MM/YYYY') || '.'
                  else 'El presupuesto ' || r.numero || ' ya ha caducado, pero si sigue interesado se lo actualizo enseguida.' end
          || ' Y si ha decidido no seguir adelante, me basta con una línea para cerrarlo.' || v_firma_es;
      end if;
    end if;

    -- un borrador anterior que no llegó a enviarse queda sustituido por el nuevo
    update presupuesto_seguimiento_toques set estado = 'sustituido', estado_en = now()
     where presupuesto_id = r.id and estado = 'borrador';

    insert into presupuesto_seguimiento_toques
      (presupuesto_id, toque, dias_desde_envio, fecha_envio_presupuesto, idioma, asunto, cuerpo)
    values (r.id, r.etapa, r.dias, r.envio, case when v_fr then 'fr' else 'es' end, v_asunto, v_cuerpo)
    on conflict (presupuesto_id, toque) do nothing;

    -- el borrador se ve en la ficha de seguimiento del CRM (mismo formato que generar-mensaje-ia)
    update presupuestos
       set mensaje_seguimiento_generado = jsonb_build_object(
             'asunto', v_asunto, 'cuerpo', v_cuerpo, 'origen', 'auto-seguimiento',
             'avisos', jsonb_build_array(
               'Borrador automático: recordatorio ' || r.etapa || ' de 3 (' || r.dias || ' días sin respuesta). Revísalo antes de enviarlo.'
               ) || case when r.cliente_email is null then jsonb_build_array('El presupuesto no tiene email del cliente.') else '[]'::jsonb end
           )::text
     where id = r.id
       -- no pisa un borrador hecho con la IA que aún no se ha enviado
       and (mensaje_seguimiento_generado is null or coalesce(mensaje_seguimiento_enviado, false)
            or mensaje_seguimiento_generado like '%auto-seguimiento%');

    insert into presupuesto_registro (presupuesto_id, fecha, tipo, titulo, detalle, autor, datos)
    values (r.id, v_hoy, 'nota', 'Borrador de recordatorio ' || r.etapa || '/3 preparado',
            r.dias || ' días sin respuesta desde el envío (' || v_fecha || '). Pendiente de revisar y enviar a mano.',
            'Sistema (seguimiento automático)', jsonb_build_object('toque', r.etapa, 'idioma', case when v_fr then 'fr' else 'es' end));

    v_nuevos := v_nuevos || jsonb_build_object(
      'numero', r.numero, 'cliente', coalesce(v_nombre, '—'), 'idioma', case when v_fr then 'fr' else 'es' end,
      'toque', r.etapa, 'dias', r.dias, 'email', r.cliente_email is not null);
  end loop;

  -- borradores de días anteriores que siguen sin enviar (y el presupuesto sigue abierto)
  select coalesce(jsonb_agg(jsonb_build_object('numero', p.numero, 'cliente', coalesce(p.cliente_nombre, '—'),
           'toque', t.toque, 'desde', to_char(t.created_at at time zone 'Europe/Paris', 'DD/MM')) order by t.created_at), '[]'::jsonb)
    into v_pendientes
    from presupuesto_seguimiento_toques t join presupuestos p on p.id = t.presupuesto_id
   where t.estado = 'borrador' and (t.created_at at time zone 'Europe/Paris')::date < v_hoy
     and p.estado = 'Pendiente' and p.eliminado_en is null
     and not coalesce(p.seguimiento_concluido, false) and not p.seguimiento_no_insistir;

  return jsonb_build_object('hoy', v_hoy, 'nuevos', v_nuevos, 'pendientes', v_pendientes, 'marcados_enviados', v_marcados);
end;
$$;

revoke all on function public.preparar_seguimiento_presupuestos(date) from public, anon;
grant execute on function public.preparar_seguimiento_presupuestos(date) to authenticated, service_role;
comment on function public.preparar_seguimiento_presupuestos(date) is
  'Prepara borradores de recordatorio (3/10/25 días, máx. 3) de presupuestos sin respuesta. No envía nada. La llama el VPS a las 08:30.';
