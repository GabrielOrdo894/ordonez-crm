# CLAUDE.md — Reformas Ordoñez · CRM interno

> **IDIOMA OBLIGATORIO: responde SIEMPRE en español a Gabriel** — todo el texto visible para él, sin excepciones,
> aunque el contexto o las herramientas estén en inglés. Revisa el idioma antes de enviar cada respuesta.

## 1. Comportamiento

**Razona antes de codificar.**
- Expón suposiciones explícitamente. Si hay ambigüedad, pregunta antes de implementar.
- Para tareas de múltiples pasos, escribe un plan breve con criterios de verificación:
  ```
  1. [Paso] → verificar: [cómo saber que está bien]
  2. [Paso] → verificar: [cómo saber que está bien]
  ```
- Si un enfoque más simple resuelve el problema, dilo. Haz pushback cuando tenga sentido.

**Código mínimo que resuelve el problema.**
- Sin features no pedidas. Sin abstracciones especulativas.
- Si escribes 200 líneas y podrían ser 50, reescríbelo.
- Cada línea modificada debe trazarse directamente a lo que se pidió.

**Cambios quirúrgicos.**
- Toca solo lo que debes. No mejores código adyacente que no está roto.
- Mantén el estilo existente. Si ves código muerto no relacionado, menciónalo — no lo borres.

**Manejo de errores Supabase — obligatorio en cada llamada.**
```typescript
const { data, error } = await supabase.from('visitas').select('*');
if (error) { toast.error(error.message); return; }
```
Nunca silenciar errores. Siempre mostrar feedback al usuario.

---

## 2. El proyecto

CRM interno para **Reformas Ordoñez** (empresa de reformas, frontera franco-española).
Para datos de empresa, usuarios, zonas y T&C → leer `docs/negocio/empresa.md`.

**Stack:**
- React 18 + Vite — sin Next.js, sin SSR
- TypeScript — tipado estricto desde el inicio
- Supabase — base de datos PostgreSQL + Auth + Storage
- React Router v7 — navegación entre secciones
- Tanstack Query — fetching y caché de datos del servidor
- Tailwind CSS — estilos utilitarios, sin CSS-in-JS
- Lucide React — iconos (únicos iconos permitidos)

**Lo que no se usa:** Redux, MobX, Zustand, Axios, moment.js, jQuery,
styled-components, Sass, Bootstrap, Material UI, Ant Design, ni ningún
component library externo salvo las indicadas arriba.

---

## 3. Credenciales — rellenar antes del Bloque 1

En el fichero `.env` (nunca subir a Git — ni siquiera aquí, ver nota de más abajo):
```
VITE_SUPABASE_URL=       # supabase.com → proyecto → Settings → API (URL base, sin /rest/v1/)
VITE_SUPABASE_ANON_KEY=  # supabase.com → proyecto → Settings → API
VITE_GCAL_CLIENT_ID=     # console.cloud.google.com → proyecto "ordonez-crm"
VITE_GMAPS_API_KEY=      # console.cloud.google.com → proyecto "ordonez-crm"
```

> Este documento vive en git. No pegar aquí valores reales de `.env`, ni siquiera el anon key
> (es público de por sí, pero mezclar plantilla y credencial real en un fichero versionado
> invita a que algún día se pegue ahí algo que sí importa). El `.env` real del proyecto ya
> tiene los cuatro valores correctos.

---

## 4. Diseño — reglas no negociables

Estética **corporativa pero cercana**, inspirada en el diseño de referencia de la Home
(`negocio/guias/inspiracion de pantalla de home...png`). Tarjetas más redondeadas y tipografía
más suave que la versión inicial — ya no "minimalista seca".

