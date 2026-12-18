-- 2026-12-18: recordatorio mensual de gastos para Santiago (Edge Function recordatorio-gastos-mes).
-- Una fila por mes: el token del botón «Ya lo he registrado» y si ya lo pulsó (deja de insistir).
create table if not exists public.recordatorio_gastos_mes (
  periodo text primary key check (periodo ~ '^\d{4}-\d{2}$'),
  token uuid not null unique default gen_random_uuid(),
  registrado_en timestamptz,
  avisos_enviados integer not null default 0,
  ultimo_aviso_en timestamptz,
  ultimo_nivel integer,
  created_at timestamptz not null default now()
);

alter table public.recordatorio_gastos_mes enable row level security;

create policy recordatorio_gastos_mes_equipo on public.recordatorio_gastos_mes
  for all to authenticated
  using (public.es_miembro_equipo())
  with check (public.es_miembro_equipo());

-- El comando vive en cron.job, como las demás tareas del CRM, pero lo lanza el VPS a las 09:00 de París
-- (/opt/tareas/tarea-crm.sh recordatorio-gastos-mes, timer tarea-crm-recordatorio-gastos-mes.timer).
-- En pg_cron queda en pausa: NO activarlo sin parar el timer del VPS o llegaría dos veces.
select cron.schedule(
  'recordatorio-gastos-mes',
  '0 8 * * *',
  $$
  select net.http_post(
    url := 'https://mhbicdrquinlwhasrvgo.supabase.co/functions/v1/recordatorio-gastos-mes',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
select cron.alter_job(jobid, active := false) from cron.job where jobname = 'recordatorio-gastos-mes';
