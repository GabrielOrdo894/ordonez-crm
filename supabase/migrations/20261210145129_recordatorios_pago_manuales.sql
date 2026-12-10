-- Recordatorios de pago manuales registrados (2026-12-10, aprobado por Gabriel). RecordatorioPagoModal
-- abría WhatsApp o el correo sin dejar rastro: no se veía en la ficha de la factura y el recordatorio
-- automático podía salir el mismo día. Ahora cada recordatorio manual queda en recordatorios_pago con
-- origen = 'manual' (estado 'enviado', sin paso), y recordatorio-pago-automatico no envía ni programa
-- nada el día en que hubo uno manual.
alter table public.recordatorios_pago add column if not exists origen text not null default 'automatico';
alter table public.recordatorios_pago add column if not exists canal text;
alter table public.recordatorios_pago add column if not exists creado_por text;

alter table public.recordatorios_pago drop constraint if exists recordatorios_pago_origen_check;
alter table public.recordatorios_pago add constraint recordatorios_pago_origen_check
  check (origen in ('automatico', 'manual'));
alter table public.recordatorios_pago drop constraint if exists recordatorios_pago_canal_check;
alter table public.recordatorios_pago add constraint recordatorios_pago_canal_check
  check (canal is null or canal in ('email', 'whatsapp', 'email_whatsapp'));

-- Los manuales no tienen paso; los automáticos siguen con su paso 1-3 y uno por factura y paso.
alter table public.recordatorios_pago alter column paso drop not null;
alter table public.recordatorios_pago drop constraint if exists recordatorios_pago_paso_origen_check;
alter table public.recordatorios_pago add constraint recordatorios_pago_paso_origen_check
  check ((origen = 'automatico' and paso is not null) or (origen = 'manual' and paso is null));
alter table public.recordatorios_pago drop constraint if exists recordatorios_pago_factura_id_paso_key;
create unique index if not exists recordatorios_pago_factura_paso_automatico_key
  on public.recordatorios_pago (factura_id, paso) where origen = 'automatico';
create index if not exists recordatorios_pago_factura_idx on public.recordatorios_pago (factura_id);

comment on column public.recordatorios_pago.origen is
  'automatico: programado por recordatorio-pago-automatico (pasos 1-3). manual: registrado desde «Recordar pago» en el CRM.';