```
Fuente:    'Poppins' (Google Fonts, pesos 400/500/600/700) — ver docs/tecnico/diseno.md
Base:      text-sm (13px) · labels: text-xs uppercase tracking-wide
Fondo:     bg-[#f4f4f2] página · bg-white cards
Bordes:    border border-gray-200
Verde:     #1a5c38 primario · #0f3d24 sidebar · #eaf2ed fondos suaves
Textos:    text-gray-900 · text-gray-600 · text-gray-400
Radius:    rounded-sm (10px) cards, inputs y botones · rounded (14px) modales · rounded-full pills/avatares
Sombras:   shadow-sm solo funcional — sin sombras decorativas
```

**Tailwind custom en `tailwind.config.js`:**
```js
colors: {
  brand: {
    DEFAULT: '#1a5c38',
    dark:    '#0f3d24',
    light:   '#eaf2ed',
    hover:   '#cdddd5',
  }
},
borderRadius: {
  sm: '0.625rem',      // 10px — antes 2px
  DEFAULT: '0.875rem', // 14px — antes 4px
}
```

**Prohibido siempre:** gradientes · emojis en botones · colores vivos saturados · negro puro.

Animaciones: permitidas desde 2026-12-13 (decisión de Gabriel) — las de las propuestas de diseño elegidas
(entradas, transiciones entre pestañas, barras que crecen, etc.), suaves y respetando `prefers-reduced-motion`.

Ya no está prohibido usar Google Fonts (Poppins) ni radios grandes — eso pasó a ser
el estándar del CRM tras esta actualización de diseño.

```
Botón primario:    bg-brand text-white px-3 py-1.5 rounded-sm text-sm
Botón secundario:  bg-white border border-gray-200 text-gray-700 px-3 py-1.5 rounded-sm text-sm
Input:             border border-gray-200 rounded-sm focus:border-brand focus:outline-none text-sm
Tabla header:      bg-brand text-white text-xs uppercase tracking-wide
Tabla filas:       odd:bg-gray-50 hover:bg-brand-light
Sidebar:           bg-brand-dark · items text-white/65 · activo: text-white border-l-2 border-green-400
```

Para tokens completos y estados visuales → leer `docs/tecnico/diseno.md`.

---

## 5. Arquitectura

### Supabase client
```typescript
// src/lib/supabase.ts
import { createClient } from '@supabase/supabase-js';
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);
```

### Patrón de fetching con Tanstack Query
```typescript
// Leer
const { data: visitas, isLoading } = useQuery({
  queryKey: ['visitas'],
  queryFn: async () => {
    const { data, error } = await supabase.from('visitas').select('*').order('fecha_visita');
    if (error) throw error;
    return data;
  }
});

// Mutar
const mutation = useMutation({
  mutationFn: async (nueva: NuevaVisita) => {
    const { data, error } = await supabase.from('visitas').insert(nueva).select().single();
    if (error) throw error;
    return data;
  },
  onSuccess: () => {
    queryClient.invalidateQueries({ queryKey: ['visitas'] });
    toast.success('Visita registrada');
  },
  onError: (error) => toast.error(error.message)
});
```

### Auth
```typescript
// Login
const { error } = await supabase.auth.signInWithPassword({ email, password });

// Sesión activa
const { data: { session } } = await supabase.auth.getSession();

// Escuchar cambios
supabase.auth.onAuthStateChange((event, session) => { ... });
```

Para esquema completo de tablas y SQL → leer `docs/tecnico/supabase-schema.md`.

### Storage (adjuntos de gastos)
```typescript
const { data, error } = await supabase.storage
  .from('justificantes')
  .upload(`gastos/${id}_${Date.now()}.jpg`, file, { contentType: file.type });

const { data: { publicUrl } } = supabase.storage
  .from('justificantes').getPublicUrl(path);
```

---

## 6. Estructura del proyecto

