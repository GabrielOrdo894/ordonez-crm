alter table proveedores add column cuenta_contable_habitual text check (cuenta_contable_habitual ~ '^[0-9]{3,6}$');

-- Relleno inicial aprobado por Gabriel (2026-12-12), respaldado por el histórico de gastos pagados.
update proveedores set cuenta_contable_habitual = v.cuenta
from (values
  ('ALKAIN HONDARRIBIA', '605'),
  ('EasyGas', '6061'),
  ('Anthropic', '626'),
  ('Galban ACUÑA DANIEL', '604'),
  ('LEROY MERLIN FRANCE', '601'),
  ('LUR BERRI BRICOLAGE', '6063')
) as v(razon_social, cuenta)
where proveedores.razon_social = v.razon_social;
