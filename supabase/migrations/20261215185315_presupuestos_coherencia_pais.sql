-- Coherencia de país en los presupuestos (2026-12-15).
-- P-2026-0115 (obra en Guéthary, Francia) salió con la cuenta española de Ricardo porque un alta por
-- SQL copió los datos bancarios de un presupuesto de España. Espejo en TypeScript:
-- src/lib/coherenciaPais.ts (si cambias una, cambia la otra).

-- País de un IBAN por su prefijo.
create or replace function public.pais_de_iban(iban text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case upper(left(regexp_replace(coalesce(iban, ''), '\s', '', 'g'), 2))
    when 'ES' then 'España'
    when 'FR' then 'Francia'
  end;
$$;

-- País de una dirección escrita: nombre de país/provincia, código postal de la zona o municipio.
create or replace function public.pais_de_direccion(direccion text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text := lower(translate(coalesce(direccion, ''), 'áéíóúàèìòùâêîôûäëïöüñçÁÉÍÓÚÀÈÌÒÙÂÊÎÔÛÄËÏÖÜÑÇ',
                                                    'aeiouaeiouaeiouaeiouncAEIOUAEIOUAEIOUAEIOUNC'));
  fr boolean;
  es boolean;
  cp text;
begin
  if btrim(d) = '' then return null; end if;
  fr := d ~ '\m(france|francia|frantzia|pyrenees-atlantiques)\M';
  es := d ~ '\m(espana|espagne|spain|gipuzkoa|guipuzcoa|navarra|nafarroa|bizkaia|vizcaya)\M';
  if fr <> es then return case when fr then 'Francia' else 'España' end; end if;
  if fr and es then return null; end if;

  cp := substring(d from '\m(\d{2})\d{3}\M');
  if cp in ('64', '40') then return 'Francia'; end if;
  if cp in ('20', '31', '48') then return 'España'; end if;

  fr := d ~ '\m(hendaye|hendaya|urrugne|urruna|ciboure|ziburu|socoa|saint-jean-de-luz|san juan de luz|donibane lohizune|guethary|bidart|biarritz|anglet|bayonne|baiona|ascain|sare|saint-pee-sur-nivelle|ahetze|arbonne|biriatou)\M';
  es := d ~ '\m(irun|hondarribia|fuenterrabia|donostia|san sebastian|pasaia|pasajes|errenteria|renteria|oiartzun|lezo|hernani|lasarte|behobia|behea|zarautz|tolosa|andoain|usurbil|astigarraga)\M';
  if fr <> es then return case when fr then 'Francia' else 'España' end; end if;
  return null;
end;
$$;

-- Protección: un presupuesto nunca guarda una cuenta bancaria del otro país. Si llega una (formulario,
-- /rapido o un alta por SQL), se vacían los datos bancarios y el documento usa la cuenta de su país.
create or replace function public.presupuestos_banco_segun_pais()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.pais_de_iban(new.banco_iban) is not null
     and public.pais_de_iban(new.banco_iban) <> (case when new.pais = 'Francia' then 'Francia' else 'España' end) then
    new.banco_titular := null;
    new.banco_nombre := null;
    new.banco_iban := null;
    new.banco_bic := null;
  end if;
  return new;
end;
$$;

drop trigger if exists presupuestos_banco_segun_pais on public.presupuestos;
create trigger presupuestos_banco_segun_pais
  before insert or update of pais, banco_iban on public.presupuestos
  for each row execute function public.presupuestos_banco_segun_pais();

-- Irregularidades de país de los presupuestos vivos (no rechazados ni en la papelera). La consultan
-- los agentes de presupuestos antes de preparar un envío.
create or replace view public.presupuestos_incoherencias
with (security_invoker = true)
as
with base as (
  select p.id, p.numero, p.estado, p.cliente_nombre, p.idioma, p.banco_iban,
         case when p.pais = 'Francia' then 'Francia' else 'España' end as pais,
         coalesce(public.pais_de_direccion(p.cliente_dir), public.pais_de_direccion(v.direccion)) as pais_obra,
         case when v.pais in ('Francia', 'España') then v.pais end as pais_visita
  from public.presupuestos p
  left join public.visitas v on v.id = p.visita_id
  where p.eliminado_en is null and p.estado <> 'Rechazado'
)
select id, numero, estado, cliente_nombre, 'direccion_otro_pais' as codigo, 'error' as gravedad,
       format('La obra está en %s según su dirección, pero el presupuesto es de %s', pais_obra, pais) as texto
from base where pais_obra is not null and pais_obra <> pais
union all
select id, numero, estado, cliente_nombre, 'visita_otro_pais', 'aviso',
       format('La visita está marcada en %s y el presupuesto en %s', pais_visita, pais)
from base where pais_visita is not null and pais_visita <> pais and pais_visita is distinct from pais_obra
union all
select id, numero, estado, cliente_nombre, 'cuenta_otro_pais', 'error',
       format('Cuenta de %s (…%s) guardada en un presupuesto de %s', public.pais_de_iban(banco_iban), right(regexp_replace(banco_iban, '\s', '', 'g'), 4), pais)
from base where public.pais_de_iban(banco_iban) is not null and public.pais_de_iban(banco_iban) <> pais
union all
select id, numero, estado, cliente_nombre, 'frances_en_espana', 'aviso',
       'Documento en francés con la entidad y la cuenta españolas'
from base where idioma = 'Français' and pais = 'España';

comment on view public.presupuestos_incoherencias is
  'Irregularidades de país (dirección de obra, visita, cuenta bancaria, idioma) de presupuestos vivos. Espejo de src/lib/coherenciaPais.ts.';