```
ordonez-crm/
├── CLAUDE.md
├── .env                          ← credenciales (no subir a Git)
├── .env.example                  ← plantilla sin valores reales
├── .gitignore
├── index.html
├── package.json
├── vite.config.ts
├── tailwind.config.js
├── tsconfig.json
│
├── public/
│   └── favicon.ico
│
├── src/
│   ├── main.tsx                  ← punto de entrada
│   ├── App.tsx                   ← router principal + auth guard
│   │
│   ├── lib/
│   │   ├── supabase.ts           ← cliente Supabase
│   │   └── queryClient.ts        ← instancia de Tanstack Query
│   │
│   ├── hooks/
│   │   ├── useAuth.ts            ← sesión, rol, logout
│   │   └── useToast.ts           ← notificaciones
│   │
│   ├── components/
│   │   ├── layout/
│   │   │   ├── Sidebar.tsx       ← navegación lateral
│   │   │   ├── Topbar.tsx        ← cabecera con botones de acción
│   │   │   └── AppLayout.tsx     ← wrapper sidebar + contenido
│   │   └── ui/
│   │       ├── Button.tsx
│   │       ├── Input.tsx
│   │       ├── Modal.tsx
│   │       ├── Table.tsx
│   │       ├── Badge.tsx
│   │       └── Toast.tsx
│   │
│   ├── styles/
│   │   └── globals.css
│   │
│   └── modules/
│       ├── auth/
│       │   └── LoginPage.tsx
│       │
│       ├── visitas/              ← Bloque 1
│       │   ├── VisitasPage.tsx
│       │   ├── VisitaForm.tsx
│       │   ├── VisitaTable.tsx
│       │   └── CalendarioPage.tsx
│       │
│       ├── clientes/             ← Bloque 3
│       │   ├── ClientesPage.tsx
│       │   ├── ClienteTable.tsx
│       │   └── ClienteFicha.tsx  ← modal con 5 pestañas
│       │
│       ├── pipeline/             ← Bloque 3
│       │   └── PipelinePage.tsx
│       │
│       ├── google/               ← Bloque 2
│       │   ├── MapsAutocomplete.tsx
│       │   └── CalendarPicker.tsx
│       │
│       ├── finanzas/
│       │   ├── presupuestos/     ← Bloque 4
│       │   ├── facturas/         ← Bloque 4
│       │   ├── gastos/           ← Bloque 4
│       │   ├── proveedores/      ← Bloque 4
│       │   └── iva.ts            ← lógica de IVA (el asistente vive en contabilidad/)
│       │
│       ├── contabilidad/         ← AsistenteIvaPage, BancoPage, DashboardContablePage, LibroIngresosPage, ResultadoPage,
│       │                           LibroDiarioPage, LibroMayorPage (libro diario/mayor PCG, solo Francia)
│       ├── fiscalidad/           ← Bloque 5 — IS, TNS, calendario fiscal, TabInmovilizado, TabLiasseFiscale
│       ├── solicitudes/          ← Bloque 6 — solicitudes web + seguimiento asistido por IA
│       ├── mensajeria/           ← mensajería interna entre los usuarios del CRM (mensajes_equipo), no con clientes
│       ├── notificaciones/       ← campana de notificaciones
│       ├── planning/             ← plan de obra / cronograma imprimible
│       ├── configuracion/        ← plantillas, portada, directrices, catálogo de líneas
│       ├── papelera/             ← restaurar/purgar visitas, presupuestos, facturas
│       ├── perfil/               ← datos y avatar del usuario
│       │
│       └── dashboard/            ← Solo admin — DashboardHubPage, DashboardGeneralPage, RentabilidadPage
│
├── docs/                          ← reorganizado en subcarpetas temáticas 2026-08-18
│   ├── tecnico/                   ← diseno.md, documenso.md, esquema-presupuestos.md, google-apis.md, supabase-schema.md
│   ├── negocio/                   ← directrices-respuesta-clientes.md, empresa.md, finanzas.md, precios-mercado.md, tarifas-referencia.md, terminos-condiciones-plantilla.md, tc-plantillas/
│   ├── fiscal/                    ← remuneracion-gerant-contexto.md
│   └── producto/                  ← bloque6-solicitudes-seguimiento.md
│
├── negocio/                       ← datos de negocio, fuera de git (avatares, catalogo, equipo-marketing,
│                                     equipo-presupuestos, guias, modificaciones, plantillas..., solicitudes-presupuesto)
│
└── data/
    └── seed.sql
```

