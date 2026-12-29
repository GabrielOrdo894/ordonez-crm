# Historial de decisiones y cambios del CRM

> Movido aquí desde la sección 10 de `CLAUDE.md` el 2026-11-17, sin cambiar una palabra, para que `CLAUDE.md`
> cargue solo las reglas vigentes. Aquí están el detalle, los motivos, las fechas y los casos reales de cada
> decisión. Antes de tocar un módulo, busca aquí su nombre (fichero, tabla, función o pantalla).
> Las notas nuevas se añaden al final, con fecha.


- **`.env` nunca va a Git.** El `.gitignore` debe incluirlo desde el inicio.
- **RLS activado** en Supabase (2026-08-04) en las 21 tablas, con política uniforme `authenticated`-only
  (`for all to authenticated using (true) with check (true)`): cualquier usuario logueado en el CRM tiene acceso
  completo, el rol público/anon no tiene ninguno. Las Edge Functions usan `SUPABASE_SERVICE_ROLE_KEY` (saltan RLS
  siempre), así que no se ven afectadas.
- **Google APIs opcionales:** sin Maps → input texto normal. Sin Calendar → `<input type="date">`.
- **PDFs:** A4, márgenes 15mm, fuente Helvetica. Estructura: portada → contenido → T&C.
- **Bilingüe ES/FR:** documentos financieros y planes de obra en el idioma del documento.
  La interfaz del programa es siempre en español.
- **Adjuntos de gastos:** Supabase Storage (bucket `justificantes`). No en base64 en la BD.
- **Despliegue:** Netlify o Vercel con `npm run build`. El plan gratuito es suficiente.
- **Papelera (soft-delete)** en `visitas`, `presupuestos` y `facturas` (2026-08-06): borrar desde el CRM ya no
  hace `DELETE`, actualiza `eliminado_en`/`eliminado_por` y la fila deja de aparecer en listados/dashboards/pipeline
  (todas las lecturas activas filtran `.is('eliminado_en', null)`). Recuperar o borrar definitivamente desde
  `/papelera`. Al añadir una lectura nueva de estas 3 tablas, aplicar siempre ese filtro salvo que sea una
  búsqueda por id ya conocido o una actualización dirigida.
  - **Excepción — facturas nunca se borran definitivamente** (2026-08-06): la numeración es correlativa sin
    huecos por ley (Code de commerce art. A123-12 en FR, RD 1619/2012 en ES). Desde `/papelera` una factura
    solo se puede restaurar, nunca eliminar de verdad. Para anular una factura real hace falta una factura
    rectificativa (implementada 2026-08-11, ver más abajo), no un borrado.
- **Tests:** Vitest (`npm run test`) cubre la lógica financiera crítica (`lineas.ts`, `iva.ts`,
  `lineaDeduccionAcomptes`/`lineasRectificativa` en `facturas/types.ts`, `ofx.ts`) más `fiscalidad/calculos.ts`,
  `filtroTexto.ts`, `numeracion.ts` (`numeroOrdenable`) y `pipelineSync.ts` (`etapaAutomatica`). Añadir tests ahí
  al tocar cálculos de totales/IVA/acomptes o esta lógica de negocio.
- **RGPD — pestaña "Privacidad" en la ficha de cliente** (`ClientePrivacidadTab.tsx`, 2026-08-06, corregido
  2026-08-09 y 2026-08-11): exporta a JSON o purga en cascada (borrado duro real, irreversible) todo lo
  vinculado a un cliente en `visitas`, `notas_cliente`, `proyectos`, `presupuestos`, `gastos`, `galeria`, más
  `documento_eventos`/`movimientos_banco` indirectos. **Excepción — facturas**: nunca se borran, ni siquiera
  aquí, por la misma razón que en `/papelera` (numeración correlativa legal, ver nota de arriba); el derecho al
  olvido se cumple anonimizando `cliente_nombre`/`cliente_dir`/`cliente_email`/`cliente_tel` en la factura en
  vez de eliminar la fila. Cumple el derecho de acceso/eliminación que el T&C promete al cliente. Las fotos de
  galería en Storage se borran también (corrección 2026-08-12, best-effort — un fallo no aborta la purga del
  resto), igual que los justificantes de gastos en Storage (corrección 2026-08-14, mismo best-effort —
  `gastos.adjunto_url` ya guarda el path del bucket privado `justificantes` directamente, sin recorte de URL).
  **Corrección 2026-08-11**: `solicitudes` (Bloque 6 — llega antes de que exista una visita, así que no
  cuelga de `visita_id` como el resto) se había quedado fuera tanto de la exportación como de la purga desde
  que existe la tabla (28 julio) — un cliente que escribió por el formulario web mantenía su nombre/email/
  teléfono/mensaje en `solicitudes` aunque se "purgaran" todos sus datos. Ahora se localiza por
  teléfono/email normalizado del cliente (cruzando todas sus visitas, mismo criterio que
  `pipelineSync.ts`/`documenso-webhook`) y se incluye en ambos flujos, junto con sus `funnel_eventos`.
- **Buscador global** (`Ctrl/Cmd+K`, `BuscadorGlobal.tsx`, 2026-08-06): busca clientes/presupuestos/facturas
  desde cualquier pantalla.
- **Aviso diario por email** (`supabase/functions/alerta-diaria`, cron `alerta-diaria-urgentes` a las 06:30 UTC,
  2026-08-06): si hay facturas vencidas, presupuestos caducados/a punto de caducar (7 días) o solicitudes
  nuevas sin revisar, manda un resumen a reformasordonezeus@gmail.com. Si no hay nada urgente, no envía nada
  (evita ruido diario). Reutiliza el envío por Gmail de `notificar-visita`. No cubre alertas fiscales (fuera
  de alcance a propósito, esas ya se ven en Fiscalidad).
- **Control de versiones** (2026-08-11): el proyecto vive en git desde esta fecha, repo privado en
  `github.com/GabrielOrdo894/ordonez-crm`, con CI en GitHub Actions (build + test + lint en cada push a
  `main`). Antes de esto no había historial — cualquier referencia a "commits antiguos" antes del
  2026-08-11 no existe. Las carpetas de negocio están excluidas del repo a propósito (datos de
  clientes, no son código) — siguen solo en disco local, todas agrupadas bajo `negocio/` desde
  2026-08-18 (`negocio/avatares/`, `negocio/catalogo/` —renombrada desde `catalogos/`—,
  `negocio/equipo-marketing/`, `negocio/equipo-presupuestos/`, `negocio/guias/`,
  `negocio/modificaciones/`, `negocio/nueva solicitud de presupuesto/`,
  `negocio/plantilla de presupuesto/`, `negocio/plantillas-email/`,
  `negocio/solicitudes-presupuesto/`, `negocio/documentos legales/`).
- **Vite 8 y React Router 7** (2026-08-11): actualizados desde Vite 5 y React Router 6 para corregir
  vulnerabilidades de `npm audit` (alta en esbuild, moderadas en react-router). El routing sigue siendo
  declarativo clásico (`BrowserRouter`/`Routes`/`Route`/`useNavigate`/`Link`, sin rutas splat ni data
  routers) — es el modo con menos cambios de comportamiento entre v6 y v7.
- **ESLint + Prettier** (2026-08-11): `npm run lint` / `npm run format`. Tipado estricto también en las
  Edge Functions de `supabase/functions/` (antes tenían 36 usos de `any`) — ojo, esos ficheros no están
  cubiertos por `tsc -b` (fuera de `tsconfig.app.json`), así que un error de tipos ahí solo lo pilla el
  lint o Deno, no el build.
- **Tracking del embudo de Solicitudes** (`funnel_eventos`, 2026-08-11): tabla nueva que registra,
  con fecha, cada etapa por la que pasa una solicitud entrante hacia convertirse en negocio real:
  `solicitud_entrada` · `solicitud_respondida` · `solicitud_descartada` ·
  `solicitud_vinculada_presupuesto` · `presupuesto_enviado` · `presupuesto_aceptado` ·
  `presupuesto_firmado` · `presupuesto_rechazado` (constantes en `src/lib/funnelTracking.ts`,
  función `registrarEventoFunnel`). Se inserta desde los mismos sitios donde ya cambia el estado
  real (`SolicitudDetalle.tsx`, `SolicitudesPage.tsx`, `PresupuestosPage.tsx`,
  `DocumentoDetalleInline.tsx`, y las Edge Functions `revisar-gmail`/`documenso-webhook` para lo
  que ocurre sin que haya nadie con el CRM abierto) — nunca por trigger de base de datos, para
  mantener el mismo estilo del resto del proyecto (llamadas explícitas, como `notaSistema`/
  `registrarEvento`). Se visualiza en `/solicitudes` (embudo de los últimos 90 días) y en
  Dashboard → Marketing (mismo embudo + desglose de conversión a firma por `fuente`, filtrado por
  el período ya seleccionado en ese dashboard). El generador de mensajes con IA sigue existiendo
  tal cual (Gabriel ya paga los créditos de la API) pero vive solo en la ficha de detalle de cada
  solicitud (`SolicitudDetalle.tsx`), no en la pantalla principal — esa quedó dedicada al tracking.
- **Facturas rectificativas** (2026-08-11): `facturas.tipo` admite ahora `'rectificativa'` además de
  `'normal'`/`'acompte'`, con su propia secuencia de numeración (`seq_factura_rectificativa`,
  prefijo `R-`) y columna `factura_original_id` apuntando a la factura que corrige — mismo patrón
  que las facturas `acompte`. Acción "Crear factura rectificativa" en el menú de cada fila de
  `/finanzas/facturas`: abre `FacturaForm` con las líneas de la original en negativo
  (`lineasRectificativa` en `facturas/types.ts`) y nota de referencia automática. El PDF y las
  vistas previas la titulan "FACTURA RECTIFICATIVA"/"FACTURE RECTIFICATIVE"
  (`tituloDocumentoFactura` en `facturas/types.ts`). Igual que el resto de facturas, nunca se
  borra de verdad (numeración correlativa legal, ver nota de arriba).
- **2 avisos de seguridad de Supabase pendientes, aceptados a propósito** (revisión 2026-08-11):
  *Leaked Password Protection* desactivada — no se puede activar con las herramientas MCP
  disponibles (es un toggle de Auth en el dashboard de Supabase, no una migración SQL), pendiente
  de que Gabriel lo active en Authentication → Policies. Extensión `pg_net` instalada en el
  schema `public` — Postgres no permite `ALTER EXTENSION ... SET SCHEMA` para `pg_net`
  (`ERROR 0A000`); moverla exigiría recrearla y arriesgaría los cron jobs que dependen de ella
  (`alerta-diaria`, `revisar-gmail-diario`), así que se deja como está.
- **CORS de las Edge Functions restringido a `https://ordonezrenov.com`** (2026-08-12): las 6 funciones con
  `verify_jwt: true` (`google-token`, `documenso-crear-envelope`, `revisar-gmail`, `generar-mensaje-ia`,
  `notificar-visita`, `alerta-diaria`) tenían `Access-Control-Allow-Origin: '*'` — endurecido al dominio real
  donde vive el CRM. La autorización de verdad ya la hacía `esLlamadaAutorizada()` comprobando el rol del JWT
  (no solo que esté firmado), así que esto es defensa en profundidad, no el cierre de un agujero explotable.
  `google-oauth-callback` y `documenso-webhook` (`verify_jwt: false`) se quedan en `'*'` a propósito — son
  webhooks públicos por diseño (redirect de Google, callback de Documenso), no los llama el frontend del CRM.
