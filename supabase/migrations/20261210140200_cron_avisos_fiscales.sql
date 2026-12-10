-- Cron diario de la Edge Function avisos-fiscales (2026-12-10): email a reformasordonezeus@gmail.com 7
-- días antes de cada échéance fiscal no hecha, una vez por échéance. 06:15 UTC (07:15/08:15 en Francia).
select cron.schedule(
  'avisos-fiscales-diario',
  '15 6 * * *',
  $$
  select net.http_post(
    url := 'https://mhbicdrquinlwhasrvgo.supabase.co/functions/v1/avisos-fiscales',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
      'Content-Type', 'application/json'
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
  $$
);