---

## 7. Bloques de desarrollo

| # | Bloque                       | Estado      | Sem   | Doc de referencia     |
|---|------------------------------|-------------|-------|-----------------------|
| 1 | Base: auth + visitas + inicio | ✅ Hecho    | 1–2   | empresa.md, diseno.md |
| 2 | Google Maps + Calendar        | ✅ Hecho    | 2–4   | google-apis.md        |
| 3 | Clientes + Pipeline + Seguimiento (sin PDF, ver §9) | ✅ Hecho — Clientes y Pipeline; el "Plan de seguimiento de obra" (`seguimiento/SeguimientoPage.tsx`, `PlanForm.tsx`) descrito en la estructura de carpetas (§6) nunca se implementó, auditoría 2026-08-05 | 4–6   | supabase-schema.md    |
| 4 | Finanzas + IVA + Firma        | ✅ Hecho    | 6–12  | finanzas.md           |
| 5 | Fiscalidad & État (IS, TNS, calendario fiscal) | ✅ Hecho    | —     | negocio/guias/Bloque5_Fiscalidad_CRM_Reformas_Ordonez.html |
| 6 | Solicitudes & Seguimiento: bandeja + generación de mensajes con IA + tracking del embudo solicitud→firma para el dashboard de Marketing | ✅ Hecho — rediseñado 2026-08-11, verificado por Gabriel 2026-08-14 | —     | docs/producto/bloque6-solicitudes-seguimiento.md |

Actualizar: ⬜ Pendiente → 🟡 En curso → ✅ Hecho

**Nunca empezar un bloque sin el anterior funcionando y verificado.**

---

## 8. Convenciones de código

**Ficheros:** un componente por fichero. Nombre en PascalCase para componentes,
camelCase para hooks y utilidades. Extensión `.tsx` para componentes, `.ts` para el resto.

**Tipos:** definir tipos en el mismo fichero si son locales. Si se reutilizan
entre módulos, crear `types.ts` dentro del módulo correspondiente.

**Fechas:** guardar en BD como `YYYY-MM-DD`. Mostrar con:
```typescript
new Date(fecha).toLocaleDateString('es', { day: '2-digit', month: 'short', year: '2-digit' })
```

**Nota automática del sistema** (llamar tras acciones importantes):
```typescript
async function notaSistema(visitaId: string, texto: string) {
  await supabase.from('notas_cliente').insert({
    visita_id: visitaId, tipo: 'sistema', texto, autor: 'Sistema'
  });
}
// Usar en: guardar visita · cambiar estado · mover pipeline · firmar · crear evento Google Cal
```

**Variables de entorno:** acceder siempre como `import.meta.env.VITE_*`.
Nunca hardcodear credenciales en el código.

---

## 9. Dependencias — package.json base

```json
{
  "dependencies": {
    "@supabase/supabase-js": "^2",
    "@tanstack/react-query": "^5",
    "lucide-react": "^0.383.0",
    "react": "^18",
    "react-dom": "^18",
    "react-router-dom": "^7"
  },
  "devDependencies": {
    "@types/react": "^18",
    "@types/react-dom": "^18",
    "@vitejs/plugin-react": "^6",
    "autoprefixer": "^10",
    "postcss": "^8",
    "tailwindcss": "^3",
    "typescript": "^5",
    "vite": "^8"
  }
}
```

Para PDFs → `jspdf` + `jspdf-autotable` (añadir en Bloque 4).
Para gráficos → `recharts` (añadir en Bloque 4, solo Dashboard admin).

---


## 10. Reglas vigentes

Esta sección recoge solo **las reglas que condicionan cómo se trabaja hoy**. El detalle, los motivos, las fechas y
los casos reales de cada una están en `docs/historial-decisiones.md` (1.000+ líneas, no se carga solo).

