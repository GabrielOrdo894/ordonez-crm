-- Calendario fiscal (2026-12-10): aviso por email 7 días antes (una sola vez por échéance) y generación
-- idempotente del año siguiente.

-- Cuándo salió el email de avisos-fiscales para esta échéance (NULL = todavía no).
alter table public.echeances_fiscales add column if not exists aviso_enviado_en timestamptz;
comment on column public.echeances_fiscales.aviso_enviado_en is
  'Fecha del email de aviso de vencimiento (Edge Function avisos-fiscales). Solo se envía una vez.';
comment on column public.echeances_fiscales.importe_estimado is
  'Importe ESTIMADO por el CRM (CA3 desde el libro o lo declarado, acomptes/solde IS, CFE, cotisations). No es el oficial.';

-- Una échéance por tipo y fecha: generar dos veces el mismo año (a mano y la generación automática al
-- abrir Fiscalidad, o desde dos pestañas) no duplica nada (upsert con ignoreDuplicates).
alter table public.echeances_fiscales
  add constraint echeances_fiscales_tipo_fecha_key unique (tipo, fecha_limite);
