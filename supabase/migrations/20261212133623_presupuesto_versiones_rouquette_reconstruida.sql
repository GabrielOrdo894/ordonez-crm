-- Reconstrucción de las versiones V1 y V2 de P-2026-0115 (Rouquette), plan de versiones aprobado por Gabriel
-- 2026-12-12. La V1 sale del PDF «P-2026-0115 v1 original - traduccion interna ES» (negocio/equipo-presupuestos/
-- revisiones/): 12 líneas, TVA 10 %, plan 40/30/30, emisión 21/11 y validez 06/12; el francés de las líneas que
-- siguen existiendo se toma de la V2.1 y el resto se traduce; la traducción guarda el español del PDF.
-- La V2 es la V2.1 (congelada; la fila viva ya es la V2.2) deshaciendo FON-02F 400→405, CAR-05F 900→690 y POS-008 200→320 y con la mampara
-- DUC-03F a 345 €. Comprobaciones: V1 = 9 580 € HT / 10 538 € TTC; V2 = 6 979,50 € TTC.
do $$
declare
  pid constant uuid := '16b949cf-a2ed-45fe-bcf3-836f01a1819c';
  p public.presupuestos%rowtype;
  l jsonb;
  t jsonb;
  tl jsonb;
  v1_lineas jsonb;
  v1_trad jsonb;
  v2_lineas jsonb;
  v2_trad jsonb;
  v2_nota text;
  v2_nota_es text;
  v1_id uuid;
  v2_id uuid;
  tot record;
  refs text;