- **Antes de tocar un módulo**, busca en `docs/historial-decisiones.md` su nombre (fichero, tabla, función o
  pantalla) y lee esa nota entera.
- **Al cerrar un cambio relevante**, añade la nota con fecha al final de `docs/historial-decisiones.md`. Aquí solo
  se añade o se cambia una línea si cambia una regla de trabajo.

### General

- `.env` nunca va a Git. Repo privado en GitHub con CI (build + test + lint en cada push a `main`). Las carpetas de
  `negocio/` son datos de clientes y están fuera del repo a propósito.
- Despliegue: Hostinger, en `ordonezrenov.com/crm/` (nunca `hosting_deploy`: pisaría la web estática de la raíz y sus artículos programados).
- La interfaz es siempre en español; los documentos financieros y planes de obra van en el idioma del documento.
  PDFs: A4, márgenes 15 mm, Helvetica, portada → contenido → T&C.
- Sin control de acceso por rol: cualquier miembro del equipo tiene acceso completo.
- Google APIs opcionales: sin Maps → input de texto; sin Calendar → `<input type="date">`.
- Tests (Vitest, `npm run test`) cubren la lógica financiera, fiscal y de negocio crítica. Al tocar cálculos de
  totales, IVA, acomptes, asientos, plan de pago, conciliación o funciones puras con tests, añade o ajusta el test.
- `npm run lint` / `npm run format`. Tipado estricto también en las Edge Functions.

### Supabase y Edge Functions

- RLS activado en todas las tablas y en Storage: todas las políticas exigen `es_miembro_equipo()`. Las Edge
  Functions usan `service_role` y comprueban la autorización con `_shared/autorizacion.ts`.
- Las Edge Functions no entran en `tsc -b`: un error de tipos ahí solo lo pilla el lint o Deno. Pueden importar de
  `supabase/functions/_shared/`.
- Editar una Edge Function en local no cambia nada: hay que desplegarla
  (`npx supabase functions deploy <fn> --project-ref mhbicdrquinlwhasrvgo --use-api`; las públicas
  `documenso-webhook`, `solicitud-web`, `asistente-eventos`, `web-eventos` y `recordatorio-gastos-mes` con `--no-verify-jwt`).
- CORS de las funciones con JWT restringido a `https://ordonezrenov.com`; los webhooks públicos se quedan en `'*'`.
- Toda función que envíe por `SMTPClient` pasa `subject` y el nombre del `from` por `codificarCabeceraMime()`.
- Toda migración nueva se guarda también en `supabase/migrations/` con la versión de producción.
- Efectos de negocio con llamadas explícitas (`notaSistema`, `registrarEvento`, `registrarEventoFunnel`), no con
  triggers, salvo los triggers de protección ya existentes (numeración, libro, bloqueo, acompte automático).

### Papelera, facturas y pagos

- Soft-delete en `visitas`, `presupuestos` y `facturas`: toda lectura nueva filtra `.is('eliminado_en', null)`,
  salvo búsqueda por id conocido o actualización dirigida.
- **Las facturas nunca se borran** (numeración correlativa legal): ni en `/papelera` ni en la purga RGPD, donde se
  anonimizan. Las de Francia de la EURL tampoco van a la papelera: se anulan con factura rectificativa.
- El número de factura lo asigna la base de datos en el INSERT (series `F`/`AC`/`R` y `FE`/`ACE`/`RE`). Nunca
  generarlo en el cliente. **Una factura numerada no se edita**: importes, fecha, IVA, país y tipo solo se corrigen
  con rectificativa.
- **Pagos**: toda escritura pasa por `src/lib/pagosFactura.ts`. Un pago nunca se borra, se anula
  (`anulado_en`), y todas las lecturas filtran `.is('anulado_en', null)`. `monto_pagado` y `fecha_pago` son
  derivados. Los ingresos por período se calculan desde `pagos_factura`, no desde la fecha de la factura.
