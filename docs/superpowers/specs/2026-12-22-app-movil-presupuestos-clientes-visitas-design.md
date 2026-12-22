# App móvil: ver presupuestos y clientes, crear visitas y presupuestos

Estado: aprobado por Gabriel el 22/12/2026.

## Para qué
Gabriel (22/12/2026): «desde el móvil no puedo ver fácilmente los presupuestos desde fichas de clientes o los
clientes o la información en general o crear un nuevo presupuesto». Pidió además crear visitas.
Objetivo: llegar a cualquier presupuesto o cliente en dos o tres toques y dar de alta lo nuevo sin «CRM completo».

## Enfoques considerados
- **A. Completar `/rapido` (elegido por Gabriel).** Mantiene «Una mano». Editar lo ya creado sigue en el ordenador.
- B. Adaptar el CRM completo: todas las funciones, pero mucho más largo y lento de usar en obra.
- C. Solo ficha de cliente + «Nueva visita»: rápido, pero sin lista de presupuestos ni los que no tienen cliente.

## Fuera de alcance
Editar o borrar presupuestos, cambiar su estado, generar enlaces de firma, enviar nada al cliente (salvo la
confirmación automática de visita, que ya existe), editar o reprogramar visitas, crear facturas. Sin migraciones.

## Diseño

### Barra inferior
`Atrás · [Hoy | Clientes | Presupuestos] · +`. Icono con etiqueta pequeña, para que «Presupuestos» quepa a 360 px.
«+» abre una hoja: Nueva visita, Nuevo presupuesto. El menú «Todo» queda en el botón «Más» de Hoy. En el creador,
«+» se sustituye por «Siguiente», como ahora. Se conservan `?sec=`, `?cliente=` y `?accion=`, incluido `sec=crear`.

### Presupuestos
- Lista de todos los no eliminados, también sin cliente vinculado; el más reciente, junto al pulgar.
- Buscador por número, cliente, título, dirección o teléfono. Filtros: Todos, Borrador, Pendiente, Aceptado, Rechazado.
- Cada fila: cliente, número, título, fecha, total con IVA y estado.
- Copia en el móvil para ver lista y detalle sin cobertura.

### Presupuesto abierto (`?presupuesto=<id>`)
- Se lee desde arriba (excepción a la pila desde abajo: es un documento).
- Cabecera (número, cliente, estado, fechas, total), partidas, base/IVA/total, plan de pago, nota del cliente y,
  separado y marcado «Solo interno», el registro del presupuesto.
- Botones: PDF, Compartir, Llamar, Cliente. Firmado: además, el PDF firmado.
- Compartir usa el menú del teléfono. Antes avisa si está en Borrador o sale en `presupuestos_incoherencias`.
  El texto compartido nunca incluye notas internas. Si el navegador no comparte ficheros, se descarga el PDF.

### Ficha de cliente
- Pestañas con nombre y recuento en lugar de puntos; se mantiene el deslizamiento.
- Tocar un presupuesto lo abre; una factura abre partidas, pagos y PDF; una visita, sus datos, descripción y fotos.
- Se añade «Visita» a las acciones (nueva visita con los datos ya puestos).

### Nueva visita
Tres pasos: quién → obra → cuándo.
1. Cliente existente, solicitud/potencial o cliente nuevo. Avisa si el teléfono o email ya existe.
2. Dirección con autocompletado, piso/puerta, país, zona, tipo, descripción y fotos.
3. Fecha (desde hoy), hora, duración, quién va, idioma y resumen. Muestra las otras visitas de ese día.

Mismas validaciones que `VisitaForm`: prefijo de teléfono obligatorio, tipo y empleado sin valor por defecto,
confirmación expresa si falta teléfono o email. El botón dice «Guardar y avisar»: deja claro que sale el aviso a
Ricardo y la confirmación al cliente.
Necesita cobertura (Calendar y aviso). Sin red no se envía y lo escrito se conserva en el teléfono.

### Nuevo presupuesto
El creador actual, más «Cliente nuevo» en el paso 1, con la misma alta que el ordenador (`ClienteForm`).
Sigue guardándose en Borrador. Sin cobertura se admite solo con clientes existentes.

## Cómo se construye
- El alta de visita (guardar, Calendar, aviso, nota, solicitud y embudo) sale de `VisitaForm.tsx` a una función
  compartida; igual el alta de cliente de `ClienteForm.tsx`. Ordenador y móvil usan la misma: nada de copias.
- Consultas con `queryKey` propia o con el mismo `select` que las existentes.
- Lógica pura (buscar, filtrar, validar, texto de compartir) en ficheros con tests.

## Comprobación
Tests, lint y build; recorrido a 360 y 390 px en navegador, y del formulario de visita del ordenador, con las
escrituras simuladas: no se crean visitas de prueba reales porque avisarían a Ricardo. La prueba en un móvil real
la hace Gabriel. Se publica solo con su visto bueno.

## Decisiones de Claude (no pedidas expresamente)
Barra con «+»; detalle leído desde arriba; visita solo con cobertura; aviso antes de compartir un borrador;
edición y cambios de estado fuera del móvil.