begin
  select * into p from public.presupuestos where id = pid;
  if not found then raise exception 'No existe P-2026-0115'; end if;
  -- Base: la V2.1 congelada. La fila viva ya es la V2.2 (mampara DUC-03F a 250 €, cambio del 12/12): no se toca.
  select v.lineas, v.plan_pago, v.nota, v.traduccion, v.formato, v.titulo, v.tipo_iva, v.terminos_condiciones,
         v.condiciones_pago, v.portada_foto_url
    into p.lineas, p.plan_pago, p.nota, p.traduccion, p.formato, p.titulo, p.tipo_iva, p.terminos_condiciones,
         p.condiciones_pago, p.portada_foto_url
    from public.presupuesto_versiones v where v.presupuesto_id = pid and v.etiqueta = 'V2.1';
  if not found then raise exception 'No existe la V2.1 de P-2026-0115'; end if;
  if exists (select 1 from public.presupuesto_versiones where presupuesto_id = pid and origen = 'reconstruida') then
    raise notice 'Rouquette ya reconstruida'; return;
  end if;
  l := p.lineas;
  select string_agg(e->>'referencia', ',' order by o) into refs from jsonb_array_elements(l) with ordinality x(e, o);
  if refs <> 'DEM-07F,FON-02F,CAR-05F,PLO-02F,PLO-03F,POS-006,POS-007,POS-008,ELE-09F,PEI-02F,NET-01' then
    raise exception 'Las líneas actuales de P-2026-0115 no son las esperadas: %', refs;
  end if;
  t := p.traduccion;
  tl := t->'lineas';

  -- ---------- V1 ----------
  v1_lineas := jsonb_build_array(
    l->0,
    jsonb_build_object('unidad','ud','cantidad',1,'referencia','BAI-01','es_incluido',false,'precio_unit',850,'tipo_servicio','Travaux','total_sin_iva',850,'total_con_iva',935,
      'designacion','Fourniture et pose d''un receveur de douche extra-plat',
      'descripcion','Receveur de douche extra-plat blanc de 100 × 70 cm, posé sur une base en ciment réalisée sur mesure.'),
    jsonb_build_object('unidad','forfait','cantidad',1,'referencia','FAI-01','es_incluido',false,'precio_unit',1200,'tipo_servicio','Travaux','total_sin_iva',1200,'total_con_iva',1320,
      'designacion','Étanchéité et carrelage des murs de la douche',
      'descripcion',E'Étanchéité des parois de la zone de douche, puis fourniture et pose de carrelage céramique sur les deux murs.\nPose au mortier-colle H40, jointoiement et nettoyage.'),
    l->3,
    l->4,
    jsonb_build_object('unidad','ud','cantidad',1,'referencia','DUC-02F','es_incluido',false,'precio_unit',1100,'tipo_servicio','Travaux','total_sin_iva',1100,'total_con_iva',1210,
      'designacion','Fourniture et pose d''une paroi de douche d''angle',
      'descripcion','Paroi de douche d''angle à profilés argent anti-moisissure, ouverture d''angle avec deux portes coulissantes, 100 × 70 cm.'),
    jsonb_build_object('unidad','ud','cantidad',1,'referencia','PLUMB-02','es_incluido',false,'precio_unit',650,'tipo_servicio','Travaux','total_sin_iva',650,'total_con_iva',715,
      'designacion','Fourniture et pose d''un ensemble de douche thermostatique',
      'descripcion','Mitigeur thermostatique avec ensemble de douche, fourniture et raccordement.'),
    jsonb_build_object('unidad','ud','cantidad',1,'referencia','WC-04','es_incluido',false,'precio_unit',550,'tipo_servicio','Travaux','total_sin_iva',550,'total_con_iva',605,
      'designacion','Fourniture et pose d''un WC Roca',
      'descripcion','WC de la marque Roca, modèle Classic, à sortie latérale.'),
    jsonb_build_object('unidad','ud','cantidad',1,'referencia','MEU-01F','es_incluido',false,'precio_unit',980,'tipo_servicio','Travaux','total_sin_iva',980,'total_con_iva',1078,
      'designacion','Fourniture et pose d''un meuble vasque avec miroir LED',
      'descripcion','Meuble de salle de bain de 80 cm avec vasque et mitigeur, et miroir à éclairage LED.'),
    jsonb_build_object('unidad','ud','cantidad',1,'referencia','CHA-03F','es_incluido',false,'precio_unit',300,'tipo_servicio','Travaux','total_sin_iva',300,'total_con_iva',330,
      'designacion','Fourniture et pose d''un radiateur électrique',
      'descripcion','Radiateur électrique blanc de 50 × 50 cm.'),
    l->9,
    l->10
  );

  -- Traducción interna de la V1: el español del PDF.
  v1_trad := jsonb_build_object(
    'idioma', 'Español',
    'generado_en', '2026-11-21T12:00:00+00:00',
    'nota', 'Los precios incluyen el suministro y la colocación de los elementos descritos. La elección del azulejo de pared y de los acabados se validará con usted antes de cualquier pedido.',
    'plan_pago', jsonb_build_array(
      jsonb_build_object('concepto','Anticipo a la firma del presupuesto','porcentaje',40,'importe',4215.2),
      jsonb_build_object('concepto','Anticipo al 50 % de avance de la obra','porcentaje',30,'importe',3161.4),
      jsonb_build_object('concepto','Saldo a la recepción de la obra','porcentaje',30,'importe',3161.4)),
    'lineas', jsonb_build_array(
      v1_lineas->0 || jsonb_build_object('tipo_servicio','Obra','designacion','Retirada de la bañera, del mobiliario y picado del azulejo',
        'descripcion',E'Retirada de la bañera, del mobiliario y de los accesorios del baño.\nPicado del azulejo del frente y del lateral de la bañera.\nEvacuación de escombros a un punto limpio autorizado para su reciclaje y limpieza de la obra.'),
      v1_lineas->1 || jsonb_build_object('tipo_servicio','Obra','designacion','Suministro y colocación de un plato de ducha extraplano',
        'descripcion','Plato de ducha extraplano blanco de 100 × 70 cm, colocado sobre una base de cemento hecha a medida.'),
      v1_lineas->2 || jsonb_build_object('tipo_servicio','Obra','designacion','Impermeabilización y alicatado de las paredes de la ducha',
        'descripcion',E'Impermeabilización de las paredes de la zona de ducha y, después, suministro y colocación de azulejo cerámico en las dos paredes.\nColocación con cemento cola H40, rejuntado y limpieza.'),
      v1_lineas->3 || jsonb_build_object('tipo_servicio','Obra','designacion','Modificación de las tomas de agua y del desagüe de la ducha',
        'descripcion',E'Modificación de las tomas de agua fría y caliente para el plato de ducha, en cobre de 14 mm.\nEjecución de los desagües del plato y colocación de la válvula.'),
      v1_lineas->4 || jsonb_build_object('tipo_servicio','Obra','designacion','Modificación del desagüe del inodoro',
        'descripcion','Modificación de la bajante del inodoro en diámetro 100 mm, del primer al segundo nivel, y trasdosado con placas de yeso con aislante.'),
      v1_lineas->5 || jsonb_build_object('tipo_servicio','Obra','designacion','Suministro y colocación de una mampara de ducha angular',
        'descripcion','Mampara de ducha angular con perfil plata antimoho, apertura en esquina con dos puertas correderas, 100 × 70 cm.'),
      v1_lineas->6 || jsonb_build_object('tipo_servicio','Obra','designacion','Suministro y colocación de un conjunto de ducha termostático',
        'descripcion','Grifo termostático con conjunto de ducha, suministro y conexión.'),
      v1_lineas->7 || jsonb_build_object('tipo_servicio','Obra','designacion','Suministro y colocación de un inodoro Roca',
        'descripcion','Inodoro de la marca Roca, modelo Classic, con salida lateral.'),
      v1_lineas->8 || jsonb_build_object('tipo_servicio','Obra','designacion','Suministro y colocación de un mueble de lavabo con espejo LED',
        'descripcion','Mueble de baño de 80 cm con lavabo y grifo, y espejo con iluminación LED.'),
      v1_lineas->9 || jsonb_build_object('tipo_servicio','Obra','designacion','Suministro y colocación de un radiador eléctrico',
        'descripcion','Radiador eléctrico blanco de 50 × 50 cm.'),
      v1_lineas->10 || jsonb_build_object('tipo_servicio','Obra','designacion','Preparación de paredes, arreglo del techo del salón y pintura',
        'descripcion',E'- Lijado y emplastecido de las paredes del pasillo y de la habitación, y aplicación de dos manos de pintura blanca de calidad profesional.\n- Remates del techo del salón: sustitución de las placas entre las vigas por placas de yeso y aplicación de dos manos de pintura blanca de calidad profesional.'),
      v1_lineas->11 || jsonb_build_object('tipo_servicio','Mano de obra','designacion','Limpieza final de obra',
        'descripcion','Limpieza completa de la obra al terminar los trabajos.')
    ),
    'fuente', jsonb_build_object(
      'nota', 'Les prix comprennent la fourniture et la pose des éléments décrits. Le choix du carrelage mural et des finitions sera validé avec vous avant toute commande.',
      'plan_pago', jsonb_build_array('Acompte à la signature du devis', 'Acompte à 50 % d''avancement des travaux', 'Solde à la réception des travaux'),
      'lineas', (select jsonb_agg(jsonb_build_object('designacion', e->>'designacion', 'descripcion', e->>'descripcion') order by o)
                 from jsonb_array_elements(v1_lineas) with ordinality x(e, o)))
  );

  select * into tot from public.totales_lineas_presupuesto(v1_lineas);
  if tot.total_ht <> 9580 or tot.total_ttc <> 10538 then
    raise exception 'V1 no cuadra: % HT / % TTC', tot.total_ht, tot.total_ttc;
  end if;

  insert into public.presupuesto_versiones (
    presupuesto_id, orden, etiqueta, motivo, autor, origen, lineas, plan_pago, nota, traduccion, formato, titulo, tipo_iva,
    terminos_condiciones, condiciones_pago, portada_foto_url, fecha_emision, fecha_validez, total_ht, total_ttc)
  values (pid, 1, 'V1', 'Suministro y colocación de todos los elementos (reconstruida desde el PDF de la V1)', 'Claude', 'reconstruida',
    v1_lineas,
    jsonb_build_array(
      jsonb_build_object('concepto','Acompte à la signature du devis','porcentaje',40,'importe',4215.2),
      jsonb_build_object('concepto','Acompte à 50 % d''avancement des travaux','porcentaje',30,'importe',3161.4),
      jsonb_build_object('concepto','Solde à la réception des travaux','porcentaje',30,'importe',3161.4)),
    'Les prix comprennent la fourniture et la pose des éléments décrits. Le choix du carrelage mural et des finitions sera validé avec vous avant toute commande.',
    v1_trad, p.formato, p.titulo, 'TVA_10', p.terminos_condiciones, p.condiciones_pago, p.portada_foto_url,
    '2026-11-21', '2026-12-06', tot.total_ht, tot.total_ttc)
  returning id into v1_id;

  -- ---------- V2 ----------
  v2_lineas := jsonb_build_array(
    l->0,
    l->1 || jsonb_build_object('precio_unit',405,'total_sin_iva',405,'total_con_iva',445.5),
    l->2 || jsonb_build_object('precio_unit',690,'total_sin_iva',690,'total_con_iva',759),
    l->3,
    l->4,
    jsonb_build_object('unidad','forfait','cantidad',1,'referencia','DUC-03F','es_incluido',false,'precio_unit',345,'tipo_servicio','Main d''œuvre','total_sin_iva',345,'total_con_iva',379.5,
      'designacion','Pose d''une paroi de douche d''angle (fournie par la cliente)',
      'descripcion','Pose et fixation de la paroi de douche d''angle, réglage des portes et joints silicone.'),
    l->5,
    l->6,
    l->7 || jsonb_build_object('precio_unit',320,'total_sin_iva',320,'total_con_iva',352),
    l->8,
    l->9,
    l->10
  );
  v2_nota := replace(p.nota, ' La paroi de douche est fournie et posée par la cliente.', '');
  v2_nota_es := replace(t->>'nota', ' La mampara la aporta y la coloca la clienta.', '');
  if v2_nota = p.nota or v2_nota_es = t->>'nota' then raise exception 'La nota de la V2.1 no es la esperada'; end if;
  v2_trad := jsonb_build_object(
    'idioma', 'Español',
    'generado_en', '2026-12-12T09:00:00+00:00',
    'nota', v2_nota_es,
    'plan_pago', jsonb_build_array(
      (t->'plan_pago'->0) || jsonb_build_object('importe', 2093.85),
      (t->'plan_pago'->1) || jsonb_build_object('importe', 2791.8),
      (t->'plan_pago'->2) || jsonb_build_object('importe', 2093.85)),
    'lineas', jsonb_build_array(
      tl->0,
      tl->1 || jsonb_build_object('precio_unit',405,'total_sin_iva',405,'total_con_iva',445.5),
      tl->2 || jsonb_build_object('precio_unit',690,'total_sin_iva',690,'total_con_iva',759),
      tl->3,
      tl->4,
      (v2_lineas->5) || jsonb_build_object('tipo_servicio','Mano de obra',
        'designacion','Colocación de mampara de ducha angular (aportada por la clienta)',
        'descripcion','Colocación y fijación de la mampara angular, ajuste de las puertas y sellado con silicona.'),
      tl->5,
      tl->6,
      tl->7 || jsonb_build_object('precio_unit',320,'total_sin_iva',320,'total_con_iva',352),
      tl->8,
      tl->9,
      tl->10),
    'fuente', jsonb_build_object(
      'nota', v2_nota,
      'plan_pago', t->'fuente'->'plan_pago',
      'lineas', (select jsonb_agg(jsonb_build_object('designacion', e->>'designacion', 'descripcion', e->>'descripcion') order by o)
                 from jsonb_array_elements(v2_lineas) with ordinality x(e, o)))
  );

  select * into tot from public.totales_lineas_presupuesto(v2_lineas);
  if tot.total_ttc <> 6979.5 then raise exception 'V2 no cuadra: % TTC', tot.total_ttc; end if;

  insert into public.presupuesto_versiones (
    presupuesto_id, orden, etiqueta, motivo, autor, origen, lineas, plan_pago, nota, traduccion, formato, titulo, tipo_iva,
    terminos_condiciones, condiciones_pago, portada_foto_url, fecha_emision, fecha_validez, total_ht, total_ttc)
  values (pid, 2, 'V2', 'Solo mano de obra: los elementos los aporta la clienta (reconstruida)', 'Claude', 'reconstruida',
    v2_lineas,
    jsonb_build_array(
      (p.plan_pago->0) || jsonb_build_object('importe', 2093.85),
      (p.plan_pago->1) || jsonb_build_object('importe', 2791.8),
      (p.plan_pago->2) || jsonb_build_object('importe', 2093.85)),
    v2_nota, v2_trad, p.formato, p.titulo, p.tipo_iva, p.terminos_condiciones, p.condiciones_pago, p.portada_foto_url,
    '2026-12-12', '2026-12-27', tot.total_ht, tot.total_ttc)
  returning id into v2_id;

  -- Enlaza las entradas del registro de la V1 y la V2 con sus versiones reconstruidas.
  update public.presupuesto_registro set datos = datos || jsonb_build_object('version_id', v1_id, 'etiqueta', 'V1')
    where presupuesto_id = pid and tipo = 'version' and datos->>'version' = '1' and not (datos ? 'version_id');
  update public.presupuesto_registro set datos = datos || jsonb_build_object('version_id', v2_id, 'etiqueta', 'V2')
    where presupuesto_id = pid and tipo = 'version' and datos->>'version' = '2' and not (datos ? 'version_id');
end;
$$;