- `facturas.estructura_anterior = true`: no genera asientos y queda fuera de TVA, resultado y dashboards.
- Purga RGPD (`ClientePrivacidadTab.tsx`): no borra facturas, gastos ni justificantes (se conservan 10 años); sí
  incluye `solicitudes` y sus `funnel_eventos`, localizadas por teléfono o email normalizado.

### Contabilidad y fiscalidad (Francia, EURL; el CRM es la contabilidad oficial)

- `asientos_contables` es inalterable (sin UPDATE, DELETE ni TRUNCATE, tampoco con `service_role`). Se corrige con
  otro asiento; las rectificaciones van por saldo neto (`rectificarAsientos`, `recontabilizarFactura`).
- Agregar siempre por saldo neto (`debe − haber`), nunca sumando un solo lado.
- Criterios: acomptes → 4191; TVA sur encaissements (44574 al emitir, 44571 al cobrar); kilometraje → 455;
  amortizaciones → 28xx del activo; solo la 681 es amortización (la 686 es financiera); ventas → 706.
- Lo que no sale de factura, gasto o cobro va por Operaciones diversas (`/contabilidad/operaciones`).
- Bloqueo de periodo (`empresa_config.fecha_bloqueo_contable`): hasta esa fecha no se crea, cambia ni anula nada
  con efecto contable. Se fija al declarar una CA3 y al aprobar las cuentas.
- Bilan, liasse, IS y resultado salen del libro, no de facturas ni del registro de inmovilizado.
- CA3: TVA al cobro (rectificativas por fecha de emisión), importes en euros enteros (`euroEntero`), servicios de
  proveedores no establecidos en A3 y bienes en B2 + 17 (`esServicioSegunCuenta`).
- La «rémunération» del gérant es **neta** en todo el módulo; las cotisations TNS las paga la société aparte y se
  calculan con el baremo URSSAF (`cotisacionesSobreAssiette`).
- **Gastos**: todos van a Francia (EURL), también los de España. Se registran ya pagados; los `pendiente`
  (kilometraje, ticket de `/rapido`, pago detectado por el banco) no tienen asiento ni cuentan en ningún total
  hasta confirmarse. `validarGasto()` se aplica a todo gasto que acaba `pagado`. Justificantes en el bucket
  privado `justificantes`, nunca en base64.
- IVA de España en documentos de cliente: siempre 21 %.
- País del presupuesto = país de la dirección de la obra (no el idioma: hay españoles con obra en Francia). La
  cuenta bancaria es siempre la del país (`coherenciaPais.ts`, trigger `presupuestos_banco_segun_pais`); antes de
  enviar un presupuesto, consultar la vista `presupuestos_incoherencias` y avisar a Gabriel de lo que salga.
- Conciliación bancaria: los enlaces viven en `movimientos_banco_enlaces`; solo se concilia sola una coincidencia
  única y exacta con documentos que ya existen. La sincronización con open-banking.io está preparada, sin activar.

### Presupuestos, firma y embudo

- Validez: emisión + 15 días. Toda línea lleva referencia, designación y tipo de servicio.
- Registro del presupuesto (`presupuesto_registro`): lo interno de cada presupuesto (origen, versiones con sus
  cambios, acuerdos, pendientes, pagos, emails) va como entradas con fecha, tipo y autor; ya no en `nota_interna`.
  Al tocar un presupuesto, añade la entrada correspondiente.
- Versiones (`presupuesto_versiones`): la fila de `presupuestos` es la versión en curso; cada versión se congela
  con la RPC `congelar_version_presupuesto` (también desde Claude). Después de aceptar, un cambio de importes es
  una propuesta que no toca lo aceptado hasta `marcar_version_aceptada` (a mano o al firmarla en Documenso).
- Traducción interna ES↔FR (`traduccion`, con bloque `fuente`): solo texto libre, nunca precios ni T&C; el PDF
  traducido lleva la franja de aviso y no se envía al cliente. Se regenera al cambiar lo traducido.