- **Traducción interna de presupuestos ES↔FR** (columna `traduccion` jsonb, Edge Function
  `traducir-presupuesto`, 2026-08-13): acción "Traducir a español/francés" en el menú de 3 puntos de
  `/finanzas/presupuestos` — pensada para que Gabriel o su especialista puedan leer un presupuesto en el
  otro idioma (ej. un presupuesto en francés revisado por un especialista que solo lee español), no para
  enviarlo al cliente. La IA (Sonnet, se prioriza precisión sobre coste) traduce únicamente el texto libre
  que Gabriel redactó a mano — designación/descripción de cada línea, `nota` del documento y los conceptos
  del plan de pago — nunca precios, cantidades, IVA ni el país. Los Términos y Condiciones **nunca se
  traducen con IA**: el PDF traducido (`generarPdfPresupuestoTraducido` en `generarPdfPresupuesto.ts`)
  simplemente construye el documento con `idioma` invertido, reutilizando el T&C real ya redactado en
  Configuración para ese idioma — por eso ignora a propósito un T&C propio del presupuesto (pestaña
  "Condiciones"), que solo existiría en el idioma original y no se puede traducir sin riesgo. El PDF
  resultante lleva una franja de aviso en cada página ("TRADUCCIÓN INTERNA — NO VÁLIDA COMO DOCUMENTO
  OFICIAL") para que nunca se confunda con el documento real. La traducción se guarda en el presupuesto
  (se puede volver a generar si las líneas cambian) — no se descarga hasta que existe.
- **Libro diario y Libro mayor (PCG, solo Francia)** (tabla `asientos_contables`, 2026-08-14): primera
  pieza de la contabilidad legal francesa (Code de commerce art. L123-12 a L123-24) construida dentro del
  CRM — confirmado régimen **réel normal IS + réel normal TVA** en el documento de síntesis del Guichet
  Unique, lo que descarta la vía EFI gratuita para la liasse fiscale (queda para una ronda futura, ver
  abajo). `asientos_contables` es **insert-only a propósito** (RLS solo `select`+`insert`, sin política de
  `update`/`delete`) para que la inalterabilidad legal se cumpla a nivel de base de datos, no solo de
  buena fe en el código — un asiento mal hecho se corrige con uno nuevo, nunca editando la fila. Los
  asientos se generan automáticamente (`src/lib/asientosContables.ts`, mismo patrón que
  `notaSistema`/`registrarDecision`) al **crear** un Gasto o Factura de `pais = 'Francia'` y al
  **registrar un cobro** — nunca al editar un documento ya contabilizado (limitación conocida: si se
  edita un Gasto/Factura después de que su asiento ya existe, el asiento queda desactualizado; no hay
  rectificación automática todavía). Gastos usa la cuenta PCG ya existente en `cuenta_contable`
  (`CUENTAS_FR`); si no tiene una asignada cae en la cuenta de espera `471` en vez de perderse. Facturas
  no tiene campo de cuenta propio — la venta (`706`)/TVA collectée (`44571`) se derivan de `tipo_iva` y
  `lineas` en el momento de generar el asiento. `/contabilidad/diario` (cronológico) y
  `/contabilidad/mayor` (agrupado por cuenta, con saldo) son de solo lectura. **Fuera de esta ronda**:
  registro de inmovilizado/amortizaciones por activo individual (hoy la amortización es un gasto
  agregado en cuenta `68x`), y la liasse fiscale (2065 + tableaux 2050-2059-G) con su transmisión
  EDI-TDFC obligatoria — necesita un partenaire EDI barato o que el CRM se acredite como partenaire EDI
  ante la DGFiP (proyecto aparte).
- **Inmovilizado, rectificación de asientos y liasse fiscale (ronda 2)** (2026-08-14): tabla
  `inmovilizado` (RLS `authenticated for all`, a diferencia de `asientos_contables` sí es editable —
  es un registro, no un libro contable) + columna `gastos.inmovilizado_id`. `src/lib/inmovilizado.ts`
  (`calcularDotacionAnual` lineal con prorrateo por meses completos, `generarDotacionEjercicio`
  idempotente por año) + pestaña Fiscalidad → "Inmovilizado" (`TabInmovilizado.tsx`): alta/edición/baja
  de activos y botón "Generar dotación del ejercicio" por activo, que crea el `gasto` (cuenta `681`) y
  su asiento igual que si se hiciera a mano en Gastos — cero lógica duplicada.
  **Rectificación de asientos**: `asientos_contables` ganó una columna `tipo_evento`
  (`'creacion' | 'cobro'`, distingue la emisión/gasto del cobro de una Factura, ambos comparten
  `documento_tipo='factura'`) y `rectificarAsientos()` en `asientosContables.ts` — al editar un
  Gasto/Factura de Francia ya contabilizado, inserta la reversa (debe/haber invertidos) del evento
  correspondiente y registra uno nuevo con los valores corregidos; nunca toca la fila original (sigue
  sin política de update/delete). Cierra la limitación documentada en la ronda 1.
  **Liasse fiscale**: `cabeceraDocumento`/`piePagina` (antes locales de `generarPdfRemuneracion.ts`)
  se movieron a `pdfEmpresa.ts` para reutilizarlos. `useComptaFrancia.ts` calcula el compte de résultat
  agrupando `asientos_contables` por prefijo de cuenta PCG — **siempre por saldo neto (`debe − haber`),
  nunca sumando un solo lado**, porque una rectificación inserta su reversa en la misma cuenta y sumar
  solo `debe` (o solo `haber`) contaría el importe original dos veces y la reversa ninguna (bug real
  encontrado y corregido en la verificación de esta ronda) — y el bilan simplificado (trésorerie desde
  `512`, créances clients desde Facturas pendientes de Francia, inmovilizado neto desde el registro).
  Pestaña "Liasse fiscale" (`TabLiasseFiscale.tsx`) muestra ambos y descarga un PDF resumen
  (`generarPdfLiasseFiscale.ts`) organizado por tableau (2058-A/2054-2055/2050-2051/2052-2053), con
  una franja de aviso "documento de preparación interna, no es el Cerfa oficial". **Dettes
  fournisseurs siempre a 0€**, mostrado explícitamente en la UI y el PDF — los Gastos no llevan estado
  de pago pendiente, así que el bilan puede no cuadrar exactamente y se avisa en vez de disimularlo.
  **Sigue fuera de alcance a propósito** (decisión explícita con Gabriel): la transmisión EDI-TDFC real
  (partenaire EDI de pago o acreditación del CRM ante la DGFiP) — el PDF resumen es para entregar a
  quien haga esa transmisión, no la sustituye. Gabriel eligió **Edifiscale** (R&N Solutions SAS,
  partenaire EDI n° 7500810) como partenaire EDI — 60€ HT por declaración, sin abono anual, y admite
  importar un CSV de la "balance comptable" para auto-rellenar importes. `/contabilidad/mayor` tiene un
  segundo botón "Exportar para Edifiscale (CSV)" que genera ese fichero en su formato exacto (modelo
  real entregado por Edifiscale en `negocio/documentos legales/edifiscale/modele-balance.csv`, no inventado): columnas
  `Compte;Libellé;Débit;Crédit`, cuenta PCG rellenada a 6 dígitos con ceros a la derecha (`512`→
  `512000`), libellé sin el código, importes con coma decimal. **Sin probar contra su importador
  real** (no tengo cuenta en Edifiscale) — Gabriel debe confirmarlo con una prueba antes de depender de
  él para la declaración real; si el CSV entrecomillado (así lo genera `exportarCSV.ts` para todo el
  CRM) da problemas, es un ajuste trivial.
- **Vinculación automática solicitud ↔ presupuesto en el embudo de conversión** (2026-08-19): antes el
  escalón "Vinculadas a presupuesto" del embudo (`/solicitudes`) dependía por completo de que alguien
  entrara a la solicitud y eligiera el presupuesto a mano en el desplegable de `SolicitudDetalle.tsx` —
  casi nunca se hacía, así que ese escalón salía vacío aunque los escalones de después (enviado,
  firmado...) tuvieran números normales, porque esos se cuentan por `presupuesto_id` sin pasar por la
  solicitud (hallazgo real de Gabriel, auditoría 2026-08-19). `vincularSolicitudPorContacto()`
  (`src/lib/funnelTracking.ts`) cruza `cliente_tel`/`cliente_email` del presupuesto recién creado contra
  `solicitudes` sin vincular por teléfono normalizado o email en minúsculas — mismo criterio que
  `datosContactoCliente()` en `ClientePrivacidadTab.tsx`/`pipelineSync.ts` — y si hay coincidencia
  (la solicitud más reciente si hay varias) actualiza `presupuesto_vinculado_id` y registra el evento de
  funnel, sin intervención manual. Se llama desde `PresupuestoForm.tsx` al crear un presupuesto nuevo
  (best-effort, no bloqueante, igual que `sincronizarPipelineCliente`) y desde el agente
  `creador-presupuestos` (paso 7 de su proceso) cuando inserta por SQL directo, que es la vía más
  habitual. El desplegable manual de `SolicitudDetalle.tsx` sigue existiendo para los casos que no
  cruzan (contacto distinto al de la visita, presupuesto de un cliente recurrente sin solicitud
  rastreada). Se hizo también un backfill único sobre datos existentes: 6 solicitudes antiguas
  vinculadas retroactivamente por este mismo cruce. **Corrección del mismo día**: el cruce vinculaba
  la solicitud sin exigir que ya tuviera el evento `solicitud_respondida` — si una solicitud llegaba
  a `solicitud_vinculada_presupuesto` sin haber pasado antes por "Enviada" en el CRM (presupuesto
  creado directo, sin tocar Solicitudes), el embudo mostraba más "Vinculadas a presupuesto" que
  "Respondidas" (hallazgo real de Gabriel, 3 casos reales: rosarito.olabe@gmail.com, isabel
  (holaiza@gmail.com), ludogadois@gmail.com). `vincularSolicitudPorContacto()` ahora registra también
  `solicitud_respondida` (idempotente, no duplica si ya existía) antes de `solicitud_vinculada_presupuesto`
  — mismo fix aplicado al paso 7 del agente `creador-presupuestos`. La tabla de "Solicitudes entrantes" y la ficha de
  la solicitud muestran ahora el número de presupuesto vinculado como enlace directo a su vista previa
  (`navigate('/finanzas/presupuestos', { state: { verDocId, verDocTipo: 'presupuesto' } })`, mismo
  patrón que ya usaba `BuscadorGlobal.tsx`).
- **Corrección puntual del embudo — entradas backdateadas** (2026-08-19): 6 solicitudes creadas antes
  del 11/08/2026 (fecha en la que arrancó `funnel_eventos`) nunca tuvieron su evento
  `solicitud_entrada` pero sí llegaron a etapas posteriores después de esa fecha (p. ej. marcadas
  "Enviada"), lo que producía un embudo sin sentido — más "Respondidas" que "Entradas" (hallazgo real
  de Gabriel, auditoría 2026-08-19: 5 entradas / 6 respondidas). Se insertó a mano el evento
  `solicitud_entrada` que faltaba para esas 6, con `created_at` igual a la fecha real de creación de
  la solicitud — no hace falta ningún cambio de código, es un hueco histórico único de antes de que
  el tracking existiera.
- **Estados simplificados en Solicitudes & Seguimiento, y deduplicación real de solicitudes**
  (2026-08-19): `solicitudes.estado` pierde el valor `Borrador` (quedan solo `Nueva` / `Enviada` /
  `Descartada`, CHECK constraint actualizado) — antes lo ponía automáticamente
  `generar-mensaje-ia` al redactar un mensaje con IA y casi nadie lo usaba a mano; ahora redactar
  un mensaje ya no cambia el estado, la solicitud sigue en `Nueva` hasta marcarse `Enviada` de
  verdad. El pseudo-estado de "Respuestas a presupuestos" (`estadoSeguimiento()` en
  `solicitudes/types.ts`) pasa de `Nueva/Borrador/Enviada` a **`Nueva/Enviada/Aceptada`** — columna
  nueva `presupuestos.seguimiento_concluido` (independiente del estado real
  Pendiente/Aceptado/Rechazado del presupuesto, que sigue gestionándose aparte y sí afecta al
  embudo). "Marcar como Aceptada" (bulk action en `SolicitudesPage.tsx` y botón en
  `SolicitudDetalle.tsx`) es un **cierre definitivo**, no una casilla que se reabre sola: decisión
  explícita de Gabriel — el objetivo de esta sección es rastrear hasta conseguir la visita (ya sea
  ofreciéndola directamente o vía presupuesto orientativo); todo lo de después (presupuesto
  definitivo post-visita, ajustes, facturas) sigue por email pero pertenece a
  Presupuestos/Facturas, no a este tracking. Por eso `revisarRespuestasPresupuestos` en
  `revisar-gmail` excluye directamente de su barrido (`eq('seguimiento_concluido', false)`)
  cualquier presupuesto ya marcado Aceptada — deja de vigilarlo por completo, sin reapertura
  automática (solo "Volver a Nueva"/"Reabrir conversación" a mano lo reactiva).
  **Deduplicación real de solicitudes** (mismo hallazgo de Gabriel): el fallback
  `detectarConversacionesDirectas` de `revisar-gmail` (fuente `email_directo`) dedupeaba solo por
  `gmail_thread_id` — como la notificación automática del formulario web y la conversación real
  con el cliente casi siempre viven en hilos de Gmail distintos, un cliente que ya tenía una
  solicitud (o un presupuesto) y luego respondía por email generaba una segunda solicitud
  duplicada (casos reales: florent.courally@yahoo.fr, rosarito.olabe@gmail.com — la primera
  encontrada tras la corrección de 5 entradas/6 respondidas de arriba). Ahora, antes de crear una
  solicitud nueva, se comprueba por email si ya existe un presupuesto en curso (se ignora, ya lo
  cubre `revisarRespuestasPresupuestos`) o una solicitud sin descartar (se actualiza esa fila —
  `gmail_thread_id`, resumen, y si estaba `Enviada` vuelve a `Nueva` — en vez de crear otra). Los 2
  duplicados históricos ya existentes se marcaron `Descartada` con nota explicativa y se limpió su
  `funnel_eventos`/`presupuesto_vinculado_id` para no inflar el embudo.
- **`facturas.estructura_anterior`** (2026-08-22): antes de constituirse en EURL, Gabriel operaba
  como autónomo — algunas facturas/acomptes de esa etapa (ej. `AC-2026-0020`, Bea Vangheluwe) se
  registran igualmente en el CRM porque forman parte de una serie de pagos/acomptes de un proyecto
  cuya factura final sí es ya de la société, y `lineaDeduccionAcomptes` necesita esa factura previa
  para descontarla correctamente. Pero su importe **no es ingreso real de la EURL**: el checkbox
  "Cobro de una estructura anterior a la EURL actual" en `FacturaForm.tsx` marca esa factura con
  `estructura_anterior = true`, y entonces no genera (ni regenera al editar) apuntes en
  `asientos_contables`, y queda excluida de `AsistenteIvaPage.tsx` (Asistente de IVA),
  `RentabilidadPage.tsx`, `DashboardGeneralPage.tsx` y `VincularFacturaModal.tsx`. Las facturas
  marcadas así que ya habían generado apuntes por error antes de que existiera el checkbox se
  corrigen insertando la reversa exacta de esos apuntes (mismo patrón que `rectificarAsientos`,
  hecho a mano para esas facturas puntuales) — el libro sigue cuadrando y sigue siendo insert-only,
  simplemente el efecto neto de esa factura en la contabilidad de la société es cero. **Auditoría
  2026-08-31:** una revisión encontró exactamente este patrón en `AC-2026-0020` (asientos del
  14/08 revertidos el 22/08) y lo marcó como hallazgo crítico por no estar documentado aquí — no es
  un error, es este mecanismo funcionando como está diseñado.
- **Cuenta PCG 686 (dotations financières) no es amortización** (corregido 2026-08-31): tanto
  `asientosContables.ts` (`esAmortizacion`) como `useComptaFrancia.ts` (`cargasExplotacion`)
  trataban cualquier cuenta que empezara por `68` como amortización de inmovilizado (contrapartida
  2801, dentro del resultado de explotación) — la 686 sí existe como opción real en
  `categorias.ts` y es una dotation financière, no de explotación: su contrapartida debe ser el
  banco (512) como cualquier gasto, y en el compte de résultat va en `cargasFinancieras`, no en
  `cargasExplotacion`. Corregido a comprobar `681` exactamente en vez de `68` como prefijo; añadido
  test de regresión en ambos ficheros.
- **Cita legal del IVA reducido español corregida** (2026-08-31): `mencionIvaReducida('IVA_10')`
  en `src/modules/finanzas/iva.ts` citaba *"artículo 279-0 bis del Código Fiscal Español"* — ese
  artículo es del Code Général des Impôts **francés** (copy-paste de la línea de TVA_10 sin
  actualizar), España no tiene un "Código Fiscal Español" con ese número. Corregido a
  **artículo 91.Uno.2.10º de la Ley 37/1992 del IVA**, la base legal real del tipo reducido para
  obras de renovación de vivienda en España. Este texto sale impreso en facturas/presupuestos
  reales con IVA_10 — revisar si algún documento ya enviado a un cliente español con IVA_10 antes
  de esta fecha lleva la cita antigua.
- **`normalizarTelefono` unifica formato nacional e internacional** (corregido 2026-08-31): antes
  solo quitaba caracteres no numéricos (`tel.replace(/\D/g, '')`), así que un mismo cliente
  guardado como `"0612345678"` en un sitio y `"+33612345678"` en otro generaba dos claves
  distintas y no cruzaba — la misma categoría de bug que ya se corrigió varias veces en el funnel
  de Solicitudes (ver más arriba, 2026-08-19). Ahora se queda con los últimos 9 dígitos (núcleo
  del número, igual en España y Francia), lo que unifica automáticamente nacional/internacional de
  ambos países sin necesidad de detectar el prefijo.
- **Auditoría profunda del CRM, primera ronda** (2026-08-31): primera auditoría completa (código +
  seguridad + integridad de datos + lógica de negocio + fiscalidad) hecha con 4 subagentes en
  paralelo. Sin hallazgos críticos ni altos de seguridad (RLS, CORS, secretos, inyección — todo
  limpio). Corregido en esta ronda, además de lo ya documentado arriba: precio unitario negativo
  sin validar en líneas de presupuesto/factura normal (ahora clamped a 0, igual que ya se hacía con
  cantidad); export anual del embudo (`DashboardPage.tsx`, `exportarRegistroCompleto`) no filtraba
  `eliminado_en` en presupuestos, podía sacar nombre/email real de un presupuesto ya en papelera;
  3 sitios que limpian `visitas.google_event_id` sin comprobar el error de Supabase (violaba la
  regla obligatoria del §1 de este documento); Inmovilizado no validaba `duracion_anios > 0` en el
  formulario (podía romper "Generar dotación" con un error de división por cero). **Documentado
  como ya conocido, no se tocó:** `documento_eventos`/`movimientos_banco` de una factura no se
  borran en la purga RGPD (`ClientePrivacidadTab.tsx`) a propósito, ligados a la factura
  anonimizada en vez de eliminarse — mismo criterio que "facturas nunca se borran" de arriba.
- **`/code-review ultra` en la misma auditoría** (2026-08-31): encontró además una regresión real
  del propio fix de precio negativo de arriba — `lineaDeduccionAcomptes` (factura final tras
  acomptes) inserta a propósito una línea con `precio_unit` negativo y `referencia: 'ACOMPTE'`
  incluso en una factura `normal`, y la validación nueva la bloqueaba; corregido excluyendo esa
  referencia del check tanto en `validarLineas` como en el clamp de `LineasEditor.tsx`. También:
  mismo problema de `precio_unit_max` (input "Precio hasta" de un presupuesto orientativo) sin
  clamp ni validación — corregido igual que `precio_unit`, más el check de que el máximo no sea
  menor que el mínimo. Y `documenso-webhook/index.ts` tiene su propia copia de
  `normalizarTelefono` (Deno no puede importar `clientes/types.ts`) que se había quedado con la
  versión antigua sin `.slice(-9)` — corregida igual que el resto.
  **Falso positivo del review en la nube, a corregir por higiene de git:** marcó
  `src/modules/visitas/horarioVisita.ts` y `VisitaReprogramarPage.tsx` como inexistentes/build
  roto — ambos existen y compilan bien en local (`tsc -b` + `vite build` verificados), pero nunca
  se han comiteado (`git status` los marca `??`); el review en la nube solo ve lo comiteado. Si se
  hace push tal cual sin añadirlos, CI y el despliegue sí fallarían de verdad por esto — hay que
  comitearlos antes de empujar la rama.
- **Recuadro de cliente/potencial editable en VisitaForm.tsx, y división automática de
  nombre/apellidos** (2026-09-02): antes, al elegir un cliente o potencial ya existente, el
  recuadro resumen era de solo lectura (para un potencial completo solo se podía rellenar el
  campo "Apellidos", que `ClientePotencial` nunca trae) — la única forma de corregir un dato mal
  escrito era "Cambiar", que borra la selección entera (hallazgo real de Gabriel). Ahora el
  recuadro tiene un botón "Modificar" que pide confirmación (`useConfirmar`, "el cambio se
  guardará de forma permanente en esta visita") y, al aceptar, despliega los 4 campos
  (nombre/apellidos/teléfono/email) editables ahí mismo, con "Listo" para volver al resumen. Si
  a un potencial solo le falta el apellido, se sigue pidiendo sin confirmación (no es "modificar"
  un dato correcto, es completar uno que falta). Nuevo `dividirNombreCompleto()` en
  `clientes/types.ts` (primera palabra = nombre, resto = apellidos — sin mejor heurística
  disponible sin depender de un servicio externo) aplicado tanto al elegir un potencial
  (`aplicarPotencial`) como al `prefill.nombre` que llega de una solicitud/planning, para no tener
  que rellenar los apellidos a mano en la mayoría de los casos.
- **Aviso previo de "visita mañana" en la campana de notificaciones, y recordatorios de Calendar
  por popup en vez de email** (2026-09-02): hasta ahora el único aviso de que había una visita
  agendada era el email que manda `notificar-visita` al equipo al crearla/reprogramarla — ningún
  recordatorio cercano a la fecha, ni en la app ni en el móvil (hallazgo real de Gabriel: le llegó
  un email de aviso en vez de la notificación normal del móvil que le salía antes al poner un
  recordatorio a mano en Google Calendar). Dos correcciones independientes: (1) la campana
  (`useNotificaciones.ts`) tiene ahora un aviso "Visita mañana: Nombre — HH:MM — Dirección" para
  cualquier visita `Pendiente` con `fecha_visita` = mañana (se autocompleta solo al día siguiente,
  igual que el resto de avisos) — solo visible con el CRM abierto en el navegador, no es una
  notificación push del sistema. (2) `recordatoriosVisita()` en `googleCalendar.ts` creaba los
  recordatorios del evento (1 día antes + el mismo día a las 8:00) con `method: 'email'` en vez de
  `method: 'popup'` — por eso llegaba un correo en vez de la notificación nativa de la app de
  Calendar en el móvil. Corregido a `'popup'`, pero **solo afecta a visitas creadas o
  editadas/reprogramadas a partir de ahora** — los eventos ya existentes en Calendar se quedan con
  el recordatorio por email tal cual (decisión explícita de Gabriel: no merece la pena tocarlos a
  mano uno a uno).
- **Idioma en el título del evento de Google Calendar** (2026-09-03): `construirEventoPayload()`
  en `googleCalendar.ts` añade ahora "(Francés)"/"(Español)" al final del título del evento
  (`etiquetaIdiomaTitulo()`) según `visita.idioma` — para que Ricardo, que no habla francés, sepa
  de un vistazo en el propio Calendar si tiene que ir acompañado a esa visita, sin abrir la
  descripción completa del evento (petición de Gabriel). Igual que los dos cambios anteriores de
  Calendar, solo afecta a visitas creadas o reprogramadas a partir de ahora.
- **KPI de visitas del mes con desglose, y "Solicitudes & Seguimiento" reorganizado** (2026-09-06):
  (1) la tarjeta "Visitas este mes" de Inicio añade una línea pequeña con el desglose por
  `visita.estado` ("X realizadas · Y pendientes"), además del dato de progreso de pipeline que ya
  tenía. (2) Las pestañas "Solicitudes entrantes" y "Respuestas a presupuestos" se fusionan en una
  sola, **"Solicitud de presupuesto"** — Gabriel no usaba la segunda como algo aparte y las
  respuestas ya se ven junto a las solicitudes de siempre. Ambas fuentes (tabla `solicitudes` y
  presupuestos con respuesta detectada por `revisar-gmail`) se combinan en una única tabla
  (`FilaUnificada` en `SolicitudesPage.tsx`, ids con prefijo `sol:`/`seg:` para poder seleccionar
  filas mixtas y repartir la selección entre las mutaciones que correspondan al ejecutar una
  acción masiva); una respuesta a presupuesto se etiqueta siempre como tipo "presupuesto
  orientativo" en la columna "Solicita", reutilizando esa misma columna en vez de un eje de
  "origen" nuevo. (3) Nueva pestaña **"Pendientes de enviar"**: columnas nuevas en `presupuestos`
  (`mensaje_pendiente_texto`, `mensaje_pendiente_enviado_en`) para trackear mensajes de
  WhatsApp/SMS ya redactados pero sin confirmar como enviados — el CRM no los envía (no hay
  integración real de WhatsApp), es solo un recordatorio manual para no perder de vista a clientes
  que entran por WhatsApp o llamada, canales que no dejan rastro de email. (4) `tipo_solicitud` se
  autodetecta ahora también por palabras clave del propio comentario/tipo de reforma para los
  formularios (Landbot/WordPress/EmailJS — `detectarTipoSolicitudDesdeTexto` en
  `revisar-gmail/index.ts`), no solo por el asunto en conversaciones directas como antes; si no hay
  ninguna señal clara sigue quedando `null` ("sin determinar"), no se fuerza una clasificación
  dudosa. **Cuidado real encontrado en pruebas de navegador de esta misma ronda**: el badge nuevo
  de "Pendientes de enviar" en `Sidebar.tsx` usaba la misma `queryKey` que la pestaña pero con un
  `select` más corto (solo `id`) — Tanstack Query comparte una única caché por `queryKey` entre
  todos los componentes, así que pisaba silenciosamente los datos completos y la tabla se quedaba
  con numero/cliente/mensaje en blanco. Corregido a pedir las mismas columnas en los dos sitios,
  mismo patrón que ya usaba a propósito `seguimientosParaBadge`/`respuestas-pendientes`. Regla a
  tener en cuenta para cualquier badge nuevo del Sidebar que comparta `queryKey` con otra pantalla.
- **Vista de detalle para "Pendientes de enviar"** (2026-09-07, ampliada el mismo día): al hacer
  clic en una fila de esa pestaña se abre `PendienteEnvioDetalle.tsx` (mismo patrón de página
  completa que `SolicitudDetalle.tsx`, no un modal ni pestaña nueva del navegador), en layout ancho
  de dos columnas (`grid-cols-[1fr_360px]`, mismo patrón que `DocumentoDetalleInline.tsx` — la
  primera versión usaba `max-w-2xl` centrado y quedaba demasiado vertical en desktop). Incluye:
  - Aviso de advertencias arriba del todo si falta teléfono/email/visita vinculada/mensaje.
  - El mensaje completo con botón "Copiar", y debajo un aviso fijo recordando adjuntar el PDF —
    **el texto del mensaje en sí nunca ofrece el PDF como algo a mandar después** ("te lo hago
    llegar en PDF"), siempre lo da por ya adjunto ("Te adjunto el presupuesto en PDF"), porque
    Gabriel copia el texto y adjunta el PDF en el mismo envío, nunca por separado — ver
    [[feedback_mensaje_whatsapp_asume_pdf_adjunto]].
  - La `nota_interna` del propio presupuesto (reutilizada tal cual — mismo campo que ya edita
    `DocumentoDetalleInline.tsx`, no una columna nueva), **de solo lectura por defecto**
    (renderizada con `parsearTextoEnriquecido`, negrita/viñetas incluidas) — un botón "Modificar"
    pide confirmación (`useConfirmar`, "el cambio se guarda de forma permanente") y solo entonces
    cambia a modo edición con `EditorTexto` (el mismo editor WYSIWYG de negrita/viñetas ya usado en
    Visitas), con botones Guardar/Cancelar.
  - La visita técnica vinculada si existe (fecha/hora/estado/zona/dirección), una sección
    "Relaciones" con enlace directo al presupuesto (mismo patrón que otras fichas), y los botones
    "Marcar como enviado"/"Volver a pendiente"/"Quitar de pendientes".
  - La tabla de la pestaña ganó columnas **Zona** (de la visita vinculada, con sufijo ES/FR) y
    **Estado** (badge Enviado/Pendiente) — para esto la tabla dejó de filtrar solo los pendientes
    (`queryKey` nueva `['presupuestos', 'mensajes-envio']`, separada a propósito de
    `['presupuestos', 'pendientes-envio']` que sigue usando el badge/KPI — mismo motivo que el bug
    de caché compartida de más arriba: no basta con las mismas columnas si el filtro de filas
    también es distinto).
- **Codificación MIME de los asuntos de email (`codificarCabeceraMime`) — avisos del CRM que caían en
  spam** (2026-09-21): desde que los envíos automáticos salen por SMTP de Hostinger con `denomailer`
  (2026-09-19), cualquier asunto con caracteres no ASCII (tildes, ñ, el guion largo "—", el punto medio
  "·") lo codificaba la propia librería en Q-encoding con espacios sin codificar y, si la palabra
  codificada pasaba de 74 caracteres, con un salto de línea en medio de la cabecera — el servidor daba
  por terminadas las cabeceras ahí, From/To/Content-Type acababan dentro del cuerpo y Gmail mandaba el
  mensaje a Spam con el cuerpo en crudo (hallazgo real de Gabriel: aviso interno "Visita agendada — Kepa
  Etxeburua García · 2026-09-22 18:00", único aviso interno enviado desde el cambio a SMTP; los
  "pendientes urgentes" diarios llegaban bien porque su asunto es ASCII puro). SPF/DKIM/DMARC del
  dominio estaban correctos — no era reputación, era un mensaje malformado. Corregido en las 6 funciones
  que envían por SMTP (`notificar-visita`, `alerta-diaria`, `documenso-webhook`, `enviar-resena-email`,
  `agenda-diaria-ricardo`, `recordatorio-visita`, misma copia en cada una porque no pueden importarse
  entre sí): `codificarCabeceraMime()` codifica asunto y nombre del remitente en RFC 2047 Base64 por
  trozos de ≤ 45 bytes separados por espacio, y `denomailer` deja pasar tal cual lo que ya es ASCII.
  **Regla**: cualquier función nueva que use `SMTPClient` debe pasar `subject` y el nombre del `from`
  por esa misma función — nunca el texto con acentos directo.
- **Auditoría profunda de la cadena contable + rediseño a `pagos_factura` (régimen de cobro real)**
  (2026-09-08): auditoría con 5 subagentes en paralelo sobre Gastos↔asientos, Facturas↔asientos,
  Asistente de IVA, declaración anual y verificación SQL directa contra producción — encontró
  **`AC-2026-0021`** (acompte de Bea Vangheluwe, 15.707,59 €, ya cobrada) sin ningún asiento
  contable: causa raíz real, no un caso aislado — tanto `FacturaForm.tsx` como `GastoForm.tsx`
  disparaban el registro del asiento como una promesa "fire and forget" (sin `await`) justo antes
  de cerrar el formulario, una carrera real entre cerrar/navegar y que la escritura terminase.
  Corregido insertando sus 5 asientos retroactivos (creación + cobro, verificado que el libro sigue
  cuadrando) y unificando `FacturaForm.tsx`/`GastoForm.tsx` en un único flujo `await`ado (crear y
  editar ya no son dos ramas con lógica distinta — `rectificarAsientos` es un no-op si nunca hubo
  asiento previo, así que es seguro llamarlo siempre).
  **`asientosContables.ts` — apuntes con signo correcto:** nueva función `apunte()` que registra
  cada línea en su lado natural (debe/haber) según el signo del importe, en vez de escribir
  debe/haber negativos o simplemente omitir la línea — arregla de raíz el descuadre real de las
  facturas rectificativas con IVA (la línea de TVA collectée se saltaba entera por un guard
  `iva > 0` que fallaba con IVA negativo). `rectificarAsientos()` ya no recibe una fecha
  aproximada del llamador — lee la fecha REAL de cada apunte que reversa, necesario ahora que un
  mismo evento puede tener varios apuntes en fechas distintas (ver más abajo).
  **Tabla `pagos_factura`** (un pago real = una fila, con su propia fecha e importe): reemplaza a
  `facturas.monto_pagado`/`fecha_pago` como fuente de verdad de CUÁNDO entró cada cobro — esos dos
  campos ahora son DERIVADOS (suma y última fecha de los pagos) y se recalculan en cada mutación,
  se mantienen solo por compatibilidad con todo lo que ya los lee/ordena/filtra. Antes, una factura
  cobrada en dos meses distintos (p. ej. 50 % en marzo, 50 % en abril) perdía la fecha del primer
  cobro real: "Registrar pago" sobrescribía esos dos campos cada vez. `asientos_contables` ganó una
  columna `pago_id` para poder reversar/regenerar UN pago concreto sin tocar los demás cobros de la
  misma factura. `RegistrarPagoModal.tsx` es ahora un historial (lista de pagos + alta de uno nuevo
  + baja de uno concreto con su propia reversa), no un formulario que sobrescribe un único importe.
  **Papelera de facturas**: mover una factura de Francia a la papelera ahora reversa sus asientos
  (creación + cobro de cada pago); restaurarla los regenera con los datos tal cual quedaron
  guardados (recorriendo `pagos_factura`, no un único cobro acumulado) — antes una factura
  papelera'd seguía contabilizada al 100 % en Libro Diario/Mayor/Résultat.
  **Régimen de TVA — al cobro, no a la emisión** (confirmado por Gabriel: "la tva siempre se
  declara al cobrarla nunca antes", sin *option pour les débits* presentada, que es además el
  régimen legal por defecto para *prestations de services*): `AsistenteIvaPage.tsx` (CA3) calcula
  ahora la base gravable de ventas por fecha real de PAGO (`pagos_factura`), no de emisión — una
  factura sin cobrar no aparece en ninguna declaración hasta que se cobra, y un cobro parcial solo
  aporta esa parte. Las facturas rectificativas (notas de crédito) siguen reconociéndose por fecha
  de EMISIÓN a propósito (una nota de crédito no se "cobra", corrige la base ya declarada). El
  compte de résultat/bilan de `useComptaFrancia.ts` (Liasse Fiscale) sigue en base DEVENGO desde
  `asientos_contables` a propósito — el P&L francés usa devengo aunque la TVA se declare al cobro,
  son cosas distintas en la práctica real francesa. Duplicación de la tasa estándar (20 %) entre
  `asientosContables.ts` y `AsistenteIvaPage.tsx` corregida derivándola de `TIPOS_IVA` (`iva.ts`) en
  vez de dos literales `0.2` independientes.
  **Mismo rediseño propagado a todo lo que agrega ingresos por período** (mismo bug de fondo:
  atribuir todo a la última fecha de pago tecleada): `ResultadoPage.tsx`, `DashboardContablePage.tsx`,
  `LibroIngresosPage.tsx` (ahora una fila por pago real, no por factura), `DashboardGeneralPage.tsx`
  ("Ingresos Francia/España (período)") y el gráfico de ingresos/gastos de la Home (`InicioPage.tsx`)
  migrados a `pagos_factura`. `RentabilidadPage.tsx` y los KPI "históricos" (sin corte de período,
  en `DashboardGeneralPage.tsx`/`InicioPage.tsx`) no necesitaban cambio — `monto_pagado` acumulado
  sigue siendo exacto cuando no se corta por fecha. El IS (`useResultadoEjercicio.ts`, usado por
  `TabIS.tsx`/`TabSalarioDividendos.tsx`) tampoco — ya calculaba en devengo puro por `fecha_factura`
  (nunca leyó `fecha_pago`/`monto_pagado`), consistente con que el IS francés se calcula sobre
  resultado contable, no sobre caja; su divergencia con `useComptaFrancia` es preexistente y ya
  estaba documentada en la propia FAQ de `TabLiasseFiscale.tsx`.
  **Conciliación bancaria** (`VincularFacturaModal.tsx`, hallazgo CRÍTICO — un cobro conciliado por
  banco, la vía más fiable de todas, quedaba invisible para Libro de Ingresos/Resultado/Asistente
  de IVA porque sobrescribía `facturas.monto_pagado` directamente sin pasar por `pagos_factura`):
  ahora inserta su propio pago con `creado_por: 'Conciliación bancaria (OFX)'`. `movimientos_banco`
  ganó una columna `pago_id` para que "Deshacer" en `BancoPage.tsx` reverse el pago concreto (antes
  solo desmarcaba el movimiento sin tocar nada del lado de la factura, limitación documentada y
  ahora cerrada).
  **Duplicado sin corregir encontrado y unificado**: `DocumentoDetalleInline.tsx` tenía su PROPIA
  copia de "Quitar registro de pago", independiente de `FacturasPage.tsx` y sin ninguna de estas
  correcciones — prueba viva de que esta lógica estaba duplicada en dos sitios. Extraída a
  `src/lib/pagosFactura.ts` (`rectificarAsientosFacturaSiHaceFalta`, `vaciarPagosFactura`), única
  implementación reutilizada por ambos.
  **Inmovilizado enlazado automáticamente** (antes solo un aviso KPI "Inmovilizado sin vincular"):
  `GastoForm.tsx` muestra un campo "Duración de amortización" cuando la cuenta elegida es del grupo
  Immobilisations, y al guardar da de alta (o mantiene sincronizado si ya existía) el activo en
  `inmovilizado` en el mismo paso — cierra el hallazgo real de que comprar un activo como Gasto
  normal nunca se enlazaba con el bilan/Liasse Fiscale (que solo leen la tabla `inmovilizado`,
  nunca las cuentas 20/21/23 del libro diario).
  Backfill único sobre datos reales: `pagos_factura` empezaba vacía, así que se migraron las 2
  únicas facturas con `monto_pagado` ya registrado (incluida `AC-2026-0020`, `estructura_anterior`,
  sin generar asiento nuevo — su ledger ya estaba correctamente reversado a neto cero) y se vinculó
  el `pago_id` a los asientos de `AC-2026-0021` insertados en esta misma ronda.
- **Petición de reseña automática al cerrar una obra** (Edge Function `resena-automatica`, cron
  `resena-automatica-diaria` a las 07:00 UTC, 2026-09-24): sustituye el paso manual del banner de
  Inicio para el caso normal. Cada mañana (1) envía las peticiones programadas la víspera llamando a
  `enviar-resena-email` (misma plantilla, mismo enlace medible, misma marca `resena_enviado_en`), y
  (2) programa las nuevas: facturas normales cobradas hace exactamente `resenas.diasEspera` días
  (**5**, decisión de Gabriel — antes 3; el banner y la campana usan el mismo valor), con email de
  cliente y sin reseña pedida. El envío real siempre espera a la ejecución del día siguiente: esas
  24 h son el margen para cancelarlo — la campana avisa "Reseña automática programada para X" con
  enlace a la factura, y la ficha de la factura tiene "Cancelar reseña automática" en el menú.
  Columnas nuevas `facturas.resena_auto_estado` (`programada`/`enviada`/`cancelada`/`revisar`) y
  `resena_auto_programada_en`. **No programa** (queda en `revisar`, aviso urgente en la campana) si
  la obra tiene una factura rectificativa posterior o notas de cliente no de sistema en los últimos
  7 días — ahí decide Gabriel a mano desde el banner. Las facturas cobradas antes del 2026-09-24
  no entran (ventana de 3 días sobre `fecha_pago`), siguen solo por el banner. El mensaje de
  cortesía a los 6 meses sigue siendo manual a propósito. Verificado con una ejecución real
  (200, sin candidatas ese día) — el primer envío real todavía no ha ocurrido.
- **Teléfonos siempre en formato internacional** (2026-09-25, petición de Gabriel): `formatearTelefonoVisual()`
  (`clientes/types.ts`) devuelve ahora `+34 659 88 47 06` / `+33 6 87 52 40 12` en vez del formato
  nacional sin prefijo que tenía desde el 2026-09-15. Lo usan la ficha/lista de clientes, el buscador,
  la descripción del evento de Google Calendar y (copia propia, no puede importar) el aviso al equipo de
  `notificar-visita`. **Un número de 9 dígitos sin prefijo es ambiguo y nunca se adivina** — ni siquiera
  por el país de la visita: el cliente puede ser español, con obra en Francia y móvil francés (caso real,
  Ricardo no conseguía llamarle desde su móvil español). Por eso `VisitaForm.tsx` exige el prefijo al
  guardar (`tieneCodigoPais`, error "Añade el prefijo del país: +34 o +33") y guarda `visitas.telefono`
  ya formateado; al editar una visita antigua sin prefijo lo pide una vez. `normalizarTelefono()` (últimos
  9 dígitos) no cambia, así que el formato nuevo cruza igual con los datos viejos. Solo afecta a visitas
  creadas/editadas desde ahora; los eventos de Calendar ya existentes no se tocan.
- **Visitas para el mismo día** (2026-09-25): `fechaMinima` de `VisitaForm.tsx` era "mañana" desde el
  commit inicial (sin decisión documentada) e impedía registrar una visita cerrada por WhatsApp para
  hoy mismo (caso real). Ahora la fecha mínima es hoy.
- **App instalable en el móvil con acciones rápidas** (`/rapido`, `src/modules/rapido/RapidoPage.tsx`,
  2026-09-25, petición de Gabriel): el CRM ya tenía manifest PWA; ahora `start_url` apunta a `/crm/rapido`
  y hay `shortcuts` (mantener pulsado el icono en Android) a `?accion=km|visitas|legal`. La pantalla es
  móvil-first con tres cosas y nada más: **Datos legales** (fr/es de `empresa_config`, cada dato se copia
  con un toque; se guarda una copia en `localStorage` para verlos sin cobertura), **Registrar
  kilometraje** (geolocalización del móvil → dirección por Geocoding de Google → km ida y vuelta con
  `calcularKmIdaYVuelta` → si está a ≤ 300 m de una visita de hoy se enlaza a ella → inserta el mismo
  gasto "pendiente de revisar" que el cierre automático de visitas, vía `insertarGastoKilometricoPendiente`
  en `gastoKilometrico.ts`, sin asiento contable hasta confirmarlo en Gastos) y **Visitas pendientes**
  (hoy y próximas, con enlace a Maps, `tel:` y ficha). Entrada "Acciones rápidas" en el Sidebar bajo
  Inicio. `public/sw.js` es un service worker mínimo (red primero para el HTML, caché primero para
  `assets/` e `icons/`, nada de Supabase/Google) registrado en `main.tsx` solo en producción — sin él la
  app instalada no abría sin cobertura. **En el teléfono la sesión ya no caduca a medianoche**
  (2026-09-30, decisión de Gabriel: iniciar sesión una vez y no volver a pedirla): `esTelefono()` en
  `src/lib/sesionTelefono.ts` (pantalla táctil con lado corto < 768 px — la pantalla física, no el ancho
  de la ventana) desactiva el cierre de `App.tsx`. El ordenador sigue cerrando la sesión a medianoche. En
  el teléfono dura hasta cerrarla a mano, cambiar la contraseña o borrar los datos de la app.
  **Desbloqueo con huella** (mismo día, `src/lib/bloqueoHuella.ts`, `PantallaBloqueo.tsx`,
  `rapido/AjusteHuella.tsx`): opcional, se activa desde `/rapido` (aviso "¿Activar desbloqueo con huella?" y
  línea al pie para quitarlo). Con ella activada, `App.tsx` muestra `PantallaBloqueo` al abrir la app y al
  volver tras más de 5 minutos en segundo plano; tras un login con contraseña no se pide. WebAuthn con el
  autenticador del móvil (`userVerification: 'required'`), solo en el cliente — es un candado local contra
  quien coja el móvil desbloqueado, no una verificación del servidor. "Entrar con contraseña" hace
  `signOut({ scope: 'local' })` (funciona sin red) y lleva al login. Sin probar todavía en un móvil real
  ni el permiso de ubicación ni la instalación; verificado solo tipado/lint/build.
  **Ampliación del mismo día:** en móvil (ancho < 768 px, `useEsMobil`) la pantalla principal del CRM ES
  `/rapido`: `InicioSegunDispositivo` en `App.tsx` redirige `/` → `/rapido` salvo que se haya pulsado
  "Ir al CRM completo" (marca de `sessionStorage`, `src/lib/crmCompletoMovil.ts`, que se borra al volver a
  `/rapido` y muere al cerrar la app). `/rapido` está fuera de `AppLayout` a propósito — sin menú lateral
  ni barra superior, con su propia cabecera y el botón "Ir al CRM completo" al pie. En escritorio `/` sigue
  siendo la Home de siempre y la entrada "Acciones rápidas" del menú lateral no se muestra (solo
  aparece en móvil, petición de Gabriel 2026-09-25).
  **Selector de país + reformateo en vivo** (mismo día): `TelefonoInput.tsx` (selector +34/+33 y
  número) sustituye a los tres `<Input type="tel">` de `VisitaForm.tsx`. Con el país elegido, lo tecleado
  se agrupa al momento (`formatearNucleoTelefono`, Francia 1-2-2-2-2 quitando el 0 nacional, España
  3-2-2-2) y se guarda ya en internacional (`telefonoInternacional`); pegar un número con prefijo coloca
  el selector solo. El selector arranca vacío a propósito (no se deduce del país de la obra) y la
  validación de guardado sigue pidiendo el prefijo si no se eligió.
  **Dos acciones rápidas más** (mismo día, `seccionesMedia.tsx`): **Foto de ticket** (cámara → imagen
  optimizada al bucket privado `justificantes` con la misma convención de path que `GastoForm.tsx` → gasto
  `estado_gasto = 'pendiente'` sin importe/cuenta/país, con el justificante adjunto y una nota opcional en
  la descripción; se completa y confirma desde Gastos, sin asiento hasta entonces — ojo, el filtro
  "Pendientes de revisar" de Gastos y el aviso diario los llaman "kilometraje" aunque ya no lo sean todos) y
  **Fotos de obra** (mismas obras que el desplegable de `/galeria` vía `cargarObrasDisponibles`, ficha creada
  al vuelo con `abrirOCrearFichaGaleria`, categoría antes/durante/después/detalle, mismo bucket público
  `galeria`, máximo 20 por obra). Atajo de icono nuevo "Foto de ticket" en el manifest.
- **Sincronización bancaria automática con Enable Banking** (Edge Function `banco-sync`, tabla
  `banco_conexiones`, cron `banco-sync-diario` a las 05:30 UTC, 2026-09-25, petición de Gabriel): sustituye
  a la importación manual OFX como vía principal (el OFX sigue disponible). Se conecta desde
  Contabilidad → Movimientos bancarios (`ConexionBancoPanel.tsx`): elegir banco → autorizar en la web del
  banco → vuelve a `/crm/contabilidad/banco?code=&state=` y se guarda la sesión. Cada sincronización
  descarga solo movimientos contabilizados (`BOOK`), deduplica por `fitid` (`eb:<cuenta>:<entry_reference>`)
  y guarda `origen = 'sincronizacion'` y `contraparte`. **Pagos** (débitos, en la Edge Function): si hay un
  único gasto con el mismo total en [-10, +3] días sin movimiento enlazado, se enlaza a ese; si no hay
  ninguno, se crea un gasto `estado_gasto = 'pendiente'` (Francia, EXENTO, sin cuenta, "revisar cuenta e
  IVA") que se confirma desde Gastos igual que el kilometraje — nunca asiento contable hasta confirmarlo;
  con varios candidatos el movimiento queda Pendiente. **Cobros** (créditos, en el frontend, porque el
  asiento de cobro solo existe allí): `conciliarCobrosAutomaticos()` en `src/lib/conciliacionBancaria.ts`
  vincula el cobro a su factura solo si exactamente una tiene ese importe PENDIENTE al céntimo (nunca
  rectificativas ni `estructura_anterior`); se ejecuta al sincronizar a mano y una vez por sesión en
  `AppLayout.tsx` (lo que descargó el cron de madrugada se concilia al abrir el CRM). La lógica del pago
  (pagos_factura + asiento) es la misma función que usa el vínculo manual de `VincularFacturaModal.tsx`.
  Rechazar/eliminar en Gastos un gasto enlazado suelta antes su movimiento (`Ignorado`/`Pendiente`) — antes
  la FK `movimientos_banco.gasto_id` impedía borrarlo. **Pendiente de Gabriel para que funcione**: crear la
  aplicación en enablebanking.com (producción, modo restringido vinculando la cuenta propia), registrar
  `https://ordonezrenov.com/crm/contabilidad/banco` como redirect URL y guardar `ENABLEBANKING_APP_ID` y
  `ENABLEBANKING_PRIVATE_KEY` (el .pem, PKCS#8) en Supabase → Edge Functions → Secrets. **Sin probar con el
  banco real**: no está confirmado que Enable Banking cubra la banca profesional de Crédit Agricole
  Pyrénées Gascogne (el selector lista los bancos disponibles). El consentimiento caduca a los ≤ 180 días y
  la pantalla pide reconectar.
- **Orden de las tablas con queryKey compartida** (2026-09-25, hallazgo real de Gabriel en Gastos: los
  gastos nuevos salían al final): la Home carga `['gastos']` sin `.order()` y Tanstack Query reutiliza esa
  caché en Gastos, así que el `.order()` de la propia pantalla no se aplicaba. Mismo bug que ya se corrigió
  en Facturas/Presupuestos. Ahora el orden se aplica en pantalla (no en el queryFn) en Gastos, Visitas,
  Libro diario, Inmovilizado, Proveedores y Clientes (`agruparClientes`). Regla: una tabla cuya queryKey la
  compartan otras pantallas debe ordenar en un `useMemo`, nunca fiarse del `.order()` del queryFn.
- **Auditoría de pantallas en blanco y lote de arreglos** (2026-09-26, tras el hallazgo real de Gabriel: la
  notificación de gastos dejaba el CRM en blanco). Cambios:
  - Rutas: la notificación de kilometraje apuntaba a `/finanzas/gastos` (nunca existió; Gastos vive en
    `/contabilidad/gastos`) y hay una ruta comodín `*` → Inicio en `App.tsx`. `/rapido` (fuera de `AppLayout`)
    tiene ahora su propio `Suspense` + `ErrorBoundary`, y Sidebar/Topbar/BuscadorGlobal van envueltos en
    `ErrorBoundary` — antes un error ahí o un fallo de carga tras un despliegue dejaba toda la app en blanco.
    `public/.htaccess` sirve `index.html` con `Cache-Control: no-cache` (el navegador seguía usando la versión
    anterior del CRM tras desplegar).
  - Cachés compartidas: Dashboard usaba `['proyectos','todos']` con solo 2 columnas y rompía Planning de obra
    ("Cannot read properties of undefined") al entrar después — ahora `['proyectos','resumen-dashboard']`.
    Igual con `['empresa_config']` en `SolicitudDetalle.tsx` y el select de solicitudes de las notificaciones
    (ahora `SELECT_SOLICITUDES`, con el presupuesto vinculado).
  - Fechas: `src/lib/fechas.ts` tiene `hoyLocalIso`/`isoLocal`/`isoHaceDias`/`sumarDiasIso`/`diasEntreIso`/
    `opcionesPlazoConActual`. `FacturaForm` restaba un día al vencimiento ("7 días" guardaba 6 y el selector
    salía vacío; "El mismo día" guardaba el día anterior — 6 facturas antiguas con 6 días se dejaron así por
    decisión de Gabriel). Los selectores de vencimiento/validez muestran siempre el plazo real aunque no sea
    una de las opciones. "Hoy" en hora local (no UTC) en facturas, pagos, gastos, acomptes, asientos,
    notificaciones, avisos, banner de cierre y KPIs de visitas.
  - Importes: formato "12 234,23 €" en todo el CRM (`formatearPrecio`, `formatearPrecioEntero`, y
    `formatearMiles` para ejes de gráficos) — ~145 `toFixed(2)} €` sustituidos. Regla: nunca `toFixed` + "€"
    para mostrar un importe.
  - Acomptes: referencia `AC-0N` (nº de acompte del presupuesto) y tipo de servicio (`Prestations de services
    BIC` / `Prestación de servicios`) prerellenados en `CrearAcompteModal.tsx`.
  - Estado de cobro del presupuesto (`presupuestos/estadoCobro.ts`, calculado, no guardado): Aceptado →
    "Primer pago recibido" → "Pagado" en la lista y la vista del presupuesto, a partir de sus facturas.
  - Documenso: Edge Function `documenso-descargar` (PDF firmado y certificado de firma vía
    `/envelope/{id}/certificate/download`, con caché en el bucket `presupuestos-firmados`), botones en la vista
    del presupuesto y en su menú. P-2026-0060 se firmó en la cuenta antigua de app.documenso.com y ya no se
    puede recuperar.
  - Visitas creadas directamente como "Realizada" generan su gasto de kilometraje; el borrado masivo de
    visitas avisa de los documentos activos (como el individual); el importe del kilometraje en `/rapido`
    se muestra en grande.
  - Edge Functions: `automatizaciones-crm` interpreta la hora de la visita en Europe/Paris (antes UTC, 2 h
    tarde en verano); comprobaciones anti-duplicados que ignoraban el error corregidas en
    `automatizaciones-crm`, `revisar-gmail`, `documenso-webhook` y `registrarEventoFunnel`.
  - La Supabase CLI del equipo está autenticada y enlazada: `npx supabase functions deploy <nombre>
    --project-ref mhbicdrquinlwhasrvgo --use-api` despliega desde el fichero sin transcribirlo al MCP.
- **Sincronización bancaria con open-banking.io — preparada, SIN activar** (2026-09-26, decisión de
  Gabriel: "prepara todo pero de momento no lo haremos"). El modo gratuito de Enable Banking excluye cuentas
  de empresa (la cuenta de Crédit Agricole está a nombre de la EURL, aunque sea una cuenta "normal"), así
  que el proveedor elegido es open-banking.io (Tatic ApS, Dinamarca, revendedor de Enable Banking, 3 €/mes,
  admite empresas y lista "Crédit Agricole Pyrénées Gascogne" en beta). `banco-sync` tiene los dos
  proveedores: usa open-banking.io si existe el secreto `OPENBANKING_IO_CREDENTIALS` (el contenido entero
  del `credentials.json` exportado desde su app: `apiBaseUrl`, `apiKey`, `encryptionKey.privateKey`), si no
  Enable Banking, y si no ninguno (estado actual: `configurado:false`, el cron no hace nada). Con
  open-banking.io la cuenta se conecta y se renueva (~90 días) en su web; el CRM solo sincroniza:
  `POST /api/sync` (uid de cada cuenta descifrado en local) + `GET /api/accounts` y
  `/api/accounts/{id}/transactions`. Todos los datos llegan cifrados (ECDH P-256 → HKDF-SHA256 →
  AES-256-GCM, versión 0x01, info `bank.core.ci/zk/v1`, salt de 32 ceros) — `descifrarObio` verificado
  con una prueba de ida y vuelta contra la especificación de su cliente oficial
  (github.com/open-banking-io/clients). fitid `obio:<id>`; conexiones con `proveedor='openbanking_io'`.
  "Sincronizar ahora" reenvía IP/navegador (`presente: true`) porque algunos bancos exigen al titular
  presente. **Sin probar contra la API real** (no hay cuenta): la primera sincronización tras activarlo
  hay que revisarla.
- **Todos los gastos van a Francia** (2026-09-26, Gabriel: los registra siempre con la cuenta y el nº de TVA
  intracomunitario de la EURL, aunque el gasto sea en España). `GastoForm.tsx` ya no tiene selector de país
  (fijo "Francia — EURL", tipo por defecto TVA 20 %), el proveedor ya no cambia el país, un duplicado nace en
  Francia y la foto de ticket de `/rapido` también. Los gastos antiguos registrados como España conservan su
  país al editarse (no se cambia la contabilidad en silencio). Nota en el formulario: el IVA español de un
  ticket de España (p. ej. gasolineras, que lo cobran siempre aunque se dé el nº de TVA intra — confirmado
  por Gabriel) sí se paga pero no es deducible en la CA3 francesa: se registra «Exento» con el total pagado
  (en gastos «Exento» significa «sin TVA francesa deducible»; el IVA pagado queda como mayor coste), o
  «Intracomunitaria» solo si el proveedor facturó sin IVA con el nº de TVA intra de la EURL. Los gastos automáticos (kilometraje,
  banco) ya se creaban en Francia.
- **`/rapido` sin conexión** (2026-09-28, petición de Gabriel): kilometraje, foto de ticket y fotos de obra
  hechos sin cobertura se guardan en el móvil (IndexedDB, `src/modules/rapido/colaOffline.ts`) y se envían
  solos al volver la red con las MISMAS funciones que el envío directo (`envios.ts` — la cola no tiene lógica
  de negocio propia). El km guarda coordenadas + fecha del momento; dirección y km se calculan al enviarse.
  Visitas pendientes y obras de la galería se muestran desde la última copia guardada (`copiaLocal.ts`).
  `AvisoCola.tsx` (cabecera de `/rapido`) muestra "Sin conexión · N pendientes", "Enviar ahora", errores por
  envío y "Descartar". La cola solo se procesa con `/rapido` abierta. `useAuth.ts`: sin red y con el token
  caducado, `getSession()` devuelve null y salía el login — ahora usa la sesión guardada **solo si es de hoy**
  (`crm_sesion_fecha`), para no saltarse el cierre a medianoche; tras medianoche sin red sigue saliendo el
  login — salvo en el teléfono (2026-09-30), donde no hay cierre a medianoche y vale la sesión guardada de
  cualquier día. Sin probar todavía en un móvil real.
- **Datos legales obligatorios en Gastos y desglose del Asistente de IVA** (2026-09-29, petición de Gabriel):
  `validarGasto()` (`finanzas/gastos/validarGasto.ts`, con tests) se aplica a todo gasto que acaba `pagado`
  (nuevo, editado o confirmado): fecha, cuenta, importe > 0, proveedor y justificante siempre; nº de factura
  del proveedor y su SIRET/nº TVA/NIF (campo `identificador` de su ficha) solo si pasa de 150 € HT o es
  intracomunitario/importación (umbral francés de factura simplificada, decisión de Gabriel). Kilometraje y
  amortizaciones (681) solo piden fecha, cuenta e importe. Un gasto pendiente puede guardarse incompleto
  (no se contabiliza). "Registrar pago" de un pendiente que no es de kilometraje (ticket de `/rapido`, pago
  detectado por el banco) ya no lo confirma directamente: abre `GastoForm` con `confirmarPago`, que valida
  y, al guardar, lo pasa a pagado y genera su asiento. En el Asistente de IVA, las líneas con datos (A1, B2,
  A4, E2, 08, 9B, 17, 19, 20, 24) se despliegan al pulsarlas con los cobros/rectificativas (enlace a la
  factura) o gastos que las componen; la suma del desglose es el total de la línea. El Asistente ya no lee
  gastos `pendiente` (no están contabilizados). La pantalla "Iniciar planning" usa ahora las zonas de
  Configuración en vez de una lista fija sin Biarritz/Ciboure/Biriatou/Guéthary.
- **Auditoría de contabilidad y fiscalidad y arreglos** (2026-09-29, 4 revisiones en paralelo; Gabriel es su propio
  gestor y el CRM es la contabilidad oficial de la EURL). Cambios de criterio contable (todos con tests en
  `asientosContables.test.ts`, `calculos.test.ts`, `fec.test.ts`):
  - **Acomptes → 4191** (anticipos recibidos), no 706: la venta entra con la factura final, cuya línea `ACOMPTE`
    salda 4191. **TVA sur encaissements en el libro**: la TVA de una factura queda en 44574 al emitirla y pasa a
    44571 con cada cobro (`tvaDeCobro`); las rectificativas van directas a 44571. **Kilometraje → 455** (cuenta
    corriente del gérant), no 512. **Amortizaciones → 28xx del activo** (`cuentaAmortizacionDe`), no 2801. Los
    asientos ya existentes se reclasificaron por SQL el mismo día (el libro sigue cuadrando). Consecuencia: hasta
    que se emitan las facturas finales, el résultat del libro solo recoge 550 € de ventas y los gastos de obra —
    al cierre hará falta valorar las obras en curso (en-cours) si siguen abiertas.
  - **Anulación por saldo neto** (`construirAsientosRectificacionNeta`): `rectificarAsientos` ya no reversa "el
    último lote" (guardar AC-2026-0020 volvía a contabilizar 15.707,59 €) sino el neto de todo el histórico por
    (pago, cuenta, fecha). `recontabilizarFactura` (`pagosFactura.ts`) regenera emisión y cobros juntos al guardar
    una factura y al restaurarla de la papelera. Las facturas de Francia de la EURL ya **no pueden ir a la
    papelera** (`motivoNoPapeleraFactura`): se anulan con rectificativa. El estado de cobro es solo lectura en
    `FacturaForm` (sale de los pagos); `RegistrarPagoModal` no admite pagos por encima de lo pendiente; la
    conciliación bancaria "reserva" el movimiento antes de crear el pago (evita cobros duplicados).
  - **Libro diario/mayor**: `useAsientosContables` carga todo por páginas (antes límite de 1.000 filas); el mayor
    y el CSV de Edifiscale van por ejercicio (clases 6/7 del ejercicio, balance acumulado al cierre) y el CSV
    exporta **saldos** como el modelo de Edifiscale. **Export FEC** (`src/lib/fec.ts`, botón en Libro diario):
    18 columnas, ISO 8859-15, `SIRENFECAAAAMMJJ.txt`. Aviso en Libro diario de documentos sin asiento.
  - **Fiscalidad desde el libro**: `useResultadoEjercicio` y `useEvolucionAcumulada` calculan desde
    `asientos_contables` (sin acomptes, estructura_anterior, inmovilizado comprado ni gastos pendientes).
    `useLiasse` (liasse y cierre) calcula el IS sobre el résultat del libro — la liasse ya cuadra consigo
    misma — y avisa si falta registrar rémunération/cotisations (Gastos 641/646). Bilan desde el libro (411,
    crédito/deuda de TVA, 4191, 455); la reserva legal ya no se suma dos veces. `gerant_config.remuneracion_desde`
    = 2026-10-01 (decisión de Gabriel: cobra desde octubre). TNS con la **assiette única** real (revenu brut =
    rémunération + cotisations, −26 %). Plazo de la liasse = 2º día hábil tras el 1 de mayo + 15 días (19/05/2027);
    renta del gérant en zona 3 (≈4 de junio). "Salario vs Dividendos" proyecta el beneficio al ejercicio completo.
  - **TVA (CA3)**: el último día del mes ya entra (antes se perdía por UTC); la base y la TVA de B2/A4 van dentro de
    la línea 08; las rectificativas van en B5 y línea 21 (nunca en negativo); al declarar se guarda la CA3
    (`declaraciones_iva.datos`) y se avisa si luego cambia. Condiciones generales FR: nuevo artículo 18 con la
    certificación del cliente para el 10 % (obligatoria desde 2025, sin cerfa) y la factura lo recuerda.
    Decisión de Gabriel: los tickets españoles con IVA se siguen registrando con TVA 20 % (contra la advertencia
    de la auditoría: el IVA español no es deducible en la CA3 francesa).
  - **Pantallas**: resultados sin IVA en Dashboard contable/general y Rentabilidad; "Tipo de obra más rentable"
    por lo facturado (no por presupuestos aceptados); previsión de tesorería sin contar dos veces lo facturado;
    Facturas muestra "Facturado" (no "Ingresos") y sin estructura_anterior; la tarjeta de IVA de Inicio es de un
    solo país y por cobro; los gastos pendientes no cuentan en ningún total. La purga RGPD **ya no borra gastos ni
    justificantes** (se conservan 10 años): los desvincula de la visita y anonimiza la descripción del kilometraje.
- **Avisos de respuestas de clientes solo con la visita abierta** (2026-09-30, petición de Gabriel): la
  campana (`useNotificaciones.ts`) ya no avisa de "Respuesta de cliente a revisar" (presupuestos) ni de
  "Respuesta de cliente a solicitud" si la visita vinculada está Realizada/Cancelada, ni si el presupuesto ya
  está Aceptado/Rechazado — salían siempre los mismos 13 avisos, y su vista en Solicitudes ya no existe desde
  el 2026-09-16. El select de `['presupuestos', 'respuestas-pendientes']` vive ahora en
  `SELECT_RESPUESTAS_PRESUPUESTO` (`solicitudes/types.ts`), compartido por Sidebar y notificaciones.
- **Auditoría completa del CRM y arreglos** (2026-10-01, informe en `docs/auditorias/2026-10-01-auditoria-completa.md`).
  Reglas nuevas que cualquier cambio futuro tiene que respetar:
  - **Pagos de facturas**: toda escritura pasa por `src/lib/pagosFactura.ts` (`registrarPagoFactura`,
    `anularPagoFactura`, `vaciarPagosFactura`, `recalcularCobroFactura`). Un pago nunca se borra: se anula
    (`pagos_factura.anulado_en`) y todas las lecturas filtran `.is('anulado_en', null)`. El pago y su asiento van
    juntos (si el asiento falla, el pago se anula). Las rectificativas admiten reembolsos (pagos negativos) y su
    estado es `Aplicada`/`Reembolsada`, nunca pendiente de cobro.
  - **Numeración de facturas**: la asigna la base de datos en el INSERT (trigger `asignar_numero_factura`), con series
    por emisor (Francia `F`/`AC`/`R`, España `FE`/`ACE`/`RE`), salta números ocupados y exige orden cronológico.
    Nunca generar el número en el cliente. **Una factura numerada no se edita** (trigger `proteger_factura_emitida`):
    importes, fecha, IVA, país y tipo solo se corrigen con rectificativa; en el formulario solo son editables título,
    contacto, vencimiento, método de pago y nota.
  - **Vencidas**: el cron `marcar-facturas-vencidas` (05:00 UTC) y `estadoCobroDePagos` las marcan; antes no había
    nada que lo hiciera.
  - **Libro diario**: además de RLS, permisos revocados y trigger `libro_inalterable` (ni UPDATE, ni DELETE, ni
    TRUNCATE, tampoco con `service_role`). Para corregir: otro asiento. **Operaciones diversas** (OD,
    `/contabilidad/operaciones`, `documento_tipo = 'operacion'`) para lo que no sale de factura/gasto/cobro: cierre
    (obras en curso 335/7133, CCA 486, IS 695/444), liquidación y pago de TVA, cuenta del socio, reparto del
    resultado. Se anulan con su reversa fechada hoy.
  - **Bloqueo de periodo** (`empresa_config.fecha_bloqueo_contable`, triggers `bloqueo_*`): hasta esa fecha no se
    puede crear, cambiar ni anular nada con efecto contable (asientos, gastos pagados, cobros, facturas nuevas). Se
    fija sola al marcar una CA3 como declarada (fin de ese mes) y al aprobar las cuentas de un ejercicio (31/12).
  - **Liasse y cierre**: el compte de résultat suma las clases 6 y 7 completas (sin 695-699); el pasivo sale del
    libro (101, 106, report à nouveau = resultado de ejercicios anteriores ± 110/119, 444, 457); se imputan los
    déficits anteriores (art. 209-I CGI) y se avisa de capitaux propres < ½ capital (L223-42). El acta de
    aprobación solo se genera en Cierre de ejercicio (registra el reparto a la reserva legal como OD 110/106 y cierra
    el ejercicio).
  - **Acomptes de la estructura anterior**: en la factura final van en una línea `ACOMPTE_ANT` que reduce la venta
    (706), no 4191. Las rectificativas reparten su TVA entre 44571 y 44574 según lo cobrado de la original
    (`fraccion_tva_exigible`, fijada al emitirla) y la CA3 solo regulariza esa parte.
  - **Acceso solo del equipo**: todas las políticas RLS y de Storage exigen `es_miembro_equipo()` (estar en
    `usuarios_equipo`), y las Edge Functions usan `_shared/autorizacion.ts` (misma comprobación). Las Edge Functions
    ya pueden importar de `supabase/functions/_shared/` (despliegue por CLI: `npx supabase functions deploy <fn>
    --project-ref mhbicdrquinlwhasrvgo --use-api`, `documenso-webhook` con `--no-verify-jwt`).
  - **Tanstack Query**: `queryClient.ts` avisa con un toast de cualquier lectura que falle (`meta: { silenciosa:
    true }` para excluir una) y las mutaciones usan `networkMode: 'always'` (sin red fallan enseguida o caen en la
    cola de `/rapido`, en vez de quedarse "Guardando…").
  - **Teléfonos**: `visitas.telefono_digitos` (columna generada, últimos 9 dígitos) para buscar por teléfono sin
    depender del formato. Nunca `ilike`/`eq` sobre `telefono` para cruzar clientes.
  - **Estado de una visita**: siempre con `cambiarEstadoVisita()` (`visitas/cambiarEstadoVisita.ts`): nota, Calendar
    (cancelar borra el evento) y kilometraje. Mandar visitas a la papelera borra su evento (`retirarEventosDeVisitas`)
    y restaurarlas lo recrea.
  - **Sesión**: `signOut({ scope: 'local' })` por defecto — el cierre de medianoche del ordenador ya no cierra la del
    teléfono. "Cerrar sesión en todos los dispositivos" está en Perfil.
  - **Pipeline**: solo la factura final (tipo normal) cobrada da la obra por "Finalizado"; un acompte no.
  - **Migraciones**: `supabase/migrations/README.md` lista las 64 que existen en producción sin fichero en el repo;
    toda migración nueva se guarda también aquí con la versión de producción.
- **Formulario de ordonezfachadas.com → Solicitudes** (Edge Function `solicitud-web`, 2026-10-02): función
  pública (`verify_jwt: false`, desplegar con `--no-verify-jwt`) que recibe el formulario por pasos de la web
  de Ordoñez Fachadas, crea la solicitud con `fuente = 'ordonezfachadas'` (etiqueta «Ordoñez Fachadas (web)»),
  `tipo_solicitud = 'visita'`, municipio y plazo en el comentario, registra `solicitud_entrada` en el embudo y
  avisa por email a reformasordonezeus@gmail.com (el aviso nunca hace fallar la solicitud). Defensas: CORS y
  `Origin` solo de ordonezfachadas.com, campo trampa `web`, un envío por teléfono cada 10 minutos. El código de
  la web vive fuera de este repo (`negocio/equipo-marketing/webs-filiales/ordonezfachadas/sitio/`, git propio).
- **Traducción interna de presupuestos siempre al día** (2026-10-05, petición de Gabriel: la de P-2026-0057
  se quedó con 11 de sus 14 líneas y Ricardo necesitaba la versión española en obra). `traduccion` guarda
  ahora `fuente` (el texto original del que se tradujo: designación/descripción de cada línea, nota y
  conceptos del plan de pago). `traduccionDesactualizada()` (`presupuestos/traduccion.ts`, con tests) marca
  la traducción como desactualizada si cambia el número de líneas o de plazos, una referencia, cantidad,
  precio o importe del plan, o —si hay `fuente`— cualquier texto traducible; las traducciones anteriores no
  tienen `fuente` y en ellas solo se detecta lo estructural. Al guardar a mano un presupuesto de Francia en
  `PresupuestoForm.tsx` se llama a la Edge Function `traducir-presupuesto` (API de Anthropic) si no había
  traducción o cambió lo traducido — best-effort, un fallo no impide guardar. Los cambios hechos por Claude o
  por el agente `creador-presupuestos` regeneran la traducción ellos mismos por SQL (sin gastar API), con el
  bloque `fuente` documentado en el agente.
- **Auditoría de fiscalidad y primeros arreglos** (2026-10-09, informe en `docs/auditorias/2026-10-09-auditoria-fiscalidad.md`;
  el resto de hallazgos sigue pendiente, ver el orden propuesto al final del informe):
  - **La «rémunération» del gérant es NETA en todo el módulo** (decisión de Gabriel: los 2.000 €/mes son lo que llega al
    banco). Las cotisations TNS las paga la société aparte, encima. `calcularIRGerante` ya no recibe ni resta las
    cotisations, `netoDisponible` de `simularEjercicio` no las vuelve a restar, y el Simulador lleva a rémunération
    la neta máxima que cabe en el margen (`remuneracionNetaParaCoste`: neta + cotisations = margen). La décision y la
    attestation en PDF dicen «rémunération nette» y que las cotisations van a cargo de la société. Antes unas funciones
    la trataban como neta y otras como bruta y las cotisations se contaban dos veces.
  - **CA3 en euros enteros** (`euroEntero` en `finanzas/iva.ts`): el formulario no admite decimales. Regla legal (CGI
    art. 1649 undecies): euro más próximo, 0,50 sube. Cada línea se redondea y los totales (A1, 08, 16, 23, 25, 28) son
    suma de líneas ya redondeadas, como los calcula impots.gouv; la taxe de 08, 9B, 17 y 24 sale de su base redondeada.
    El desglose de cada línea conserva los céntimos. La comparación con una declaración ya guardada se hace en euros.
  - **Protecciones**: no se puede aprobar las cuentas de un ejercicio que no ha terminado (bloqueaba todo hasta el 31/12
    sin vuelta atrás desde la pantalla) ni con los datos aún cargando; si falla la lectura de cobros o gastos, la CA3 no
    se muestra ni se puede marcar como declarada.
  - **`ImporteInput`** (`components/ui`): campo de importe que admite coma o punto, arranca vacío y avisa en rojo si se
    teclea algo que no vale, sin borrar lo escrito. Usado en el importe de Gastos (un `type="number"` lo borraba todo
    al escribir una coma).
  - **Segunda ronda del mismo día** (estado completo al final del informe): el **bilan sale entero del libro** — el
    inmovilizado es el saldo de la clase 2 (ya no el registro, que queda para el detalle y para avisar de la
    diferencia), y toda cuenta de balance no nombrada (335, 486, 164, 401…) va a «otros activos» u «otras deudas» según
    su saldo (`otrosSaldosBalance`); los saldos al revés (cliente acreedor, banco en descubierto, 444 o 455 deudores)
    cruzan de lado. La **reserva legal la lleva solo el libro** (cuenta 106): aprobar las cuentas ya no toca
    `reserva_legal_acumulada`. No se aprueba un ejercicio sin el IS registrado ni se repite el reparto a la reserva si
    ya está en el libro. `useDeficitAnterior` aplica los déficits anteriores también en TabIS, Dashboard y alertas.
    El calendario fiscal de un año se considera generado por los títulos de sus CA3, no por las fechas. En la CA3, un
    mes declarado conserva su línea 22, solo se arrastra el crédito de un mes anterior declarado, y no se puede
    desmarcar un mes con otros posteriores declarados. Una segunda rectificativa descuenta lo ya anulado por las
    anteriores (`fraccionTvaExigibleRectificativa`, cuarto parámetro).
  - **Tercera ronda (2026-10-10, contrastada con 81 páginas oficiales; informe ampliado al final):** en la CA3 los
    **servicios** comprados a proveedores no establecidos van en **A3** (sin línea 17) y solo los **bienes** en B2 + 17
    (`esServicioSegunCuenta` en `finanzas/iva.ts`: cuentas 61x, 62x y 604 son servicios); las importaciones llevan su TVA en
    **I1**, no en la 08. Las cotisations TNS ya no son un 45 % fijo: `cotisacionesSobreAssiette` aplica el **baremo URSSAF
    2026** línea a línea (maladie progresiva, IJ, retraite base y complémentaire, invalidité-décès, AF, CSG-CRDS, CFP) y
    `calcularTNS` devuelve el desglose; 24.000 € netos ≈ 10.500 € de cotisations. En la renta del gérant, DSCA/DSEA ya no
    existen (campaña 2026): se declara una sola cifra en **DSEC** = neto + cotisations pagadas por la société. No
    implementado a propósito: Acre (desde 2026 no es automática), A2/B4 de subcontratación, calendario real de pagos URSSAF.
- **Aviso de Gmail desconectado y potenciales por fecha** (2026-10-12): del 9 al 12 de octubre Google revocó el
  token de Gmail del CRM y `revisar-gmail` falló en cada pasada («Token has been expired or revoked») sin que nadie
  lo viera — el cron `revisar-gmail-diario` marca «succeeded» porque solo registra que lanzó la petición HTTP, no
  si la función acabó en 500. Tres días sin solicitudes web (la de Cecilia Irigoyen del día 9 entró el 12, al
  reconectar Gabriel Gmail desde Configuración). Ahora la función anota en `google_config`
  (`gmail_ultima_revision_en`, `gmail_ultimo_error`, `gmail_ultimo_error_en`, migración
  `20261012100000`) cómo acabó cada pasada y la campana (`useNotificaciones.ts`) avisa, urgente, si hay error
  anotado o si no hay ninguna pasada correcta en 36 h; el aviso se completa solo cuando una pasada vuelve a ir
  bien. Además `usePotencialesCliente.ts` ordena solicitudes y orientativos por `created_at` desc: el selector de
  «nueva visita» enseña solo 5 sin búsqueda y antes salían siempre las más antiguas (hallazgo de Gabriel).
  Limitación conocida que sigue: dos pasadas de `revisar-gmail` en menos de un minuto agotan la cuota por minuto
  de Gmail (403 rateLimitExceeded al leer hilos directos); el lock de 2 minutos no cubre el botón «forzar».
- **Galería v2** (2026-10-10, auditoría en `docs/auditorias/2026-10-10-auditoria-galeria.md`, 81 páginas de investigación):
  - **Dos pantallas en vez de tres**: `/galeria` (lista con buscador, chips de tipo de obra con contador, zona, destacadas,
    «en la web») y `/galeria/:id` (toda la obra: subida, rejilla por categoría, visor, comparador, datos y acciones).
    `/galeria/:id/media` redirige a la ficha. Toda la lógica de archivos y del array `fotos` vive en `galeria/media.ts` y
    la usan la ficha y `/rapido` (`envios.ts`).
  - **Supabase no tiene transformaciones de imagen en este plan** (`/render/image/` → `FeatureNotEnabled`): cada foto se
    guarda dos veces, original ≤ 2000 px **WebP** y miniatura 480 px WebP (`thumb_url`), más `ancho`/`alto` para que las
    rejillas no salten; los vídeos llevan `poster_url` (fotograma capturado en el navegador con `requestVideoFrameCallback`)
    y `duracion`. Las fotos antiguas sin miniatura se completan solas la primera vez que se abre su obra
    (`completarMiniaturas`). Nunca usar `<video>` como miniatura ni el original en una rejilla: `miniaturaDe(f)`.
  - **Escritura del array `fotos` siempre con `guardarFotos`** (comprobación optimista sobre `galeria.updated_at`, trigger
    `galeria_updated_at`): si otro usuario guardó entre medias, relee y reaplica el cambio en vez de pisarlo. **Borrar:
    primero la fila, después los archivos** (`borrarArchivos`, una sola llamada `remove`). Rutas únicas e inmutables en el
    bucket (`<obra>/<uuid>.webp`, `_thumb.webp`, `_poster.webp`) con `cacheControl` de un año.
  - **Validación antes de subir** (`validarArchivo`, con tests): HEIC/HEIF se rechaza con explicación para el iPhone de
    Ricardo (con `accept="image/*"` iOS entrega JPEG; nunca poner `image/heic` en `accept`, Safari 17 convertiría todo a
    HEIC); vídeos solo MP4/MOV/WebM hasta 50 MB (tope del plan) y si el navegador no los decodifica (HEVC) se avisa.
  - **Dependencias nuevas** (todas MIT, ~43 kB gzip): `yet-another-react-lightbox` (visor: Esc/flechas, deslizar, arrastrar
    para cerrar, pinch-zoom, contador, pie), `@dnd-kit/core` + `sortable` (reordenar con el dedo y con teclado, anuncios en
    español; el arrastre nativo HTML5 no funcionaba en el móvil) y `client-zip` (ZIP en streaming; JSZip sigue en
    Facturas/Presupuestos/Proveedores). Comparador antes/después a mano (`input type=range` + `clip-path`), con el par
    elegible y vista lado a lado.
  - **Clasificación**: `galeria.tipo_obra_clave` (lista cerrada `TIPOS_OBRA` en `types.ts`; `tipo_obra` libre se conserva
    como texto heredado) y `portada_url` (portada elegida; si no, la primera de «Después» — `portadaDe`). «Destacada» y
    «Visible en la web» son botones explícitos; «Visible en la web» todavía no conecta con WordPress (fase 4 pendiente:
    función pública + fragmento en `/nos-renovations/` y `/proyectos/`, con «texto para la web» FR/ES aparte, y enlace de obra
    con token para el cliente — decidido con Gabriel el 2026-10-10).
  - Compartir: Web Share API con archivos (fotos convertidas a JPEG, porque un WebP a WhatsApp puede llegar como sticker)
    y «Copiar enlaces». Selección múltiple con `useSeleccionMultiple` + `BulkActionsBar` (mover de categoría, ZIP, enlaces,
    compartir, eliminar).
- **Asistente web propio en lugar de Landbot** (2026-10-14, petición de Gabriel): Landbot (solo en español también en
  las páginas francesas, 82 chats/año, 5 solicitudes y ninguna aceptada desde julio) se quitó del pie global de WPCode
  (copia en `negocio/equipo-marketing/asistente-web/landbot-antiguo-pie-wpcode.html`; el bot sigue en Landbot sin
  borrar). Lo sustituye el fragmento WPCode **9257** «Asistente web (sustituye a Landbot)», fuente en
  `negocio/equipo-marketing/asistente-web/asistente-web.html`: 4 pasos con botones (tipo de obra —el de la página va
  primero—, zona, plazo, contacto), francés en `/fr/` y español en el resto, nombre y teléfono con prefijo
  obligatorios, email y comentario opcionales, salida a WhatsApp en cada paso (+33 en FR, +34 en ES) y, si el envío
  falla, WhatsApp con las respuestas ya escritas. Envía a `solicitud-web`, que ahora acepta también el origen
  ordonezrenov.com y guarda la fuente `asistente_web_es`/`asistente_web_fr` (etiquetas en `FUENTE_LABEL`). Eventos
  GA4: `asistente_abierto`, `asistente_paso`, `asistente_enviado`, `asistente_error`, `whatsapp_click`. Nunca se abre
  solo: aviso pequeño a los 40 s o al 50 % de scroll, y solo en páginas sin formulario Forminator.
  **Seguimiento de rutas en el CRM (2026-10-15)**: el asistente manda además cada paso a la Edge Function
  pública `asistente-eventos` (`--no-verify-jwt`, solo origen ordonezrenov.com, cuerpo text/plain por
  fetch keepalive o sendBeacon, como mucho 40 eventos por petición y 400 por sesión, y descarta robots por
  user-agent porque Googlebot renderiza las páginas con un aleatorio fijo y mezclaba sesiones), que los guarda en
  `asistente_eventos` (RLS: el equipo solo lee; escribe la función con service role). Sin cookies ni
  datos personales: la sesión es un código aleatorio por carga de página. `solicitud-web` devuelve ahora
  el `id` de la solicitud y el asistente lo reenvía en el evento `enviado`. Se ve en Solicitudes →
  **Asistente web** (`AsistenteWebPanel.tsx`; agregación pura y con tests en `asistenteWeb.ts`):
  embudo, abandonos por paso, rutas en diagrama Sankey, opciones elegidas (FR normalizado a ES),
  WhatsApp por botón y momento, métricas por página/idioma/dispositivo, resultado real de las
  solicitudes cruzado con `funnel_eventos` y la ruta de cada visita. Solo hay datos desde el 15/10/2026.
- **Comprobación de entrega del aviso de visita** (2026-10-19): el SMTP de Hostinger aceptó sin error los
  avisos de Clara Zunzarren y de Caquineau y los entregó más de una hora tarde (al equipo y a la clienta),
  así que la clienta llamó para confirmar. `notificar-visita` anota ahora en `visitas` el envío
  (`aviso_enviado_en`, `aviso_asunto` exacto, `aviso_cliente_email`) y deja una nota de sistema;
  `automatizaciones-crm` (cada 30 min, `verificarAvisosVisita`) busca ese asunto en el Gmail del equipo
  (`_shared/gmail.ts`, solo si hay avisos de entre 15 min y 24 h sin verificar; en spam cuenta como no
  llegado). Si lo encuentra marca `aviso_verificado_en`; si no, `aviso_no_llegado_en` + nota, y la campana
  avisa (urgente) hasta que llegue. La ficha de la visita tiene «Reenviar confirmación» (vuelve a llamar a
  `notificar-visita`, aviso al equipo y al cliente) y muestra el estado de la entrega. Solo se comprueba el
  aviso interno: la confirmación al cliente sale por el mismo SMTP en la misma llamada, pero su buzón no se
  puede consultar. Un fallo de Gmail no marca nada (no se sabe), la campana ya avisa aparte de Gmail desconectado.
- **Aviso de servidor de firmas caído** (2026-10-20): Documenso está autoalojado en `firma.ordonezrenov.com`
  (VPS de Hostinger `srv1080789.hstgr.cloud`, KVM 1, IP 187.7.26.34; hPanel → VPS → Administrador de Docker,
  proyecto `documenso-production` con 3 contenedores: `caddy` (proxy HTTPS), `documenso` y `database`; compose en
  `/opt/documenso`). No hay API de VPS en las herramientas MCP: se gestiona desde hPanel o su «Consola web».
  El 16/10 a las 16:29 UTC el proyecto se detuvo por una orden de parada (en hPanel quedó «El proyecto no se ha
  podido implementar») y `documenso` + `database` quedaron parados, con Caddy devolviendo 502; se arrancó el 20/10
  con `cd /opt/documenso && docker compose -p documenso-production start` (sin descargar imágenes nuevas — no
  usar «Actualizar» del panel para esto). Solo se supo al pulsar «Obtener enlace de firma».
  Generar el enlace hace `/envelope/distribute`, pero los envíos de email de Documenso están desactivados
  (Gabriel, 2026-10-29): el cliente no recibe nada al generar o regenerar un enlace, solo lo que le mandamos nosotros.
  `automatizaciones-crm` (`comprobarServidorFirma`, cada 30 min) lo comprueba y anota en `empresa_config`
  (`firma_ultima_comprobacion_en`, `firma_caida_desde`, `firma_ultimo_error`; cualquier respuesta < 500 cuenta
  como «responde»); la campana avisa (urgente) mientras `firma_caida_desde` tenga valor y se completa sola
  cuando vuelve a responder.
- **Reseñas por cliente, no por factura** (2026-10-20, hallazgo de Gabriel con Pascale Uzcudun: una obra con varios
  presupuestos → F-2026-0007 a 0011; la campana repetía el aviso por factura y la reseña automática tenía 4 envíos
  más programados a la misma clienta). Cliente = email en minúsculas, o teléfono normalizado si no hay email
  (`claveClienteFactura` en `finanzas/facturas/resenasCliente.ts`; `_shared/resenasCliente.ts` en las Edge
  Functions, solo por email). Pedir la reseña (email de `enviar-resena-email` o WhatsApp desde el banner) marca
  `resena_enviado_en` y cancela la automática en el resto de facturas del cliente; igual con la cortesía de 6
  meses. `resena-automatica` programa y envía una sola por cliente. Campana y banner de Inicio muestran un aviso
  por cliente y ninguno si ya se le pidió por otra factura (el «caso de éxito», uno por visita).
- **Visita sin solicitud → solicitud automática** (2026-10-20, decisión de Gabriel): al crear una visita
  directamente (no desde «Crear visita desde esta solicitud») se intenta primero enlazar una solicitud abierta
  por contacto (`vincularSolicitudPorVisita`); si no hay ninguna, `crearSolicitudParaVisita`
  (`src/lib/funnelTracking.ts`) crea una ya `Aceptada`, tipo `visita`, enlazada, con la fuente según
  `visitas.contacto` (`fuenteDesdeContacto`) y los eventos `solicitud_entrada` + `visita_agendada`. Vale también
  para las visitas de Ricardo apuntadas como Realizada. No la crea si el cliente ya tiene una solicitud en
  cualquier estado (las cerradas a propósito siguen cerradas) ni si ya tenía otra visita (una segunda visita no
  es una entrada nueva). La entrada manual de Solicitudes usa `TelefonoInput` y exige prefijo, como Visitas.
- **Aviso de integraciones caídas: Google Calendar, Gmail y Google Maps** (2026-10-27, petición de Gabriel:
  cuando Google revoca un token nadie se entera hasta necesitarlo). `automatizaciones-crm` (cada 30 min,
  `comprobarIntegracionesGoogle`) renueva el token de Calendar y el de Gmail contra Google y hace una ruta fija con
  Distance Matrix (entra en la cuota gratuita); anota en `google_config` `integraciones_comprobadas_en`,
  `calendar_caido_desde`/`calendar_ultimo_error`, `gmail_token_caido_desde`/`gmail_token_ultimo_error` y
  `maps_caido_desde`/`maps_ultimo_error` (migración `20261027180000`), y los limpia sola cuando vuelve a funcionar.
  Un fallo de red o un 5xx de Google no cambia el estado: solo cuentan respuestas definitivas (`invalid_grant`,
  `REQUEST_DENIED`, cuota…). Los campos `gmail_ultimo_*` siguen siendo el resultado de la pasada diaria de
  `revisar-gmail`; la campana funde ambos en un solo aviso de Gmail. La campana (`useNotificaciones.ts`) avisa,
  urgente, de Calendar y Maps con los pasos a seguir, y `alerta-diaria` añade la sección «Integraciones que
  necesitan atención» (Gmail, Calendar, Maps y servidor de firmas), que cuenta como urgente y sale por el SMTP de
  Hostinger, así que llega aunque Gmail esté caído. Configuración muestra bajo Calendar, Gmail y un bloque nuevo
  de Maps el resultado de la última comprobación. Probado en producción invalidando el token de Gmail de forma
  reversible: se anotó la caída y se limpió al restaurarlo.
- **Agenda diaria de Santiago** (2026-11-02, petición de Gabriel): `agenda-diaria-ricardo` manda también a
  santioe188@gmail.com, a la misma hora (07:00 local aprox.), el resumen de hoy y mañana con solo las visitas cuyo
  `empleado` incluye «Santi» (asunto «Tus visitas — X hoy, Y mañana»); si no tiene ninguna no recibe nada. El aviso
  al agendar o reprogramar (`notificar-visita`) ya le llegaba antes para todas las visitas, vía
  `empresa_config.datos.notificaciones_visita_emails_extra`.
- **Campos de texto largos** (2026-11-02, petición de Gabriel): `components/ui/Textarea.tsx` sustituye a los once
  `<textarea>` sueltos (Configuración, constructores, recordatorio de pago, galería, planning, entrada manual de
  solicitudes, cierre de obra): misma etiqueta, crece con el contenido, admite `error` en rojo. `EditorTexto` gana
  atajos (Ctrl+B, Ctrl+I, Ctrl+Mayús+8 viñeta, Ctrl+Mayús+7 numerada), deshacer/rehacer propio (Ctrl+Z,
  Ctrl+Mayús+Z, Ctrl+Y; el nativo se perdía al cambiar de línea), `idioma` para el corrector ortográfico (`lang`), y
  limpia lo pegado con `limpiarTextoPegado` (quita marcas «[2/11, 8:53] +34 …:» de WhatsApp y líneas vacías
  repetidas; con tests). La nota interna del documento y la descripción del acompte pasan a `EditorTexto`. El botón
  «Crear visita desde esta solicitud» prerrellena el origen del contacto según el canal de la solicitud (antes
  siempre «Formulario»). Sin probar todavía en un móvil real.
- **«Enviar a Ricardo» por WhatsApp desde la vista del presupuesto** (2026-11-02, petición de Gabriel):
  `src/lib/compartirWhatsapp.ts` genera el PDF y lo pasa al menú de compartir del sistema (Web Share API con
  archivos, como la galería) con un resumen en español (número, cliente, obra, totales y `nota_interna`); si el
  navegador no admite compartir archivos, descarga el PDF y abre `wa.me` con el texto ya escrito. El número de
  Ricardo es el teléfono de la empresa en España (`empresa_config.datos.es.telefono`), nunca en el código. Un envío
  totalmente automático queda descartado a propósito (API de WhatsApp Business o librerías no oficiales que
  arriesgan el número). El buscador de `/finanzas/presupuestos` busca también por dirección de la obra y sin acentos.
- **Formularios que llevan al dato que falta, y presentación del equipo al cliente** (2026-10-30, petición de
  Gabriel): `src/lib/enfocarError.ts` (`enfocarPrimerError`, `enfocarLinea`) desplaza la vista y pone el foco en
  el primer campo pintado en rojo (`border-red-400`, el que ya usan Input/Select/TelefonoInput/MapsAutocomplete
  con `error`). `VisitaForm.tsx` lo llama al fallar la validación; **tipo de reforma y empleado asignado arrancan
  vacíos y son obligatorios** (el «Baño» por defecto se colaba por olvido e inflaba esa categoría; el empleado ya
  no se deduce del país). `LineasEditor.tsx` no deja añadir una línea mientras otra esté incompleta (designación,
  referencia, tipo de servicio): marca la línea en rojo y va a ella; `PresupuestoForm`/`FacturaForm` hacen lo
  mismo al guardar. `notificar-visita` añade al email del cliente la sección «Quién le visitará / Qui viendra chez
  vous» (`presentacionEquipo`, a partir del campo `empleado` por nombres): Ricardo como especialista con más de 25
  años de experiencia, Gabriel y Santiago como asistentes de obras, en el idioma de la visita.
- **Teléfono extra del cliente** (2026-10-23, petición de Gabriel): `visitas.telefono_extra` y
  `telefono_extra_titular` (p. ej. «Marido»), se ven y se editan en la pestaña Datos de la ficha de
  cliente y se guardan en todas sus visitas, igual que el teléfono principal (prefijo obligatorio).
  No identifica al cliente: `agruparClientes()` y los cruces por teléfono siguen usando solo `telefono`.
- **Confirmación de visita al cliente solo de 08:00 a 18:30** (2026-11-03, petición de Gabriel: poder registrar
  visitas de noche sin que el cliente reciba el email a medianoche). `notificar-visita` manda el aviso interno al
  equipo siempre al momento, pero la confirmación al cliente solo dentro de esa franja (hora de Francia, también
  fines de semana — `_shared/franjaEnvioCliente.ts`, con tests); fuera de ella la deja programada en
  `visitas.aviso_cliente_programado_en` para las 08:00 siguientes (y `aviso_cliente_programado_motivo` =
  `'reprogramacion'` si debe decir «nueva fecha»), y `automatizaciones-crm` (cada 30 min) la envía llamando a
  `notificar-visita` con `modo: 'solo_cliente'` (solo visitas Pendiente fuera de la papelera; si falla se reintenta).
  Si entre las 08:00 y la visita quedan menos de 3 h, sale al momento. Si la confirmación anterior no llegó a salir,
  una reprogramación llega como confirmación normal, no como «nueva fecha». La ficha de la visita muestra
  «Confirmación al cliente programada para…» con «Enviar ahora»; cancelar o realizar la visita la descarta
  (`cambiarEstadoVisita`). «Reenviar confirmación» a mano respeta la misma franja.
- **Conciliación bancaria v2** (2026-11-03, petición de Gabriel). `movimientos_banco_enlaces` es la lista completa de lo
  que concilia cada movimiento: cobros de factura (`pago_id`, con `pago_previo = true` si el cobro ya estaba registrado
  a mano: deshacer solo lo suelta, no lo anula), gastos (`gasto_id`) y operaciones diversas (`operacion_id` =
  `documento_id` del libro). Un movimiento puede tener varios enlaces (una transferencia que paga varias facturas o
  varios tickets de un proveedor). Las columnas `factura_id`/`gasto_id`/`pago_id` de `movimientos_banco` siguen para el
  caso de un solo documento (banco-sync, purga RGPD) y el trigger `sincronizar_enlace_movimiento` crea o borra su
  enlace. `anularPagoFactura` y la baja de gastos sueltan también los enlaces múltiples. Sugerencias en
  `src/lib/sugerenciasConciliacion.ts` (pura, con tests): número de factura en el concepto, cobro o gasto ya registrado
  del mismo importe (cobros ±10 días, gastos de −10 a +3), combinación exacta de varios, pendiente exacto de una
  factura, y reglas. `conciliarAutomaticos()` concilia sola solo una coincidencia única y exacta con documentos que ya
  existen (al abrir el CRM y al importar un OFX). `reglas_banco` («si contiene X → gasto pendiente con cuenta/IVA/
  proveedor, operación contra la cuenta Y, o ignorar») se crean al conciliar marcando «Recordar para los próximos».
  Los gastos creados desde el banco nacen `pendiente` (sin asiento hasta confirmarlos con justificante en Gastos). Las
  operaciones (TVA 44551, IS 444, comisión 627, peajes sin justificante 6251, socio 455, préstamo 164, caja 53,
  transferencia interna 58, URSSAF 646, rémunération 641) van al libro contra 512. Filtro «Sin justificante»:
  pagos sin conciliar o con algún gasto sin adjunto.
- **Recordatorios automáticos de facturas vencidas** (2026-11-03, decisión de Gabriel: programados y cancelables, a
  +3, +10 y +20 días del vencimiento). Edge Function `recordatorio-pago-automatico` (cron `recordatorio-pago-diario`,
  07:15 UTC): envía los programados la víspera (comprobando antes que la factura sigue con pendiente, email y
  recordatorios activos) y programa el paso que toque; el envío espera a la pasada siguiente (24 h para cancelarlo, la
  campana avisa). Tabla `recordatorios_pago` (un paso por factura, `unique(factura_id, paso)`), textos FR/ES con IBAN
  del país emisor en `_shared/recordatorioPago.ts` (con tests); el tercero avisa de reclamación formal pero no es una
  mise en demeure. En la factura: «Cancelar recordatorio de pago n/3» y «No enviar recordatorios de pago»
  (`facturas.recordatorios_desactivados`). Solo facturas normal/acompte, no `estructura_anterior`.
- **Aviso de cobros del plan de pago** (2026-11-03): cada plazo admite `fecha_prevista` opcional (no cuenta como
  cambio de lo firmado ni regenera el enlace de Documenso, `planSinFechas`). `presupuestos/planPago.ts` (con tests):
  los plazos se cubren por orden con los acomptes del presupuesto y el último con la factura final. La campana avisa
  del plazo inicial al aceptarse y de los demás el día de su fecha, con enlace que abre el acompte ya elegido
  (`crearAcomptePlazo` en el state de navegación). La ficha del presupuesto muestra el bloque «Plan de pago».
- **Avenants** (2026-11-03, decisión de Gabriel: suman al presupuesto original). Un avenant es un presupuesto
  `tipo = 'normal'` con `avenant_de_id` → original, número `<original>-A<n>` (no gasta `seq_presupuesto`), título
  AVENANT/ANEXO, condiciones cortas que remiten al original, y se firma por Documenso como cualquier presupuesto. No
  tiene acomptes ni factura propios: «Crear factura final (con avenants)» del original añade las líneas de sus
  avenants aceptados. No entra en el embudo (trigger `funnel_eventos_ignorar_avenants`) ni en los avisos de plazos.
- **Acompte automático al aceptarse un presupuesto** (2026-11-10, petición de Gabriel: «los acomptes se tienen que
  generar al instante que se firma el presupuesto», también en la aceptación manual). El trigger
  `presupuestos_acompte_automatico` (migración `20261110200000`) salta cuando un presupuesto pasa a `Aceptado` por
  cualquier vía (webhook de Documenso, «Marcar aceptado» en la lista o la ficha, SQL) y llama por pg_net a la Edge
  Function `acompte-automatico`, que crea la factura del **primer plazo del plan de pago** igual que «Crear anticipo»
  (lógica pura en `_shared/acompteAutomatico.ts`, con tests que la comparan con `calcularLinea` y
  `construirAsientosFacturaEmision` del frontend): número por `asignar_numero_factura`, vencimiento a 7 días,
  transferencia, apuntes de emisión si es de Francia, nota de sistema, historial y email a Gabriel. **Nunca envía nada
  al cliente**; la campana avisa 7 días «Acompte AC-xxxx creado: envíaselo» (`facturas.acompte_auto_creado_en`). No
  crea nada si el presupuesto ya tiene alguna factura viva (la comprobación y el INSERT van en
  `crear_acompte_automatico()` con la fila del presupuesto bloqueada), si es orientativo o avenant, o si el plan de
  pago tiene menos de dos plazos (un solo pago = factura final). Si falla (periodo bloqueado, fecha fuera de orden)
  avisa por email para hacerlo a mano. Ojo: PostgREST devuelve una fila de nulls, no `null`, cuando la función SQL
  devuelve null — mirar siempre `id`. «Crear anticipo» pide confirmación si ya existe un acompte.
- **Medición propia de las webs filiales** (2026-11-05, petición de Gabriel): costabath.com, ordonezfachadas.com y
  ordonezstudio.com cargan `assets/medicion.js` (fuente única en `negocio/equipo-marketing/webs-filiales/comun/medicion.js`,
  copiarla a cada `<web>/sitio/assets/` al cambiarla; en Studio, subir también el `?v=` de las etiquetas `<script>`). Manda a la
  Edge Function pública `web-eventos` (`--no-verify-jwt`; solo esos orígenes, de los que se deduce el sitio; lista cerrada de
  eventos; 40 por petición y 600 por sesión; robots descartados) cada página vista, procedencia (solo el dominio y los `utm_`),
  dispositivo, idioma, scroll 25/50/75/100, tiempo visible, clics en WhatsApp/teléfono/email/botones de contacto (con dónde
  estaba el botón y qué ponía) y los pasos, errores y envío del formulario (los avisa `web.js` con `window.medir`; el envío lleva
  el `id` que devuelve `solicitud-web`). Tabla `web_eventos` (RLS: el equipo solo lee). Sin cookies: la sesión es un código
  aleatorio en `sessionStorage` (se borra al cerrar la pestaña) y `vista_n` numera sus páginas; no mide si el navegador pide
  «No rastrear» (DNT/GPC). Es la medición de audiencia exenta de consentimiento (CNIL/AEPD), explicada en las páginas de
  cookies de Costabath y Studio. Se envía con `fetch` + `keepalive`, no con `sendBeacon` (algunos antivirus lo descartan en
  silencio, comprobado en el Chrome de Gabriel). Se ve en Solicitudes → **Webs filiales** (`WebsFilialesPanel.tsx`; agregación
  pura y con tests en `websFiliales.ts`): comparación entre webs, visitas por día, embudo del formulario, botones pulsados,
  procedencia, páginas, recorridos, resultado real de las solicitudes (`resultadoReal` del asistente) y últimas visitas. Solo hay
  datos desde el 05/11/2026. ordonezrenov.com sigue con GA4 + Tag Manager y `asistente_eventos`.

- **2026-11-18 · `revisar-gmail` ya no convierte en solicitud las respuestas de medios.** `detectarConversacionesDirectas`
  creaba una solicitud `email_directo` por cada hilo con ida y vuelta, así que las respuestas (y rebotes) de las campañas de
  linkbuilding entraban en Solicitudes como si fueran clientes (ECOticias, Navarra Información, Handinova, Protiendas, TV
  Landes…; Gabriel las eliminaba a mano). Ahora se salta todo hilo cuyo asunto contenga `ASUNTO_CAMPANA_MEDIOS`
  («Propuesta de artículo», «Proposition d'article», «Article proposal», «Propuesta de entrevista», «Proposition
  d'interview» o los asuntos de la nota de prensa). Las campañas nuevas a medios deben usar uno de esos asuntos.

- **2026-11-18 · `notificar-visita` reintenta sola la confirmación al cliente.** La visita de María (Irún) mandó el aviso
  al equipo, pero la función murió por «CPU Time exceeded» al enviar la confirmación al cliente y no quedó nada anotado.
  Ahora, antes de intentar ese envío, se deja `aviso_cliente_programado_en` a +30 min; si sale bien se limpia, y si falla
  (o la función se corta) `automatizaciones-crm` la reenvía con `modo: 'solo_cliente'`, sin repetir el aviso al equipo.

- **2026-11-18 · Test A/B de la página de contacto de ordonezrenov.com.** Variante A = formulario («¿Hablamos de tu reforma?»);
  variante B = lo mismo + elegir uno de los próximos huecos de visita. Reparto 50 % en el navegador (`localStorage`
  `rc_ab_contacto`, `?ab=A|B` para previsualizar). Piezas: Edge Function nueva `huecos-visita` (pública, solo fechas y horas
  libres: L-V 12:00/18:00, sábado 12:00, desde mañana a 21 días, sin visitas no canceladas), `solicitud-web` acepta
  `fuente: pagina_contacto`, `version: contacto-A|B` (→ `version_plantilla`) y `hueco` (va al comentario y al aviso),
  `web-eventos` acepta el sitio `ordonezrenov` (migración del check) y el evento `hueco`; la variante va en `pagina`
  (`?ab=`). Bloque HTML en `negocio/equipo-marketing/web/contacto-ab/contacto-ab.html`. Revisión prevista a los dos meses:
  vistas, `form_inicio`, `hueco`, clics de teléfono/WhatsApp y solicitudes por `version_plantilla`.
  Publicado el 2026-11-18: el contenido nuevo se copió a la página original `/contacto/` (id 53, conserva traducción FR,
  menús y SEO; el contenido antiguo queda en sus revisiones) y el borrador `contacto-nueva` (10143) fue a la papelera.
  LiteSpeed combina el script del bloque en su JS optimizado y funciona igual. Probadas las dos variantes con envío real
  (solicitud, hueco, eventos y aviso); los datos de prueba se borraron. El test cuenta desde esa noche.

## 2026-11-19 · Web: contacto FR, horarios del formulario, proyectos y entradas (plantilla B)

- `/fr/devis-gratuit/` (página 945) entra en el mismo test A/B que `/contacto/`: mismo bloque traducido
  (`negocio/equipo-marketing/web/contacto-ab/generar_fr.py`), `idioma:'fr'`, eventos con `/fr/devis-gratuit/?ab=A|B`.
  Al CRM llegan tipo, plazo y municipio con los valores en español.
- Horarios de los huecos del formulario (regla de Gabriel): España lunes a viernes 18:00 y sábado 12:00; Francia
  (`huecos-visita?pais=fr`) miércoles a viernes 18:00 y sábado 12:00. `horasDelDia(dia, pais)` con test.
- Fuente nueva `pagina_proyecto` (version `proyecto-<slug>`) en `solicitud-web` para el formulario de las entradas de
  proyecto; etiquetas `pagina_contacto` y `pagina_proyecto` añadidas en `solicitudes/types.ts`.
- Borradores en WordPress: página de proyectos «Historias» (ES 10153, FR 10154; generador
  `negocio/equipo-marketing/web/proyectos/generar.py`) y entrada piloto con la plantilla B del suelo en espiga de
  Saint-Jean-de-Luz (ES 10157, FR 10158; generador `entrada.py`). Las 6 obras publicadas no tienen su presupuesto en
  el CRM, así que el bloque de presupuesto desglosado solo sale cuando la obra trae `partidas`.
- Publicado el mismo día (copiando el contenido en las páginas originales, sin cambiar URLs): Proyectos (25 y 947) y las
  6 entradas con la plantilla B en ES y FR (7412/8926, 7374/8925, 6486/8924, 6399/8922, 6364/8923, 6197/8921). En las FR
  se desactivó el título de Astra (`site-post-title`), que dejaba 60 px en blanco sobre la portada. «Quiénes somos»
  (10149/10150) sigue en borrador hasta tener fotos y las citas validadas por Ricardo. Desgloses de presupuesto
  estimados en `negocio/equipo-marketing/web/proyectos/desgloses-propuestos.md`, pendientes de OK de Gabriel y Ricardo.
- **Footer nuevo** (2026-11-19, opción 3 «oscuro editorial» elegida por Gabriel): fragmento WPCode **10177** (PHP, solo
  frontend). Oculta `#colophon` de Astra con CSS (no se borra: desactivar el fragmento lo devuelve) y pinta el nuevo en
  `astra_footer_after`, en ES o FR según `pll_current_language()`. El selector de idioma usa los `link rel=alternate`
  de la página (Polylang no tiene enlazadas todas las traducciones, p. ej. las entradas de proyecto). Fuente:
  `negocio/equipo-marketing/web/footer/generar.py` (el email va como `@@EMAIL@@` y se sustituye al subirlo).
- **Revisión de Search Console** (2026-11-19): el informe HTTPS (50 URLs) no mide la indexación; «Páginas» da 197
  indexadas y al alza. De las 164 no indexadas: ~45 `/feed/`, 21 categorías/autores con noindex (a propósito), 29
  redirecciones, 20 detectadas sin rastrear (landings Donostia/Errenteria nuevas), ~30 rastreadas sin indexar (subpáginas FR
  muy parecidas, algunos artículos ES y obras antiguas) y 14 404 (ya redirigidos en Rank Math el 7/11 salvo `/blog/page/5/`).
  Se pidió indexación de 9 URL (cuota diaria agotada; pendiente /errenteria/reformas-de-bano/), y se enlazaron en Polylang las 6 obras ES↔FR
  (campo `post_tr_lang[fr]` del metabox + `requestMetaBoxUpdates()`).

- **2026-11-20 · Variante B de contacto: la visita se reserva sola.** `solicitud-web`, con `fuente: pagina_contacto`,
  `version: contacto-B`, `hueco` válido y `direccion` no vacía, crea además la visita como el alta de `VisitaForm`
  (Pendiente, contacto «Formulario», 1 h, Ricardo / Ricardo y Santiago si es en francés, país/zona de `pais_direccion` y
  `ciudad`, si no del municipio), enlaza la solicitud (Aceptada + `visita_agendada`), deja nota del sistema, crea el
  evento de Calendar en servidor (`_shared/visitaWeb.ts` copia `construirEventoPayload`; si falla, nota con el error y
  la visita se queda) y llama a `notificar-visita` con la service role. Hueco ocupado → solo solicitud, con «el hueco
  elegido ya estaba ocupado, hay que proponerle otro» en el comentario y el aviso. Sin dirección → solo solicitud y
  «Sin dirección: no se ha creado la visita, hay que pedírsela». En B no llegan municipio ni plazo (se omiten sus líneas).

## 2026-11-20 — Contacto B: buscador de dirección publicado + arreglo de llamadas internas
- Páginas 53 (ES) y 945 (FR), solo variante B: fuera municipio y «¿para cuándo?»; en su lugar buscador de Google Places (clave del CRM) + «piso, puerta». El municipio se envía con la ciudad de la dirección. Generador: `negocio/equipo-marketing/web/contacto-ab/parche_direccion.py`. Ojo: WordPress convierte `&&` en `&#038;&#038;` dentro de los scripts añadidos y rompe el JS; usar ternarios.
- Probado de punta a punta (2 envíos de prueba, borrados después con su evento de Calendar): visita creada, zona Irún, lat/lng, Calendar, embudo `visita_agendada`, confirmación al cliente.
- Bug encontrado: `esLlamadaAutorizada` rechazaba la `SUPABASE_SERVICE_ROLE_KEY` (formato nuevo `sb_secret_…`, no es JWT), así que las llamadas internas a `notificar-visita` (confirmaciones programadas de automatizaciones-crm) y a `enviar-resena-email` fallaban con «No autorizado». Ahora acepta la clave exacta. Redesplegadas notificar-visita y enviar-resena-email. La confirmación atascada de Philippe (visita 27/11) sale en la siguiente pasada.
- Visita de Antxon Lasa creada a mano (lun 23/11 18:00, sin dirección) para bloquear el hueco.

## 2026-11-20 — Proyecto de Biarritz, listado con «Integrales» y Quiénes somos nueva
- Nueva ficha de proyecto publicada: /proyectos/reforma-integral-piso-biarritz/ (10187) y /fr/nos-renovations/renovation-complete-appartement-biarritz/ (10188), enlazadas en Polylang. Solo fotos reales (sin el amueblado virtual), 70 m², 2 meses, 56 457 € TTC. `entrada.py` admite ahora `plazo=dict(es,fr)` para plazos en meses.
- Listado de Proyectos (25/947): categoría nueva «Integrales/Complètes» (5 columnas) y Biarritz como primera obra. `generar.py` admite `u=dict(es,fr)` para la unidad del plazo.
- Quiénes somos (26/949) sustituida por la versión E. Citas de Ricardo aprobadas por Gabriel. Fotos de perfil provisionales con iniciales (RO/SO/GO) hasta que lleguen. Borradores 10149/10150 ya no hacen falta.
- Fotos para Google Business en negocio/equipo-marketing/google-business/fotos-2026-11-20/.
- (20/11, tarde) Plantilla de fichas (`entrada.py`): sección opcional «Estancia por estancia» (`estancias`), con filas en carrusel y visor a pantalla completa; Biarritz con 28 fotos más. Lateral del formulario en todas las fichas: lista «Lo que recibe», teléfonos ES/FR, WhatsApp y miniatura de la obra. Las 14 fichas se han vuelto a publicar.
- Listado de Proyectos (`generar.py`): mapa con leyenda y rótulo del mar, etiquetas dentro del mapa, lista con filtros por tipo, etiqueta de color, m² y resalte del punto del mapa al pasar por una obra.
- (20/11, noche) Blog: portada «Revista» (opción A) con el fragmento WPCode 10264 (fuente `negocio/equipo-marketing/web/blog/blog-portada.php`), que sustituye la plantilla de Astra en /blog/, /fr/journal/, categorías y búsqueda; desactivarlo devuelve la anterior. Categorías ES reordenadas: Precios, Baños, Cocinas, Suelos y paredes, Fachadas y exteriores, Reformas integrales, Trámites y consejos (se borraron Pintar, Tejado, Patio, «sin obra», Hendaya, Fontanería y Eléctrica, con sus entradas reasignadas). Las FR ya estaban bien.
- Biarritz: 4 fotos de la galería que repetían las de arriba de la ficha se han reencuadrado (sufijo `-encuadre`). Mapa de Proyectos: el círculo crece con el número de obras (11 px con 1, +8 px por obra, máx. 35).

## 2026-11-24 — NIF de España en documentos

- El DNI de Ricardo en `empresa_config.datos.es.identificador` era 44670089E (letra no cuadraba); corregido a 44570089E. Lo usan todos los PDF de España (presupuestos, facturas, planning), así que los ya enviados llevan el antiguo.
- La etiqueta del identificador de la empresa en España pasa de «CIF» a «NIF» (Ricardo es autónomo, no sociedad). Proveedores se quedan con «CIF».

## 2026-12-02 — Fichas de obras nuevas: Lezo, Ciboure y Errenteria (publicadas)
- Con los datos que pasa Gabriel por carpeta de `imagenes de proyectos realizados/` (01, 07, 09); texto reescrito con la voz del blog, desglose de presupuesto con su permiso. `entrada.py`: campo opcional `pres_p` por idioma (texto bajo el desglose, p. ej. «orientativo»).
- Borradores: cocina Lezo ES 10461 / FR 10462, baño Ciboure ES 10474 / FR 10475, baño Errenteria ES 10481 / FR 10482, enlazados en Polylang (FR creado con `post-new.php?from_post=…&new_lang=fr` + `post_tr_lang[es]`). Fotos en `uploads/2026/12/` (10457-10460, 10464-10473, 10477-10480).
- Publicadas el mismo día con el OK de Gabriel (obras y clientes reales). Listado de Proyectos (25/947) actualizado con las tres obras y los puntos Lezo, Ciboure y Errenteria del mapa. Gabriel quiere que las siguientes fichas se publiquen directamente.

## 2026-12-02 — Más fichas de obra y enlaces internos
- Publicadas (ES/FR, Polylang): Biriatou 10497/10498, Pasaia 10504/10505, parquet Donostia 10511/10519, ducha Urrugne 10518/10521, baño Lezo 10530/10545, fachada piedra Donostia 10537/10547, baño Bidart 10544/10549, parquet 80 m² Saint-Jean-de-Luz 10561/10562. Listado de Proyectos (25/947) regenerado con todas. La 26 usa los datos de Gabriel, no el nombre de la carpeta. `entrada.py`: las estancias admiten un 7.º elemento con fotos «Obra/Chantier».
- SERP de 16 búsquedas de precio/presupuesto (DataForSEO, 0,06 $): informativas (guías de precio, foros, plataformas); las fichas no posicionan ahí, sirven de prueba. No se crea artículo nuevo de «ejemplos de presupuesto» para no canibalizar /precio-reforma-bano/ (mejora del 16/12) ni el A58 FR. Bloque «obras reales con su presupuesto» añadido antes del último H2 en /precio-reforma-bano/, /precio-cambiar-banera-por-ducha/, /precio-reforma-fachada/ y /fr/prix-ravalement-facade-m2/.
- Enlaces internos en contenido (solo bloques paragraph/list-item/html, lista en `negocio/equipo-marketing/web/proyectos/ediciones.json`): 15 enlaces publicados. Pendientes los de páginas con bloques Spectra (uagb): editarlos con el editor de bloques, no por texto.
- (02/12, tarde) Enlaces en páginas Spectra hechos desde el editor de bloques con `updateBlockAttributes` + `savePost` (no editando el HTML): 16 enlaces (Lezo, Lezo baño, Errenteria baño, Donostia fachadas/suelos/portada, Biarritz y SJL salle de bain, rehabilitación de fachadas, SATE Irún, plâtrerie Hendaye y SJL, portada, reforma integral, isolation Urrugne, entreprise salle de bain FR). Comprobados en la web. Sin sitio natural (no se forzó): isolation Hendaye→SJL, Biriatou FR→obra, aislamiento Irún→tejados, carrelage Hendaye, prix-refection-toiture, SJL baño ES→Ciboure.
- (02/12) Plazo del presupuesto: «3 a 5 días hábiles» (Gabriel). Sustituido «48 h» en 38 páginas (fichas ES/FR, 53, 945), WPCode 10264 y generadores; reemplazos en `negocio/equipo-marketing/web/proyectos/plazo.json`.
- (02/12) Hreflang de la paginación del blog: en /blog/page/N/ y /fr/journal/page/N/ Polylang solo emitía `hreflang="x-default"` hacia /blog/ (Ahrefs: «Missing reciprocal hreflang» + «Self-reference missing», 3 URL). El filtro `pll_rel_hreflang_attributes` no lo quitaba; WPCode 10264 (`blog/blog-portada.php`) envuelve `get_header()` en un `ob_start` que elimina los `<link rel="alternate" hreflang>` cuando `$paged > 1`. Verificado en las tres URL; /blog/ y /fr/journal/ siguen con es/fr/x-default. Aparte quedan enlaces internos a URL que redirigen (p. ej. /urrugne/albanileria/, /irun/reformas-de-cocina/pequenas/), sin tocar.
- (07/12) `solicitud-web`, variante B de contacto: ya no agenda visitas fuera de zona. `estaEnZona()` (`_shared/visitaWeb.ts`) mide la distancia a Hendaya con las coordenadas de Google Places (tope `RADIO_ZONA_KM` = 60 km; sin coordenadas, que la zona no sea «Otro ES»/«Autre FR»). Fuera de zona no hay visita, evento ni confirmación: la solicitud queda «Nueva» con «Fuera de zona: no se ha creado la visita» y el aviso interno lo dice. El cliente sigue viendo el mensaje normal de la web: se le responde a mano (decisión de Gabriel). Origen: visita reservada sola en Reims para el 08/12, cancelada.

## 2026-12-10 — Seguimiento de posiciones SEO en el dashboard de Marketing

- Tablas `seo_keywords` (las 110 keywords que seguimos, con su página objetivo) y `seo_posiciones` (una fila por día,
  consulta, página y país; fuente `gsc` = Search Console, `dataforseo` = pasada semanal de `estudios-kw/seguimiento`).
  RLS con `es_miembro_equipo()`. Cargado el histórico: 28 738 filas de Search Console (10/09-09/12) y las dos pasadas
  de DataForSEO (30/11 y 07/12).
- Edge Function `seo-posiciones` + cron `seo-posiciones-diario` (07:30 UTC): repite los últimos 5 días porque Search
  Console publica con 2-3 días de retraso (upsert). Usa su propio token `google_config.refresh_token_gsc`
  (permiso `webmasters.readonly`), separado de Calendar y Gmail: `google-oauth-iniciar/callback` aceptan el
  `purpose` `searchconsole`. Hasta que alguien pulse «Conectar Search Console» en el panel, el cron devuelve 409.
- Resúmenes en SQL (`seo_resumen`, `seo_evolucion`): posición media ponderada por impresiones; idioma = el de la
  página (`/fr/…`), no el país de quien busca.
- `SeoPosicionesPanel.tsx` en Dashboard → Marketing: tabla por keyword con la página que posiciona, cambio frente al
  período anterior, «suben/bajan» (mínimo 10 impresiones) y gráfico diario con el eje invertido.
- (10/12, tarde) El seguimiento pasa a ser un dashboard propio: pestaña **Keywords** en `/dashboard`
  (`SeoKeywordsPage.tsx`, sustituye a `SeoPosicionesPanel.tsx`, que sale de Marketing). Diseño elegido por Gabriel
  entre 8 propuestas: cifras clave arriba (posición media con tendencia, top 10, suben/bajan, clics), barra de reparto
  por tramos y gráfico de posición media + impresiones por día; tabla densa con pestañas (Todas, Seguidas, Top 10,
  Oportunidades 11-20, Suben, Caen), minigráfico de tendencia por fila y sin columnas de impresiones ni clics; al pulsar
  una keyword se abre el detalle a la derecha (gráfico con la franja del top 10, páginas que han salido). Funciones
  nuevas `seo_series` (serie diaria, último día y mejor posición por keyword) y `seo_diario` (media diaria ponderada).
  La vuelta del permiso de Search Console (`?purpose=searchconsole`) abre directamente la pestaña Keywords.
- **App de Google del CRM en producción** (2026-12-10): Calendar, Gmail y Search Console se desconectaban cada semana
  («Token has been expired or revoked», también el 9-12/10 con Gmail) porque la app OAuth del proyecto de Google Cloud
  «Reformas Ordonez crm» (305002496005, tercera cuenta de Google del Chrome de Gabriel) estaba en estado «Prueba», y
  ahí Google caduca los refresh tokens a los 7 días. Se completó la ficha de marca (página principal
  ordonezrenov.com y política de privacidad) y se pasó a «En producción», sin verificar: al conectar sale el aviso
  «app no verificada» (Configuración avanzada → Ir a…), límite de 100 usuarios. Los tokens emitidos en modo prueba
  siguen caducando: hay que reconectar una vez Calendar, Gmail y Search Console desde el CRM.

## 2026-12-11 — Comisiones rediseñada: «Próxima liquidación» y liquidaciones agrupadas

`ComisionesPage.tsx` cambia de diseño (Gabriel eligió la propuesta 1 de 8). Arriba, la tarjeta «Próxima liquidación»
con el total pendiente, el reparto Gabriel/Santiago y el botón «Marcar como liquidada hoy» (marca todos los cobros
pendientes); al lado, la tabla de cobros pendientes (se pueden liquidar solo algunos seleccionándolos). Debajo,
«Liquidaciones hechas»: los cobros de `comisiones_cobros` agrupados por `recibida_en`, plegables, con «Deshacer esta
liquidación» (pide confirmación). Mismo modelo de datos: sin tabla nueva, una liquidación es el conjunto de filas con la
misma fecha. Se quitan el buscador y el filtro Todas/Pendientes/Recibidas, que ya no hacen falta.

## 2026-12-11 — Registro del presupuesto y ficha nueva (propuesta 8 + plan de pago arriba)

- Tabla nueva `presupuesto_registro` (migración `20261211192031_presupuesto_registro.sql`): entradas con fecha,
  tipo (origen, version, firma, pago, acuerdo, email, pendiente, nota), título, detalle, autor, `datos` jsonb
  (versiones: `{version, total_ttc, cambios:[{ref, partida, antes, ahora}]}`) y `resuelto` para los pendientes.
  Las 95 notas internas existentes se copiaron como entrada «nota»; `presupuestos.nota_interna` se conserva pero
  la ficha ya no la edita. P-2026-0097 (Guarnieri) lleva el historial completo como ejemplo real.
- Ficha de presupuesto (`DocumentoDetalleInline.tsx`), diseño elegido por Gabriel: plan de pago arriba del todo
  (sin cifras resumen, que «no aportan»), cuatro tarjetas (estado y firma, dinero, siguiente paso = primer
  pendiente abierto, cliente), y debajo el registro a la izquierda (`RegistroPresupuesto.tsx`: pendientes con
  casilla, versiones solo si hay más de una, línea de tiempo que mezcla el registro con `documento_eventos`) y el
  documento a la derecha. Sin el recuadro Firmado/Cobrado/Falta (Gabriel: no aporta). Las facturas no cambian.
- `estadoPlazos`: el último plazo va siempre con la factura final; un acompte de más (AC-2026-0024 de Guarnieri,
  cobro de más que se descuenta al final) ya no lo marca como facturado. Test añadido.
- Pendiente: `PendienteEnvioDetalle.tsx` (Solicitudes) sigue mostrando `nota_interna`.

## 2026-12-12 — Cuenta contable habitual por proveedor (Plan A)

- Columna nueva `proveedores.cuenta_contable_habitual` (texto, `^[0-9]{3,6}$`, migración
  `20261212125121_proveedores_cuenta_contable_habitual.sql`). Relleno inicial aprobado por Gabriel y comprobado
  contra su histórico de gastos pagados: ALKAIN 605 (20 de 26), EasyGas 6061 (12 de 13), Anthropic 626 (5 de 5),
  Galban 604 (3 de 3), Leroy Merlin 601 (2 de 2), Lur Berri 6063 (2 de 3). El resto queda NULL.
- `finanzas/proveedores/cuentaHabitual.ts` (con tests): `sugerirCuentaHabitual()` (≥ 2 gastos pagados y ≥ 60 % en la
  misma cuenta) y `cuentaAlCambiarProveedor()`, que nunca pisa una cuenta elegida a mano.
- `ProveedorForm`: selector «Cuenta contable habitual» con las mismas cuentas que el `CategoriaPicker` de Gastos y la
  pista «Sugerida por su histórico» (clic para usarla) si el campo está vacío. `ProveedorPreview` la muestra.
- `GastoForm`: al elegir o crear proveedor, y al abrir «Registrar pago» de un pendiente con proveedor y sin cuenta, se
  propone la habitual. Cuenta «tocada a mano» = la que ya traía el gasto (edición, duplicado) o elegida aquí
  (categoría, plantilla rápida, kilometraje): esa no se cambia.
- Conciliación: en «Nuevo gasto» de `ConciliarMovimientoModal` el proveedor propone su cuenta si no se eligió otra;
  `crearGastoPendienteDesdeMovimiento` usa la cuenta de la regla y, si no tiene, la habitual del proveedor.

## 2026-12-12 — Versiones de presupuesto (`presupuesto_versiones`)

Plan aprobado por Gabriel. Decisiones suyas: (1) si el cliente ya firmó y cambian los precios, se hace una versión
nueva que se vuelve a firmar y sustituye a la firmada; si solo se añaden trabajos, se sugiere un avenant. (2) Al
guardar cambios de importe en un presupuesto ya enviado se pregunta cada vez: «Versión nueva» (por defecto) o
«Corrección de la Vx». (3) La etiqueta de versión no sale en el PDF; solo al descargar una versión antigua el
fichero lleva el sufijo `_V1`.

- Modelo: la fila de `presupuestos` es siempre la versión en curso (`version_id`); `version_aceptada_id` apunta a
  la que aceptó el cliente. Cada versión guarda líneas, plan, nota, traducción, formato, título, IVA, T&C,
  condiciones, portada, fechas, totales y su sobre de Documenso. Después de aceptar, una versión nueva es una
  PROPUESTA en `presupuesto_versiones` y no toca la fila hasta que se acepta.
- Migraciones: `20261212133316_presupuesto_versiones.sql` (tabla, RLS sin DELETE, trigger
  `presupuesto_versiones_inmutable` que no deja cambiar el contenido de la versión aceptada, RPC
  `congelar_version_presupuesto`, `restaurar_version_presupuesto`, `marcar_version_aceptada` y relleno de los 100
  presupuestos vivos desde el registro), `20261212133623_presupuesto_versiones_rouquette_reconstruida.sql` (V1 y V2
  de P-2026-0115 reconstruidas desde los PDF enviados, origen `reconstruida`) y
  `20261212133743_presupuesto_versiones_etiqueta_en_registro.sql` (la RPC escribe también `datos.version` = número
  de la etiqueta, porque la ficha anterior enseñaba la V2.2 como «V4»; y el sobre de la versión en curso se copia a
  su versión).
- Interfaz: `VersionesPresupuesto.tsx` (chips En curso / Aceptada / Propuesta / Reconstruida / Solo resumen, sin
  límite; franja de solo lectura con «Descargar PDF de esta versión», «Trabajar sobre esta versión» antes de
  aceptar, y «Editar propuesta», enlace de firma y «Marcar Vx como aceptada» para las propuestas). Las versiones
  salen del bloque del registro (`RegistroPresupuesto.tsx`). Lógica pura en `versiones.ts` (con tests) y acciones en
  `versionesAcciones.ts`.
- `PresupuestoForm`: V1 al crear; en Borrador la versión en curso se sincroniza sola; en un presupuesto enviado,
  diálogo versión nueva / corrección; en uno aceptado (firmado o a mano) un cambio de importes se guarda como
  propuesta, con el aviso de qué versión aceptó el cliente y los acomptes ya facturados; con factura final, bloqueo.
- Aceptación manual (ficha, lista, acción masiva, factura creada desde el presupuesto) llama a
  `marcar_version_aceptada`. Aceptar una propuesta copia su contenido a la fila sin cambiar el estado, así que el
  acompte automático no vuelve a saltar.
- Documenso: `documenso-crear-envelope` acepta `versionId` (sobre de una propuesta, guardado solo en la versión) y,
  sin él, guarda el sobre también en la versión en curso. `documenso-webhook` busca primero el sobre en
  `presupuesto_versiones`: una propuesta firmada sustituye a la versión aceptada (aunque ya estuviera firmada) con
  el nombre y la fecha de la firma nueva; el sobre de una versión antigua se ignora y el evento la nombra.
- `creador-presupuestos` congela la versión por RPC al crear y en cada versión nueva.

## 2026-12-10 — Solicitudes: bandeja «Hoy», seguimiento de presupuestos, embudo completo y duplicados

- `alerta-diaria`: las «respuestas de cliente sin revisar» buscaban `estado = 'Nueva'` con `mensaje_enviado_en`, un caso
  que no existe desde el 26/08 (revisar-gmail ya no devuelve a «Nueva»), así que nunca salían en el email. Ahora usan el
  mismo criterio que `tieneRespuestaSinRevisar` (Enviada/Aceptada, `ultima_respuesta_revisada = false`, visita sin cerrar).
  Hay que desplegarla.
- Ficha de solicitud: el botón «Aceptado y enviado» pasa a «Respondida, en espera» (pone `Enviada`, que se ve como «En
  espera»; nunca aceptaba nada). Mismo flujo y mismo evento `solicitud_respondida`.
- Campana: el aviso «Gmail sin revisar» salta a las 24 h sin revisión correcta (antes 36 h); el de error ya existía.
- Pestañas nuevas en `/solicitudes` (y en el Sidebar, con Asistente web y Webs filiales; títulos en Topbar):
  - **Hoy** (primera; `/solicitudes` redirige aquí, `HoyPanel.tsx`): respuestas sin revisar, WhatsApp/SMS por enviar,
    visitas realizadas sin presupuesto, presupuestos que caducan en ≤ 7 días (o ya caducados) y solicitudes nuevas; cada
    fila abre su ficha. Sin consultas propias: usa las de la página (mismas queryKey que Sidebar) y las de Avisos, que
    se sacaron a `consultasAvisos.ts` (hooks) y `avisos.ts` (cálculo puro, con tests) para que las dos pestañas cuenten igual.
  - **Seguimiento** (`SeguimientoPanel.tsx`, `seguimiento.ts`): presupuestos Pendiente, no orientativos, sin eliminar y
    sin cerrar, con fecha de envío (evento `presupuesto_enviado` o, si no hay, fecha de emisión), días y el recordatorio
    que toca (3 días; a los 7 el segundo aunque se mandara el primero). La fila abre la ficha de seguimiento que ya
    existía (`SolicitudDetalle` tipo `seguimiento`), que ahora genera el borrador con `generar-mensaje-ia` pasando
    `recordatorio_dias`. Nada se envía; «Marcar recordatorio como enviado» solo anota `mensaje_seguimiento_enviado_en`.
    `generar-mensaje-ia` hay que desplegarla (sin desplegar, el borrador sale como un seguimiento genérico).
- Embudo (`EmbudoSolicitudes.tsx`, `embudo.ts`, con tests): añade firmado, obra finalizada y factura cobrada solo si hay
  alguno en el período, días de media entre cada etapa y la anterior (cliente = solicitud; los eventos de presupuesto se
  asignan por el vínculo) y una tabla de conversión por canal (web, asistente, email directo, webs filiales,
  WhatsApp/llamada/SMS, a mano). Sigue sin contar orientativos. `ETAPAS_FUNNEL_SOLICITUD` (Dashboard) no se ha tocado.
- Duplicados en la ficha (`DuplicadosAviso.tsx`, `duplicados.ts`): otra solicitud, visita o presupuesto con el mismo
  teléfono (9 dígitos) o email, con enlace y «Unir». Unir una solicitud trae su visita/presupuesto si esta no los tiene,
  la marca Eliminada con nota y borra su rastro en el embudo (igual que Eliminar); unir una visita o un presupuesto lo
  vincula y pasa la solicitud a Aceptada. Los eventos se registran como en el resto del módulo (`visita_agendada` solo
  con fecha).
- Plantillas de respuesta en la ficha (`PlantillasRespuesta.tsx`, `textosPlantillas.ts`): fuera de zona y sin hueco, ES/FR,
  solo para copiar. Se abre sola cuando `solicitud-web` dejó su marca en el comentario («Fuera de zona…» o «El hueco
  elegido ya estaba ocupado…»); si se cambian esos textos allí, hay que cambiarlos aquí.
- Sin migraciones.

## 2026-12-10 — Contabilidad: apertura del ejercicio, liquidación de TVA, arqueo, cierre mensual, gran libro, validador FEC y pago atómico

- **Asientos de apertura (à-nouveaux, pendiente L10 de la auditoría fiscal 2026-10-09)**: `src/lib/aperturaEjercicio.ts`
  (con tests) y paso 4 «Abrir el ejercicio siguiente» en Fiscalidad → Cierre de ejercicio. Saldos de las cuentas de
  balance (clases 1 a 5) al 31/12, fechados el 01/01 siguiente; el resultado del ejercicio va a 120/129 si las cuentas
  no están aprobadas y a 110/119 si ya lo están; el de ejercicios anteriores, a 110/119 (como el Libro mayor). Exige el
  ejercicio cerrado (bloqueo hasta su 31/12) y que el libro cuadre. Se guardan en **tabla propia `asientos_apertura`**
  (inalterable, unique por ejercicio y cuenta = idempotente), no en `asientos_contables`: todo el CRM acumula el libro
  desde el origen y los contaría dos veces. Solo los usa el FEC: van los primeros, diario `AN`, escritura `AN00001`.
  Mejor generarla después de aprobar las cuentas: si se genera antes, el resultado queda en 120/129 en el FEC y la OD de
  la reserva legal (110 → 106) no lo mueve de ahí.
- **Liquidación de TVA al declarar la CA3** (`src/lib/liquidacionTva.ts`, con tests): «Marcar como declarada» abre la
  propuesta de asiento y el usuario elige registrar y declarar, declarar sin asiento o cancelar. Mismo criterio que la
  liquidación manual de septiembre (reproducida en el test): 44571/4452/44562/44566/445661/445662 por su saldo exacto
  del libro en el mes (sin las liquidaciones anteriores), 44551 (línea 28) y 44567 (líneas 22 y 27) con la CA3 en euros
  enteros, diferencia a 658/758, fecha de hoy, concepto «Liquidation TVA <mois> <année> (CA3)». No se propone si ya hay
  una liquidación viva de ese mes. Aviso si la diferencia pasa de 2 €.
- **Arqueo del banco y cierre mensual**: tabla `saldos_banco` (saldo del extracto por fecha y origen `ofx`/`manual`). Al
  importar un OFX se guarda su `LEDGERBAL` (`parseSaldoOfx`). Página `/contabilidad/cierre-mensual`: por mes, saldo del
  extracto frente a la 512 del libro a la misma fecha, y la lista de comprobación (banco sin pendientes, gastos
  pendientes completados, CA3 declarada, periodo bloqueado) con enlace a cada pantalla. Solo escribe el saldo manual.
- **Gran libro**: en el Libro mayor, al pulsar una cuenta se abre su detalle (página completa): report à nouveau,
  movimientos con diario y nº de escritura (los mismos del FEC, `numerarEscrituras`), saldo acumulado y totales.
  Exportación del gran libro completo en PDF y CSV (`src/lib/granLibro.ts`, `generarPdfGranLibro.ts`).
- **Validador del FEC** (`validarFec` en `fec.ts`, con tests) y botón «Comprobar FEC» en Libro diario: 18 columnas,
  tabulador, fechas AAAAMMJJ, importes con coma, campos obligatorios, EcritureNum continuo por diario, una fecha y un
  diario por escritura, escrituras cuadradas, fechas dentro del ejercicio. No sustituye a **Test Compta Demat** de la
  DGFiP, que hay que pasar con el fichero exportado.
- **Pago + asiento atómicos**: función `registrar_pago_factura` (SECURITY INVOKER: RLS, bloqueo e inalterabilidad
  siguen aplicando). `registrarPagoFactura` ya no inserta el pago y luego el asiento (con anulación si fallaba). La
  emisión de facturas **no** se ha pasado a RPC: el número lo pone un trigger en el INSERT y va en el concepto del
  asiento, y las facturas se crean desde la UI de facturas y desde `acompte-automatico`; queda para otra ronda.
- Migraciones (sin aplicar): `20261210180000_asientos_apertura`, `20261210180100_saldos_banco`,
  `20261210180200_registrar_pago_factura_atomico`. Hay que aplicarlas **antes** de publicar el frontend: el export FEC
  lee `asientos_apertura` y el registro de pagos llama a la función nueva.

## 2026-12-10 — Finanzas: firma cancelada, PDF congelado, borradores de Gmail, previsión y más

Aprobado por Gabriel. Migraciones `20261210120000_facturas_pdf_congelado`, `20261210120100_recordatorios_pago_manuales`
y `20261210120200_proveedores_papelera` (sin aplicar al escribir esto).

- **Firma cancelada al rechazar, papelera o caducar**: `_shared/documenso.ts` (`cancelarFirmaPendiente`) es la única
  lógica de cancelación; la usan `documenso-crear-envelope` (nueva acción `cancelar`, que llama el CRM desde
  `cancelarFirmasPendientes` en `src/lib/documenso.ts`) y `automatizaciones-crm` al caducar. Deja
  `documenso_estado = 'CANCELADO'` y quita el enlace. Si falla, aviso y el cambio de estado sigue.
- **PDF de factura congelado** (`src/lib/pdfFacturaCongelado.ts`, bucket privado `facturas-emitidas`,
  `facturas.pdf_congelado_path`): se guarda al emitir desde el formulario y, en las ya emitidas, la primera vez que se
  abre (con los datos de ese momento, incluido el estado de cobro impreso). No se regeneraron en masa. Una vez
  guardado, el trigger `proteger_factura_emitida` no deja cambiar la ruta. El ZIP no congela.
- **«Preparar email»** en la ficha de presupuesto y factura: Edge Function `preparar-email-documento` crea un
  BORRADOR en Gmail (nunca envía) con `<numero>.pdf`, texto en el idioma del documento, enlace de firma como anchor
  text, firma de Gabriel con su WhatsApp y aviso de cambio de cuenta si el cliente solo pagó antes del 2026-09-25.
  Registra evento, nota en la ficha y `presupuesto_enviado` (una vez, fuente `email_directo`). El scope de Gmail
  añade `gmail.compose`: **hay que reconectar Gmail**.
- **Previsión de cobros a 90 días**: pestaña en Facturas (`previsionCobros.ts` + `PrevisionCobrosTab.tsx`), por
  semanas, con «Atrasado» aparte; saldo real con `pagos_factura` no anulados y rectificativas; plazos con
  `fecha_prevista` aún sin factura de presupuestos aceptados.
- **Recordatorio manual registrado**: fila en `recordatorios_pago` con `origen = 'manual'` (sin `paso`) + evento de la
  factura; también desde la ficha. `recordatorio-pago-automatico` no envía ni programa ese mismo día (hora de Francia)
  y solo cuenta los automáticos para sus pasos.
- **Rectificativa parcial** (`rectificativaParcial.ts`): se eligen líneas y cantidad o importe sin IVA; lo ya
  rectificado por rectificativas previas se descuenta y no se puede pasar de lo pendiente. Numeración R/RE sigue en
  la BD.
- **Proveedores a la papelera** (`eliminado_en`): todas las lecturas de `['proveedores']` filtran; aviso de gastos
  vinculados también en el borrado masivo; pestaña nueva en `/papelera`. TVA intracomunitaria FR calculada desde el
  SIREN al elegir la empresa (`tvaIntracomDesdeSiren`), editable.
- **Facturas**: filtro por tipo (final, normal, anticipo, rectificativa) y búsqueda también por dirección.

- **Fiscalidad: calendario automático, importes estimados, avisos por email y baremos por año** (2026-12-10,
  aprobado por Gabriel; sin aplicar ni desplegar):
  - **Calendario**: `useCalendarioFiscalAutomatico` (montado en `FiscalidadPage`) genera al abrir Fiscalidad el año en
    curso si falta y, desde el 1 de diciembre, el siguiente. Idempotente también en la base: restricción única
    `(tipo, fecha_limite)` y upsert con `ignoreDuplicates`. El selector de `TabCalendario` va de 2026 al año siguiente
    (o al último con échéances).
  - **Pagos provisionales URSSAF** (`COTISATIONS_PROVISIONALES`) desde 2027: prélèvement mensual el día 5 (claves
    `tns_provisional_periodicidad` 1/3 y `tns_provisional_dia`; trimestral = 5/2, 5/5, 5/8, 5/11). En 2026 no se
    generan (calendario del alta sin confirmar, auditoría 2026-10-09). No salen en la campana (son domiciliación
    mensual); sí en el email.
  - **`importe_estimado`** (siempre «estimado» en pantalla y email), todo desde `generarEcheances(anio, config, datos)`:
    CA3 = lo declarado en el asistente (línea 32/28 de `declaraciones_iva`) o la TVA neta del libro del mes
    (`tvaNetaPorMes`: 44571 + 4452 − 4456x, sin las OD; cuadra al euro con septiembre y octubre). El cálculo del
    asistente está dentro de `AsistenteIvaPage` (contabilidad) y no se podía extraer sin tocarlo: pendiente sacarlo a
    una función pura. Acomptes de IS = 25 % del IS del ejercicio anterior llevado a 12 meses, nada si no pasa de
    3.000 €, en 2027 marzo 0 y junio 50 % (`importeAcompteIS`); solde = IS − acomptes; CFE solo con `cfe_importe`;
    provisionales = `calcularTNS` de la rémunération configurada / 12 (o / 4). Se refrescan al abrir Fiscalidad.
  - **Avisos por email**: Edge Function `avisos-fiscales` + cron `avisos-fiscales-diario` (06:15 UTC). Échéances no
    hechas que vencen en ≤ 7 días, un email a reformasordonezeus@gmail.com por SMTP, una sola vez por échéance
    (`aviso_enviado_en`, se marca tras el envío). Lógica pura en `_shared/estimacionFiscal.ts`, que también importa el
    frontend (una sola copia).
  - **`fiscal_config` por año**: columna `anio` (null = claves de calendario), única `(clave, anio)` NULLS NOT DISTINCT,
    `pass_2026` → `pass`, los baremos actuales marcados 2026. `resolverConfigFiscal` usa el año pedido y, si es
    posterior al último cargado, `anioSinBaremos`: aviso en Fiscalidad y en la campana («faltan los baremos de 2027»),
    calculando mientras con los del último año. `useEjercicioFiscal(anio)` usa los baremos de su año.
  - **Assurance décennale**: aviso real en la campana 60 días antes (y vencida). Hook `useAssuranceDecennale.ts`.
  - **Inmovilizado**: botón «Generar dotaciones del ejercicio» con resumen (activos, importes, total) antes de
    confirmar; usa `generarDotacionEjercicio`, idempotente.
  - Textos: FAQ de Cotisations (ejemplos con el baremo real, mínimo TNS ≈ 1.250-1.300 €/año) y Documentos (el acta de
    aprobación está en Cierre de ejercicio).
  - **Edifiscale**: no hay documentación pública del importador. El CSV de `LibroMayorPage` coincide con el modelo
    real (`Compte;Libellé;Débit;Crédit`, 6 dígitos, coma decimal, saldos) salvo en que entrecomilla todos los campos
    y usa CRLF (el modelo: sin comillas, LF) y en que una cuenta de más de 6 dígitos no se recorta. Probar con un
    import real antes de la liasse de 2026.

## 2026-12-13 — Publicado el paquete del 10/12 (rama `integracion-10dic`)

Gabriel veía «la versión antigua»: producción estaba al día con `main`, pero el trabajo del 10/12 (Solicitudes
con bandeja Hoy, Contabilidad con apertura/TVA/cierre mensual/FEC, Fiscalidad con calendario automático y
Finanzas con firma cancelada, previsión de cobros y rectificativa parcial) se quedó en `integracion-10dic` sin
unirse a `main`. Las migraciones de Finanzas/Contabilidad y 5 Edge Functions ya estaban en producción desde el
10/12; el frontend no.
- Unión en `main` con 5 conflictos resueltos (versiones de presupuesto + avisos de cancelación de firma;
  proveedores con cuenta habitual + papelera; `documenso-crear-envelope` con `versionId` + acción `cancelar`).
- Aplicadas las 3 migraciones de Fiscalidad (ficheros renombrados a la versión de producción 20261213120358,
  …120400 y …120402) y desplegadas `avisos-fiscales` (nueva, cron 06:15 UTC) y `documenso-crear-envelope`.
- Regla: antes de dar por publicado un cambio, comprobar que no queda trabajo en ramas o worktrees sin unir
  (`git log main..<rama>`).

## 2026-12-13 — Visitas y Calendario con el diseño elegido el 12/12 (propuestas 3 y 9)

Artefacto «CRM · Visitas · 8 propuestas»: Visitas = propuesta 3, Calendario = propuesta 9 (semana de la 2 dentro
de la estructura de la 3).
- Cabecera común (`VisitasCabecera.tsx`): selector Tabla / Calendario (enlaces a `/visitas` y `/calendario`),
  Nueva visita y KPI Hoy · Semana (con cuántas en francés y en español) · Pendientes (con confirmación enviada) ·
  Confirmación programada. Sustituye a los KPI anteriores (Total, Confirmadas, Francia, España).
- Visitas: filas en tarjeta (`VisitaFilaTarjeta.tsx`) con día grande, etiqueta FR/ES, lugar, estado + dato de
  confirmación, cuenta atrás y evento de Calendar; secciones Próximas / Anteriores (por tandas de 15). Se
  conservan selección múltiple, acciones rápidas de estado, Modificar / Reprogramar / Eliminar (papelera) y
  los filtros de empleado y fechas; se añade filtro de idioma. La fila abre la ficha a página completa
  (`/visitas/:id`), ya no el modal de resumen (el modal sigue en Inicio).
- Calendario: vista Semana por defecto (`SemanaEquipo.tsx`, sustituye a `VistaSemanal.tsx`): lunes a sábado,
  mañana (< 15:00) y tarde, un solo carril «Equipo», bloques con FR/ES + hora y apellido · zona, detalle al pasar
  el ratón (`VisitaTooltip.tsx`), filtros por estado e idioma. Arrastrar una pendiente la reprograma: misma
  franja conserva la hora, la otra franja pasa a 12:00 / 18:00. Las del domingo no tienen columna: se avisa
  abajo. La vista Mes se conserva (échéances fiscales y Ruta del día).
- Estados: solo Pendiente, Realizada y Cancelada en pantalla (`estadoVisible()` en `semanaVisitas.ts`); un
  estado vacío o desconocido se ve como Pendiente (en BD hoy solo hay 4 null, todos en la papelera). No cambia
  nada guardado ni `cambiarEstadoVisita()`. La confirmación al cliente es un dato (`confirmacionCliente()`):
  programada si hay `aviso_cliente_programado_en` y sigue pendiente; enviada si hay `aviso_enviado_en` y
  `aviso_cliente_email`.
- Sin las animaciones de entrada del artefacto (regla de no animaciones decorativas).

## 2026-12-13 — Rediseño de Facturas (propuesta 1) y Proveedores (propuesta 2)

- **Facturas** (`FacturasPage.tsx`, `TablaFacturasDeuda.tsx`, `antiguedadDeuda.ts` con tests): diseño «Antigüedad de
  deuda». Franja por tramos (aún no vence · 1–7 · 8–30 · más de 30 días) que filtra la tabla; vistas Por cobrar /
  Todas / Cobradas / Rectificativas (sustituyen al filtro por estado) y FR + ES / Francia / España. En «Por cobrar»
  la tabla va agrupada por tramo con subtotal. El saldo sale de `saldosPendientes` (pagos no anulados y
  rectificativas), «cobrado en el mes» de `pagos_factura` y los puntos 1/3–3/3 de `recordatorios_pago` (solo los
  automáticos, con `paso`). Se mantienen tipo, fechas, ZIP, selección múltiple, menú de fila y Previsión de cobros;
  el detalle sigue siendo `DocumentoDetalleInline`. Los KPI pasan a una línea de resumen (facturado FR/ES incluido).
  Sin la animación FLIP del diseño (CLAUDE.md prohíbe animaciones decorativas) y sin orden por columnas.
- **Proveedores** (`ProveedoresPage.tsx`, `ProveedorPreview.tsx`, `directorio.ts` con tests): directorio de tarjetas
  con Llamar (tel:), WhatsApp (wa.me) y Email (mailto:), gasto del año y último gasto (solo gastos pagados), aviso de
  datos que faltan. No hay campo «oficio»: las secciones salen de la cuenta contable habitual con los grupos del
  selector de Gastos (`GRUPOS_CATEGORIA`) más «Sin cuenta habitual». Sin «contacto» en la BD: la tarjeta muestra la
  dirección. Ficha nueva con cifras del año, gasto por mes, datos fiscales y últimos gastos con justificante. Se
  mantienen exportar CSV (con la cuenta habitual), ZIP, papelera y borrado masivo (casilla en cada tarjeta).

## 2026-12-13 — Lista de Presupuestos «Dos países» (propuesta 7, elegida por Gabriel el 12/12)

- `PresupuestosPage.tsx`: vista «Por país» (Francia | España en dos columnas, cada una con sus KPIs y su tabla) y
  «Juntos» (una tabla con la columna de país). La franja «Francia + España» va siempre arriba, en las dos vistas.
  Pulsar el nombre del país, su etiqueta FR/ES o la etiqueta de una fila deja solo ese país («← Ver los dos países»
  vuelve). Estado y tipo pasan a segmentos con contador; se mantienen búsqueda (número, cliente, dirección, sin
  acentos), fechas de emisión, ZIP (toma el país si hay uno solo), selección múltiple, ordenar columnas, papelera y
  ficha a página completa.
- KPIs adaptados al filtro (`listaKpis.ts`, con tests): Todos (aceptado, en espera, TVA/IVA prevista, reparto por
  estado), Aceptados (sin primer cobro, primer cobro recibido, todo cobrado, falta por cobrar), Pendientes (en
  espera, caducan esta semana, caducados, con enlace de firma), Borradores (sin enviar, sin enlace, orientativos por
  convertir = aceptados sin presupuesto normal con `presupuesto_origen_id`) y Rechazados (nº, importe perdido, % sobre
  enviados). Lo cobrado sale de `pagos_factura` no anulados de las facturas del presupuesto (sin rectificativas),
  queryKey `['pagos_factura', 'por-presupuesto']`. Las tarjetas de fase filtran la lista (chip para quitarlo). El badge
  Pagado / Primer pago recibido de las filas usa la misma fase.
- Filas: dos acciones rápidas siempre visibles según estado y fase (`AccionesFila` con `siempreVisible`) + menú. Al
  menú se añaden «Copiar enlace de firma», «Relanzar» y «Volver a borrador» (antes era acción rápida de aceptados y
  rechazados; sigue bloqueado si está firmado).
- «Relanzar» (pendientes): `RelanzarModal` + `relance.ts` preparan asunto y mensaje en el idioma del presupuesto;
  «Copiar mensaje» copia HTML con el enlace de firma como texto enlazado, «Copiar y abrir Gmail» abre una redacción
  con destinatario y asunto, WhatsApp abre wa.me con el texto. Nunca envía nada. La primera vez deja una entrada
  `email` «Relance preparado» en `presupuesto_registro`.
- Vistas guardadas compartidas por todo el equipo: tabla `presupuestos_vistas` (migración
  `20261213150000_presupuestos_vistas.sql`, RLS `es_miembro_equipo()`), **sin aplicar en producción**: hasta entonces
  el botón «Vistas» sale desactivado y la lista funciona igual.

## 2026-12-13 — Ficha de cliente por obra (propuesta 8)

Diseño elegido por Gabriel el 12/12 (artefacto «CRM · Ficha de cliente · 8 propuestas», propuesta 8).
- `ClienteDetalleContenido.tsx`: a la izquierda cliente, contacto (la dirección abre Google Maps en pestaña nueva,
  `urlGoogleMaps` en `lib/direcciones.ts`), acciones rápidas (llamar, WhatsApp, email, descargar ficha), lista de
  obras con «Todo el cliente» y secciones: «Obras y documentos» (antes Resumen, Finanzas y Notas), «Datos y
  etiquetas» (`ClienteDatosVista.tsx`, antes Datos y Pipeline, más etiquetas), «Historial» y «Privacidad». Al elegir
  una obra se filtran cifras, presupuestos, facturas, pagos, notas, visitas, planning, fotos e historial.
- La obra se deduce sin migraciones (`obrasCliente.ts`, con tests): vínculos visita/presupuesto/orientativo/avenant/
  factura/rectificativa/planning/galería. Lo que queda sin documentos (la revisión de final de obra de Ricardo) se une
  por dirección (calle y número normalizados) a la obra con documentos de esa dirección que empezó antes; dos obras
  con documentos propios nunca se funden por dirección. Limitación: una visita nueva en una casa donde ya hubo obra
  se ve dentro de la obra anterior hasta que se cree su presupuesto vinculado a la visita.
- Una nota escrita con una obra elegida se guarda en la visita más reciente de esa obra (`notas_cliente` solo tiene
  `visita_id`). Dentro del modal (`ClienteFicha`, prop `compacto`) las obras van encima del contenido.

## 2026-12-13 — Contabilidad rediseñada: archivador con pestañas, documento y mesa de conciliación

Diseño elegido por Gabriel el 12/12 en el artefacto «CRM · Contabilidad · 8 propuestas» (propuesta 9: pestañas de
la 1, documento de la 5, banco de la 3; Comisiones se queda como estaba). Solo presentación: ni cálculos ni
escrituras contables cambian.

- `ContabilidadLayout.tsx`: ruta de layout que envuelve todas las `/contabilidad/*` (pasa el contexto de
  `AppLayout` a las hijas con `useOutletContext`). Migas «Contabilidad / Ejercicio», píldoras de periodo
  (bloqueado hasta / abierto desde, de `empresa_config.fecha_bloqueo_contable`), pestañas de archivador (Ingresos,
  Comisiones, Gastos, Resultado, Banco | Diario, Mayor, Op. diversas, Cierre con «FR») y hoja blanca. Contadores
  de Gastos y Banco con las mismas queryKey/select que el badge del Sidebar y Cierre mensual.
- `CabeceraContable.tsx`: cabecera común de cada pestaña (título de 28 px, descripción, ⓘ y acciones).
- `Table` admite `cabecera="suave"` (verde claro, sin cebra), usada en las tablas de Contabilidad y Gastos. Fuera
  de la regla general del CRM a propósito (Gabriel: «cabeceras tal cual la opción 9»). Comisiones mantiene la de
  la regla.
- Resultado: cascada ingresos → gastos por categoría (6 + «Otros») → resultado y cuenta de resultados numerada
  (A/B/C, botón de copiar importe), junto a la tabla mes a mes de siempre.
- Movimientos bancarios: arqueo arriba (último saldo del extracto − 512 del libro = diferencia, mismo cálculo que
  Cierre mensual) y resumen de lo pendiente; los pendientes en mesa de dos columnas (extracto | CRM) con
  «Conciliar» (acepta la sugerencia), «Buscar otro» / «Conciliar a mano» (abre `ConciliarMovimientoModal`) e
  «Ignorar»; casilla por movimiento para las acciones en bloque. Historial plegable con los filtros y la tabla de
  antes (Deshacer incluido). Sin la animación de parejas ni las de la cascada: CLAUDE.md prohíbe animaciones
  decorativas.

## 2026-12-13 — Configuración rediseñada («propuesta 9») y cifras tabulares en todo el CRM

Implementado lo que Gabriel eligió el 12/12 en los artefactos «CRM · Ajustes · 8 propuestas» (propuesta 9) y
«CRM · Fuentes para las cifras» (opción C).
- **Tipografía**: `body { font-variant-numeric: tabular-nums }` en `globals.css` (también inputs y botones). Todo
  sigue en Poppins; solo cambian las cifras, que quedan en columna en importes, tablas y KPIs.
- **Configuración**: columna de grupos con «Centro de control» primero (aviso rojo si una integración está caída),
  pestañas de sección arriba y la sección en la URL (`/configuracion?seccion=bloque-…`; `bloque-espana`,
  `bloque-francia` y `bloque-gcal` redirigen a los nuevos `bloque-datos` y `bloque-integraciones`). Ficheros:
  `ajustesNav.ts` (grupos e índice de búsqueda), `CentroControl.tsx`, `IntegracionesHub.tsx`,
  `DatosEmpresaFicha.tsx` + `datosEmpresa.ts`, `RegistroCambiosSection.tsx`, `BuscadorAjustes.tsx`,
  `useEstadoAjustes.ts`.
- **Estado de las conexiones**: sale de `google_config` (`*_caido_desde` que anota automatizaciones-crm),
  `empresa_config.firma_caida_desde` (Documenso, mismo select que la campana) y `banco_conexiones`. Super PDP no
  tiene estado en el CRM: sale «Sin activar» hasta que se conecte.
- **Datos de empresa**: ficha que se lee primero y se edita por bloque (Francia, España, Cuentas bancarias,
  Contacto); IBAN oculto con «Mostrar»; el guardado fusiona campo a campo sobre los datos frescos.
- **Registro de cambios**: tabla `config_cambios` (migración `20261213210000_config_cambios.sql`, pendiente de
  aplicar). `registrarCambiosConfig()` anota solo lo que cambió; sin la tabla, el insert falla en silencio y la
  pantalla muestra el registro vacío. Regla: un guardado nuevo en Configuración llama a `registrarCambiosConfig`.
- **Búsqueda**: «Buscar en ajustes» con `/` o Ctrl+K (en Configuración se adelanta al buscador global salvo con el
  foco en un campo de texto); abre la sección y resalta el ajuste.

## 2026-12-13 — Rediseños del 12/12 pasados al CRM y publicados

Gabriel vio que el CRM seguía con las pantallas antiguas: los diseños elegidos el 12/12 en los artefactos nunca se
habían programado. Se implementaron en paralelo y se unieron en `integracion-13dic`: tipografía C (cifras
tabulares), Ajustes propuesta 9 (centro de control, buscador, registro de cambios, Datos de empresa nuevos),
Presupuestos propuesta 7, ficha de cliente por obra (propuesta 8), Facturas 1, Proveedores 2, Visitas 3 +
calendario 9 y Contabilidad (pestañas 1, estilo 5, banco 3, cabeceras 9). Migraciones `presupuestos_vistas` y
`config_cambios` aplicadas en producción con su versión real. Móvil queda pendiente de que Gabriel diga la propuesta.

## 2026-12-13 — Animaciones de las propuestas en Presupuestos, Facturas, Proveedores y Visitas

Gabriel permite ya las animaciones y quiere las que se vieron en las propuestas elegidas el 12/12. Copiadas de los
artefactos (duraciones 160/320/600 ms y curva `cubic-bezier(.2,.7,.2,1)`, muelle en tarjetas y bloques) en
`src/styles/animaciones-finanzas-visitas.css`, importado en `main.tsx`. Todo dentro de
`prefers-reduced-motion: no-preference`: con «reducir movimiento» no se anima nada (y el cambio de vista de
Presupuestos y el FLIP de Facturas lo comprueban con `matchMedia`).
- **Presupuestos (P7)**: al cambiar «Por país» / «Juntos» las mitades salen hacia los lados y las nuevas entran
  deslizándose (320 ms); los KPI entran escalonados (45 ms) al cambiar el juego de tarjetas y la barra de fases crece
  desde la izquierda (600 ms).
- **Facturas (P1)**: las filas se reordenan con FLIP al cambiar vista, país o tramo, las nuevas suben 6 px; la barra
  de cobrado transiciona en 600 ms; el detalle entra subiendo.
- **Proveedores (P2)**: tarjetas que aparecen escalonadas (40 ms) al cambiar de oficio o búsqueda y se levantan
  2 px al pasar el ratón; la ficha entra subiendo y las barras del gasto por mes crecen desde abajo.
- **Visitas (P3) / Calendario (P9)**: el panel entra deslizándose (tabla desde la izquierda, calendario y detalle
  desde la derecha); las filas se desplazan 2 px al pasar el ratón; los bloques de la semana crecen desde la
  izquierda escalonados (35 ms) solo al entrar, no al cambiar de semana o filtro (como en la maqueta).
- Regla técnica: las entradas usan `animation-fill-mode: backwards` (o keyframes sin `to`) para no dejar un
  `transform` puesto, que rompería los menús `position: fixed` de dentro.

## 2026-12-13 — Animaciones de las propuestas en Contabilidad, Ajustes y ficha de cliente

Gabriel permite desde hoy las animaciones y pidió recuperar las de las propuestas elegidas, que se dejaron fuera al
implementar los rediseños. Copiadas de los artefactos (Contabilidad p9, Ajustes p9, ficha de cliente p8) con sus
mismas duraciones y curvas (160/320/600 ms, `cubic-bezier(.2,.7,.2,1)` y muelle `cubic-bezier(.34,1.4,.64,1)`).
Keyframes y clases `anim-*` en `src/styles/animaciones-contabilidad-ajustes-clientes.css`, importado desde cada
componente (no en `globals.css` ni en `tailwind.config.js`). Con «reducir movimiento» del sistema se quitan todas.

- Contabilidad: la pestaña activa sube con rebote (`anim-pestana`); el contenido entra subiendo 8 px al cambiar de
  pestaña y al abrir una liquidación en Comisiones (`anim-panel`); las barras de la cascada de Resultado crecen una
  tras otra (70 ms de desfase; los gastos bajan desde arriba); en la mesa de conciliación, al pulsar «Conciliar»
  el movimiento y su documento se juntan 40 px hacia el centro y se desvanecen (si falla, vuelven). Las cabeceras
  de la propuesta 9 no tienen animación propia: entran con el panel.
- Ajustes: el punto de estado de las conexiones que funcionan late (2,4 s); el gasto de IA cuenta de 0 a la cifra
  en 600 ms y su barra se rellena; las tarjetas del Centro de control aparecen subiendo; la sección entra
  deslizándose al cambiar (se reinicia la clase, sin remontar formularios); el ajuste resaltado hace un pequeño
  zoom; los datos de un bloque de empresa suben al pasar a edición y la pastilla «Guardado» aparece; las tarjetas
  de plantilla se levantan 2 px al pasar el ratón.
- Ficha de cliente: al cambiar de obra el contenido sale 14 px a la derecha y vuelve (200 ms + 320 ms); los botones
  de obra cambian de color con transición y las tarjetas de documento se levantan 1 px.

Sin cambios de lógica, cálculos ni datos: la conciliación se lanza en el mismo momento que antes.

## 2026-12-13 — App móvil `/rapido` rediseñada con la propuesta 8 «Una mano»

Gabriel eligió la propuesta 8 del artefacto «CRM · Móvil · 8 propuestas» y pidió en esa ronda **buscar clientes con
todo lo que tienen dentro** y un **creador de presupuestos** pensado para el móvil.

- **Estructura**: todo en la mitad de abajo. El contenido se apila desde abajo (`Pila`) y una barra flotante
  (`BarraFlotante` en `rapido/ui.tsx`) cambia de sección Hoy · Clientes · Crear, también deslizando sobre ella; a
  los lados, «Atrás» y el menú «Todo» (o «Siguiente» en el creador). Estado en la URL: `?sec=`, `?cliente=` (con
  historial, el «atrás» del móvil cierra la ficha) y `?accion=` de siempre (`km|visitas|legal|ticket|fotos`, los
  accesos directos del manifest abren su hoja). `RapidoPage.tsx` es solo el armazón y la vista Hoy.
- **Acciones rápidas de siempre** (kilometraje, ticket, fotos de obra, visitas pendientes, datos legales): las
  mismas secciones, movidas tal cual a `rapido/secciones.tsx` y abiertas en una hoja inferior (`HojaInferior`).
  «Ir al CRM completo» y quitar la huella están en el menú «Todo». La cola sin conexión (`AvisoCola`) sigue arriba.
- **Hoy**: visitas de hoy (desliza → llama, ← abre WhatsApp; tocar abre la ficha del cliente) y los botones de
  las acciones. **Clientes**: lista con el pendiente de cobro de cada uno y el buscador abajo (nombre sin acentos,
  calle o teléfono tecleado con o sin prefijo, `filtrarClientes`). **Ficha**: páginas laterales Resumen, Visitas,
  Presupuestos, Facturas (con sus pagos), Notas y Fotos, más Llamar, WhatsApp, Mapa y Presupuesto. Solo lectura.
- **Mismas consultas que la ficha de escritorio**: las queries de la ficha se sacaron de
  `ClienteDetalleContenido.tsx` a `clientes/useDatosCliente.ts` (mismas queryKey y select), que usan las dos
  fichas; `consultaFacturasConTelefono` la comparten la ficha y el pendiente de la lista.
- **Creador** (`rapido/CrearPresupuestoMovil.tsx`, lógica pura en `rapido/presupuestoMovil.ts` con tests): cliente
  → partidas (catálogo `lineas_catalogo` del idioma del documento o partida libre; desliza ← quita, → duplica;
  tocar edita en hoja con referencia, designación, tipo de servicio, unidad, cantidad y precio) → revisar. España
  siempre IVA 21 %; Francia TVA 10/20. El borrador se guarda en el móvil hasta terminarlo.
- **Alta del presupuesto**: el alta que hacía `PresupuestoForm.tsx` en línea (número de la serie, nota en la visita,
  eventos, `vincularSolicitudPorContacto`) pasó a `finanzas/presupuestos/crearPresupuesto.ts`
  (`insertarPresupuestoNuevo`) y la usan el formulario y el móvil. El móvil (`enviarPresupuesto` en `envios.ts`)
  añade la versión V1, una entrada `origen` «Creado desde el móvil» en `presupuesto_registro`, los datos bancarios
  de la entidad, la traducción interna si es de Francia y el pipeline. Queda en **Borrador**, validez emisión + 15
  días, formato rápido, **sin enlace de Documenso y sin enviar nada al cliente**.
- **Sin conexión**: el presupuesto entra en la cola (`EnvioPresupuesto` en `colaOffline.ts`) con su id fijado al
  crearlo, y se envía con la misma `enviarPresupuesto`; un reintento ve que ya existe y no duplica. El número se
  asigna al enviarse.
- **Animaciones** (clases `rp-*` en `globals.css`, apagadas con `prefers-reduced-motion`): hoja que sube con muelle,
  filas y partidas que vuelven con muelle al soltarlas, indicador de la barra que se desliza, entrada escalonada.
- **Sin probar en un móvil real** (verificado lint, tipos, tests y build); sin migraciones.

## 2026-12-14 — revisar-gmail: «Gmail desconectado» era el límite de cuota de Google
Desde el 13/12 la campana y `alerta-diaria` avisaban de «Gmail desconectado», pero el token estaba bien: Google
devolvía 403 `rateLimitExceeded` (6 000 unidades por minuto y usuario) porque una pasada completa hacía demasiadas
consultas en menos de un minuto. `gmailFetch` lleva ahora la cuenta de unidades del último minuto (límite propio
5 500) y reintenta si Google corta. Como Supabase para la función a los ~150 s, cada paso que se queda sin tiempo
(`SinTiempo`) se deja para la siguiente pasada y no se anota como error. Comprobado en vivo: pasada completa en ~97 s.

## 2026-12-14 — solicitud-web: idioma real del cliente (Studio en alemán y ruso)

ordonezstudio.com tiene páginas en fr, de y ru y su formulario envía `idioma` con el lang de la página. `solicitudes.idioma` sigue siendo es/fr (el CRM solo trabaja en esos dos), pero si el cliente escribe desde una página en alemán, ruso o euskera se añade al comentario «Idioma del cliente: … (contestar en ese idioma)» y el aviso interno muestra ese idioma.

## 2026-12-14 — Fiscalidad con el diseño «Base» (8 pestañas, CA3 en 3 pasos, claro/oscuro)

Gabriel eligió el diseño «Base» (variante 1 del mockup del 14/12). `/fiscalidad/:tab` tiene ahora 8 pestañas con
píldoras: Inicio, TVA, Resultado e IS, Sueldo y URSSAF, Apartar, Renta del hogar, Calendario y Documentos. Cada una:
KPIs → gráfico con pregunta, cifra grande y «qué hacer» → la herramienta de siempre.

- **Datos**: `useResumenFiscal` junta libro (706, clase 6 sin 641/645/646/695, 455, 512, 4191), `gerant_config`,
  `fiscal_config`, la CA3 del asistente y el calendario. El sueldo del año = 641 registrado + sueldo mensual
  (compartido entre pestañas) × meses pendientes, desde `remuneracion_desde` (sep. 2026). URSSAF con `calcularTNS`
  sobre el neto del año. Lo que no está en el CRM (taxe foncière, luz, internet, m², sueldo de la pareja, ventas
  previstas, beneficio 2027) son campos marcados «ejemplo», guardados en `localStorage` (`fiscalidad-estado-v1`).
- **Nada se pierde**: IS, inmovilizado, cierre y liasse viven en Resultado e IS (`?ver=`); cotisations, salario
  vs dividendos y simulador en Sueldo y URSSAF; la declaración de renta en Renta; el calendario y el registro de
  décisions en sus pestañas; el dashboard anterior (sin «Qué necesitas hoy», borrado) bajo «Más detalle» en Inicio;
  alertas en Inicio. Rutas antiguas → nuevas con `Navigate` (dashboard→inicio, is→resultado,
  inmovilizado/cierre/liasse→resultado?ver=…, cotisations/salario/simulador→sueldo?ver=…); la campana, el Sidebar,
  el Topbar, `DashboardContablePage` y `TabDocumentos` apuntan ya a las nuevas. `/contabilidad/asistente-iva` →
  `/fiscalidad/tva`.
- **CA3 en 3 pasos** (Revisar · Declarar · Pagar y cerrar). El cálculo se sacó tal cual de `AsistenteIvaPage` a
  `contabilidad/calculoCa3.ts` (`calcularCa3`, `filasCa3`) y las consultas a `useCa3Mes`; el test con los datos de
  noviembre 2026 (fixture anonimizado) fija las cifras: A1 22 557, A3 216, B2 6 647, 08 7 638/1 528,
  9B 21 782/2 178, 16 3 706, 17 1 329, 20 3 637, 23 3 637, 28 = 32 = 69 €, idénticas antes y después. Cada casilla
  con «Copiar», desplegable con los documentos (enlace a factura o gasto: `GastosPage` abre el gasto con
  `state.verGastoId`) y «Copiar todo». Marcar declarada hace lo mismo que antes (declaraciones_iva + bloqueo +
  liquidación opcional) y se puede registrar el pago 44551 → 512 (`lineasPagoTva`, nunca como gasto).
- **Una sola fecha límite de la CA3**: `fechaLimiteCa3` (día `tva_deadline_dia` de fiscal_config, 21) en el
  calendario, el asistente y las cabeceras; el asistente usaba el día 19.
- **Pago de la TVA de octubre como gasto** (gasto 6351 «impot octobre», 380 €, 02/12/2026): se detecta
  (`pagosTvaRegistradosComoGasto`), no cuenta en el resultado de las cabeceras y `AvisoPagoTvaComoGasto` ofrece
  corregirlo con confirmación: liquidación de octubre si falta, contraasientos del gasto, soltar el banco, quitar
  el gasto (el justificante se queda en Storage) y el pago como operación diversa 44551 → 512. **No se ha
  ejecutado**: lo pulsa Gabriel.
- **Claro/oscuro solo en Fiscalidad**: botón sol/luna; clases `.fisc-claro`/`.fisc-oscuro` en el contenedor que
  redefinen los tokens de color (no toca el modo del resto del CRM); recuerda la elección en `fiscalidad-tema` y la
  primera vez sigue `prefers-color-scheme`. Animaciones `fisc-*` apagadas con `prefers-reduced-motion`.
- Sin migraciones. Verificado con test, lint, tsc y build, y en navegador con datos reales sembrados en una vista
  previa local sin sesión (no hay contraseña en local); falta probarlo con sesión.

## 2026-12-15 — País de la obra y cuenta bancaria de los presupuestos

- **Caso**: P-2026-0115 (Rouquette, obra en Guéthary, Francia, en francés) salió con la cuenta personal española
  de Ricardo (Abanca …2845). Causa: P-0113/0114/0115 se crearon el 21/11 por SQL en menos de un minuto y el alta
  copió los datos bancarios de un presupuesto de España; nada lo comprobaba (el formulario sí vacía la cuenta al
  cambiar de país desde el 17/09). La clienta ya pagó; P-0115 se deja como está.
- **Regla**: el país del presupuesto es el de la **dirección de la obra** (visita / `cliente_dir`), no el idioma
  ni el teléfono: un español que vive en Francia lleva presupuesto de Francia en español y no es irregular.
- **`src/lib/coherenciaPais.ts`** (con test): `paisDeIban`, `paisDeDireccion` (país/provincia, CP 64/40 FR y
  20/31/48 ES, municipios de la zona), `entidadConCuenta` (la cuenta guardada solo vale si es del país del
  presupuesto; si no, la de la entidad) y `verificarCoherenciaPais` (obra en otro país, visita en otro país,
  cuenta del otro país, documento en francés con entidad española). Lo usan `generarPdfPresupuesto` (PDF,
  email, Documenso, WhatsApp), `PresupuestoPreview`, `PresupuestoForm` (sustituye la cuenta del otro país) y la
  ficha `DocumentoDetalleInline` (aviso arriba y confirmación antes de «Preparar email» y «Obtener enlace de
  firma» si hay un error).
- **Base de datos** (migración `20261215185315_presupuestos_coherencia_pais`): `pais_de_iban`,
  `pais_de_direccion`, trigger de protección `presupuestos_banco_segun_pais` (vacía `banco_*` si el IBAN es del
  otro país, también en altas por SQL) y vista `presupuestos_incoherencias` (presupuestos vivos no rechazados).
  Espejo de la lógica TS: si cambias una, cambia la otra. Al aplicarla solo salió P-0115.
- **Agentes**: `creador-presupuestos` deja `banco_*` en NULL y consulta la vista tras insertar;
  `envio-presupuestos` la consulta antes de redactar y avisa primero.
- Ficha de presupuesto (2026-12-16, petición de Gabriel): «Relaciones» y «Traducción (uso interno)», y el aviso de avenant, pasan a la columna izquierda, encima del registro, en vez de quedar debajo del documento. En las facturas «Relaciones» sigue a la derecha (`seccionRelaciones()` en `DocumentoDetalleInline.tsx`).
- Recordatorio mensual de gastos a Santiago (2026-12-18, petición de Gabriel): Edge Function `recordatorio-gastos-mes` (pública, `--no-verify-jwt`; el POST exige `esLlamadaAutorizada`, el GET es el botón «Ya lo he registrado» con token por mes). Avisa a santioe188@gmail.com el último día del mes y los días 3, 6, 7 y 8 del siguiente, cada vez más urgente (`_shared/recordatorioGastos.ts`, con test); deja de insistir ese mes al pulsar el botón (`recordatorio_gastos_mes.registrado_en`). Solo a Santiago. Lo lanza el VPS a las 09:00 de París (`tarea-crm-recordatorio-gastos-mes.timer`, latido en Uptime Kuma); el job de pg_cron está en pausa. El GET responde en texto plano porque Supabase no sirve HTML desde su dominio. Para probar: POST con `{fecha, destinatario: 'reformasordonezeus@gmail.com'}` (no cuenta como aviso).
- Idioma de una factura emitida (2026-12-21, petición de Gabriel; caso AC-2026-0023 de Jon Fernández, obra en Hendaya emitida en español, el banco la pide en francés): migración `20261221131454_factura_emitida_permitir_cambio_idioma` — `proteger_factura_emitida` ya deja cambiar en una factura numerada el texto de las líneas (`designacion`, `descripcion`, `tipo_servicio`), además de `idioma` y `titulo`, que ya se podían. Sigue bloqueando número de líneas, cantidades, precios, totales, referencia, unidad y todo lo demás que protegía. No es una traducción interna (sin franja): es la misma factura, mismo número, fecha e importes, en otro idioma. Se hace por SQL (sin pantalla). Ojo: si la factura tiene `pdf_congelado_path`, ese PDF no se puede sustituir y seguiría en el idioma anterior. Textos para un acompte en francés: los de `construirLineaAcompte` (`_shared/acompteAutomatico.ts`), con el concepto de `presupuestos.traduccion.plan_pago`. De paso: el PDF de factura escribía `metodo_pago` sin traducir («Transferencia» en facturas en francés); ahora pasa por `textoMetodoPago()` (`facturas/types.ts`, con test).
- PDF congelado y cambio de idioma (2026-12-21, aprobado por Gabriel): migración `20261221133553_factura_cambio_idioma_regenera_pdf` — `pdf_congelado_path` de una factura emitida solo puede volver a NULL en el mismo UPDATE que cambia `idioma`; la próxima apertura la congela otra vez en el idioma nuevo. Las rutas nuevas son `<id>-es.pdf` / `<id>-fr.pdf` (`pdfFacturaCongelado.ts`; las antiguas `<id>.pdf` se respetan) para no chocar con el fichero anterior, que se queda en el bucket. Para cambiar el idioma de una factura emitida: `update facturas set idioma=…, titulo=…, lineas=<mismo jsonb con textos traducidos>, pdf_congelado_path=null, pdf_congelado_en=null where numero=…`. AC-2026-0023 se había congelado a las 14:16 con «Transferencia» (antes del arreglo de `textoMetodoPago`); se soltó con dos updates en una transacción (idioma Español → Français) y se recongeló como `…-fr.pdf` con «Virement».
- App móvil: presupuestos, fichas y visitas (2026-12-22, petición de Gabriel; diseño en `docs/superpowers/specs/2026-12-22-app-movil-presupuestos-clientes-visitas-design.md`): la barra de `/rapido` pasa a Hoy · Clientes · Presupuestos + botón «+» (nueva visita o presupuesto; «Todo» sigue en «Más» de Hoy). Presupuestos: lista con buscador y filtro (`PresupuestosMovil`, también los que no tienen cliente) y detalle de solo lectura (`PresupuestoMovilDetalle`, `?presupuesto=<id>`) con PDF, compartir (avisa si está en Borrador o en `presupuestos_incoherencias`) y bloque «Solo interno», que nunca se comparte. La ficha de cliente lleva pestañas con nombre y abre presupuestos, facturas y visitas. Visita nueva en tres pasos (`CrearVisitaMovil`), con borrador en `localStorage` (`rapido_borrador_visita`); exige cobertura y lleva el id puesto desde el móvil para que un reintento tras un corte no la duplique. Presupuesto a cliente nuevo desde el móvil (`ClienteNuevoMovil`). El alta de visitas y clientes es la misma en móvil y ordenador: `visitas/datosVisita.ts` (validación, con test), `visitas/registrarVisita.ts` y `clientes/registrarCliente.ts`; si cambia el alta, se cambia ahí. Editar presupuestos, cambiar su estado o sacar la firma sigue siendo del CRM completo.
- Comisiones con porcentaje editable (2026-12-28, petición de Gabriel): en «Próxima liquidación» se cambia el % de Gabriel y el de Santiago, se recalculan importes y tabla, y «Confirmar liquidación» (también para «Liquidar solo estos») enseña el resumen antes de guardar. Cada cobro liquidado guarda los suyos (`comisiones_cobros.pct_gabriel` / `pct_santiago`, migración `20261228164352_comisiones_porcentaje_por_persona`); lo anterior queda en 5 + 5. Sin tabla de ajustes: la siguiente liquidación propone los de la última confirmada (`ultimosPorcentajes`, por `created_at`), así que deshacerla vuelve a los de la anterior. Un porcentaje cambiado y no confirmado no se guarda. Cálculo en `contabilidad/comisiones.ts`, con test. Sin efecto contable.
- Comisiones con total fijo (2026-12-29, petición de Gabriel): se elige la «Comisión total, %» (10 % de partida) y, al cambiar el % de Gabriel o el de Santiago, el otro se queda con el resto sin mover el total (`cambiarPersona`); al cambiar el total se mantiene la proporción (`cambiarTotal`). Ninguno puede pasar del total (`max` en `ImporteInput`). El total no se guarda aparte: es la suma de los dos porcentajes de cada cobro.
- Kilometraje de visitas sin coordenadas (2026-12-29; casos Durandeau y Estala, a 0 € y pidiendo justificante): las visitas creadas fuera del formulario no llevan `lat`/`lng` y el gasto nacía sin km. `destinoDeVisita` (`baremoKilometrico.ts`, copia en `_shared/`) usa entonces la dirección escrita, solo si lleva código postal, y `kmHastaDireccion` comprueba que Google devuelve ese mismo código postal (la calle de Estala en Lasarte-Oria la llevaba a Zumarraga, 150 km en vez de 62; si no coincide mide hasta el municipio y, si tampoco, deja «Faltan los km»); aplica en el navegador y en `automatizaciones-crm`. Un gasto es de kilometraje si tiene `km` o `vehiculo_cv` (`esKilometrico`, `validarGasto.ts`): sin km sale «Faltan los km», se abre como kilometraje y nunca pide justificante, y la conciliación bancaria no lo propone.
- Rechazar un gasto pendiente pide confirmación (2026-12-29, aprobado por Gabriel): borraba la fila al primer clic, junto al botón de confirmar (`rechazarPendiente`, `GastosPage.tsx`).
- **Datos oficiales de la URSSAF (2026-12-29)**, leídos en la cuenta de Ricardo (travailleur indépendant, artisan): provisionales 2026 = 1 238 € (4.º trimestre, vencía el 05/11/2026; + 61 € de recargo) y 2027 = 1 319 €, las dos calculadas como mínimo con ingresos 0. Prélèvement mensual el día 20 desde enero de 2027. No era una base forfaitaire de 3.000-3.500 €, como decía `TabCotisations`. Claves nuevas en `fiscal_config` con `anio` null: `tns_provisional_anual_<año>` (total oficial, manda sobre la estimación en `generarEcheances`) y `tns_provisional_dia` = 20. La régularisation se hace sobre la rémunération real, así que «Apartar» y el IS siguen con `calcularTNS`.
