-- fiscal_config por año (2026-12-10, aprobado por Gabriel). Los baremos (PASS, tramos de IS e IR, tipos
-- TNS, PFU, CSG no deducible, umbral de dividendos) pasan a tener año; las claves de calendario (días y
-- meses de las échéances, umbral de alertas, reserva legal acumulada) se quedan con anio null y valen
-- para todos los años. Las actuales son las de 2026. Si falta el año en curso, Fiscalidad y la campana
-- avisan «faltan los baremos de 2027» en vez de calcular en silencio con los de 2026.
--
-- OJO al desplegar: el frontend nuevo hace upsert con onConflict 'clave,anio'. Aplicar esta migración y
-- publicar el CRM a la vez (el CRM viejo guarda la configuración de fechas con onConflict 'clave').

alter table public.fiscal_config add column if not exists anio integer;
comment on column public.fiscal_config.anio is
  'Año del baremo (PASS, tramos, tipos). NULL = clave de calendario válida para todos los años.';

alter table public.fiscal_config drop constraint if exists fiscal_config_clave_key;
alter table public.fiscal_config
  add constraint fiscal_config_clave_anio_key unique nulls not distinct (clave, anio);

-- pass_2026 → pass: con el año en su columna, el nombre ya no lleva año.
update public.fiscal_config set clave = 'pass' where clave = 'pass_2026';

update public.fiscal_config
set anio = 2026
where anio is null
  and (clave in ('pass', 'pfu_total', 'csg_no_deducible_pct', 'dividendes_seuil_capital', 'cfe_importe')
       or clave like 'is\_%'
       or clave like 'ir\_%'
       or (clave like 'tns\_%' and clave not like 'tns\_regularisation\_%' and clave not like 'tns\_provisional\_%'));