- Avenants: presupuesto con `avenant_de_id`, número `<original>-A<n>`, sin acomptes ni factura propios.
- Al pasar a `Aceptado` se crea solo el acompte del primer plazo (`acompte-automatico`); nunca envía nada al
  cliente. El plan de pago admite `fecha_prevista` por plazo.
- Documenso está autoalojado en `firma.ordonezrenov.com` y sus envíos de email están desactivados: generar un
  enlace no manda nada al cliente. El enlace se genera al crear el presupuesto (no orientativo, con email).
- Embudo (`funnel_eventos`): se registra desde los mismos sitios donde cambia el estado real.
  `vincularSolicitudPorContacto()` al crear un presupuesto y `crearSolicitudParaVisita()` al crear una visita sin
  solicitud. Estados de solicitud: `Nueva` / `Enviada` / `Descartada` (más `Aceptada` en el seguimiento).
- Reseñas: una por cliente, no por factura (`claveClienteFactura`); automática a los 5 días del cobro con 24 h
  para cancelarla. Recordatorios de pago automáticos a +3, +10 y +20 días, también cancelables.

### Visitas y teléfonos

- Estado de una visita: siempre con `cambiarEstadoVisita()` (nota, Calendar y kilometraje). Mandar visitas a la
  papelera borra su evento y restaurarlas lo recrea.
- `VisitaForm`: email, tipo de reforma y empleado son obligatorios; la fecha mínima es hoy.
- Confirmación al cliente solo de 08:00 a 18:30 (hora de Francia); fuera de esa franja queda programada. El aviso
  interno al equipo sale siempre al momento, y su entrega se comprueba en Gmail.
- Teléfonos: siempre en formato internacional (`+34 659 88 47 06`, `+33 6 87 52 40 12`), con prefijo obligatorio
  (`TelefonoInput`); un número de 9 dígitos sin prefijo nunca se adivina. Para cruzar clientes se usa
  `normalizarTelefono()` (últimos 9 dígitos) o `visitas.telefono_digitos`, nunca `ilike`/`eq` sobre `telefono`.
- Calendar: recordatorios por `popup`, idioma de la visita en el título. Solo afecta a eventos nuevos.

### Frontend

- **Tanstack Query**: dos componentes con la misma `queryKey` deben pedir el mismo `select` y el mismo filtro (si
  no, usar otra clave). Una tabla cuya `queryKey` comparten otras pantallas ordena en un `useMemo`, no en el
  `queryFn`. `queryClient.ts` avisa de toda lectura fallida (`meta: { silenciosa: true }` para excluir una) y las
  mutaciones usan `networkMode: 'always'`.
- Importes: `formatearPrecio` / `formatearPrecioEntero` / `formatearMiles` («12 234,23 €»), nunca `toFixed` + «€».
- Fechas: «hoy» en hora local con `src/lib/fechas.ts` (`hoyLocalIso`, `isoLocal`…), nunca en UTC.
- Formularios: `enfocarPrimerError` al fallar la validación; `ImporteInput` para importes; `Textarea` y
  `EditorTexto` para texto largo; `LineasEditor` no deja añadir una línea con otra incompleta.
- Un detalle se abre como página completa dentro del CRM, no como modal ni pestaña del navegador. Si falta un dato
  de un potencial, popup con `useConfirmar`, no formulario.
- Sesión: `signOut({ scope: 'local' })` por defecto. El ordenador cierra sesión a medianoche; el teléfono no.
- `/rapido` vive fuera de `AppLayout`, es la pantalla principal en móvil y funciona sin conexión; la cola offline
  usa las mismas funciones que el envío directo (`rapido/envios.ts`).
- Gastos vive en `/contabilidad/gastos`. Hay ruta comodín `*` → Inicio y `ErrorBoundary` en el layout.
- Galería: fotos siempre con `guardarFotos` (control optimista), miniaturas con `miniaturaDe(f)`, validación con
  `validarArchivo`; Supabase no tiene transformaciones de imagen en este plan.
- La campana (`useNotificaciones.ts`) es el sitio de los avisos; un badge del Sidebar que comparta `queryKey`
  con otra pantalla sigue la regla de Tanstack Query de arriba.

### Fuera del CRM

- Webs filiales (costabath.com, ordonezfachadas.com, ordonezstudio.com): código en
  `negocio/equipo-marketing/webs-filiales/`, con git propio. La fuente de `medicion.js` es `comun/medicion.js`.
- El asistente web de ordonezrenov.com es el fragmento WPCode 9257; sus eventos llegan a `asistente_eventos`.
- Avisos de integraciones caídas (Gmail, Calendar, Maps, servidor de firmas): los anota `automatizaciones-crm`
  cada 30 min y los muestran la campana y `alerta-diaria`.

## Herramientas y automatizaciones fuera del código (actualizado 15/12/2026)

**Conector oficial de Supabase (`supabase-crm`).** Claude tiene el MCP oficial de Supabase conectado SOLO a este
proyecto (`mhbicdrquinlwhasrvgo`), con base de datos, Edge Functions, registros/avisos y documentación (sin
branching, que es de pago, ni gestión de cuenta). Úsalo en lugar del navegador o del VPS para: consultar tablas
(`list_tables`, `execute_sql`), ver errores (`get_logs`/`get_issues`, `get_advisors`) y desplegar funciones
(`deploy_edge_function`). Reglas:
- Antes de cualquier cambio de esquema: migración en `supabase/migrations/` (con commit) y `apply_migration`; nunca DDL suelto.
- Antes de INSERT/UPDATE/DELETE sobre datos de negocio o contabilidad (facturas, asientos, pagos, IVA…), pedir
  confirmación a Gabriel diciendo qué filas cambian. Las consultas de solo lectura no necesitan permiso.
- Desplegar una Edge Function solo desde el código del repo ya guardado, y comprobar después sus logs.

**El VPS (ver `C:\Users\gabri\.claude\rules\vps-y-automatizaciones.md`).**
- Las tareas diarias del CRM (agenda Ricardo 07:00, recordatorios, avisos fiscales, urgentes, reseñas, pagos, recordatorio de gastos a Santiago 09:00) las
  lanzan timers del VPS a hora de París. Los jobs equivalentes de pg_cron están en pausa (`active=false`):
  NO reactivarlos (llegarían duplicados). Ver `supabase/migrations/20261214230000_crons_hora_paris_desde_vps.sql`.
- Seguimiento de presupuestos (15/12/2026): el VPS llama a las 08:30 a `preparar_seguimiento_presupuestos()`, que
  deja borradores de recordatorio (3/10/25 días, máx. 3, plantillas es/fr) en `mensaje_seguimiento_generado` y
  `presupuesto_seguimiento_toques`; nunca envía. Respeta `seguimiento_concluido` y `seguimiento_no_insistir`. Los
  días están también en `src/modules/solicitudes/seguimiento.ts`: si cambian, cambiar los dos sitios.
- Copia nocturna cifrada de la base del CRM en el VPS (03:30) y copia diaria en el portátil
  (`Documentos\VPS-copias\copias`). Si cambias la contraseña de la base de datos, actualízala en el VPS con
  `poner-supabase`, o la copia fallará (Healthchecks avisa por correo).
- Informe SEO semanal y vigilante diario de todas las webs en el VPS (`/opt/seo/LEEME.txt`); la tabla
  `seo_posiciones` es el histórico antiguo de DataForSEO (sin saldo: no reactivar seguimiento de pago).
- Las webs filiales estáticas (`negocio/equipo-marketing/webs-filiales/`) llevan GoatCounter y su clave IndexNow
  en `sitio/` (no borrar ese .txt). `negocio/` está fuera de git a propósito.
