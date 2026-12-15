// 6 estados: "No concretada" cierra los casos donde el cliente no responde o no llega a acordar
// una visita; "Rechazada" se reserva para una decisión posterior a una visita realizada. Aceptada
// se asigna automáticamente al vincular una visita o presupuesto. Eliminada sustituye al antiguo
// DELETE real, para que la solicitud no reaparezca como Nueva si vuelve a llegar por Gmail.
export type EstadoSolicitud = 'Nueva' | 'Enviada' | 'Aceptada' | 'No concretada' | 'Rechazada' | 'Eliminada';

export const ESTADOS_SOLICITUD: EstadoSolicitud[] = ['Nueva', 'Enviada', 'Aceptada', 'No concretada', 'Rechazada', 'Eliminada'];

// Etiqueta visible de cada estado — 'Enviada' se ve como "En espera" en toda la interfaz
// (2026-09-16, petición de Gabriel: es el estado de las solicitudes a las que ya se respondió pero
// no hay nada concretado todavía, ni el cliente ha contestado a la oferta). El valor real en base
// de datos sigue siendo 'Enviada' a propósito — lo comparan `revisar-gmail`, `automatizaciones-crm`
// y el resto del CRM; renombrarlo de verdad tocaría Edge Functions aparte, sin necesidad si solo
// hace falta cambiar lo que se lee en pantalla. Usar siempre esta función para mostrar el estado,
// nunca el valor crudo.
export const ETIQUETA_ESTADO_SOLICITUD: Record<EstadoSolicitud, string> = {
  Nueva: 'Nueva',
  Enviada: 'En espera',
  Aceptada: 'Aceptada',
  'No concretada': 'No concretada',
  Rechazada: 'Rechazada',
  Eliminada: 'Eliminada',
};

// Etiqueta filtrable, no obligatoria (2026-08-26) — null = "sin determinar". Se autodetecta por el
// asunto del email en conversaciones directas (detectarTipoSolicitud en revisar-gmail) y, desde
// 2026-09-06, también por palabras clave en el propio comentario/tipo de reforma para los
// formularios (Landbot/WordPress/EmailJS — detectarTipoSolicitudDesdeTexto en revisar-gmail); si
// el texto no trae ninguna señal clara sigue quedando null, y es el propio CRM (Gabriel) quien
// decide más tarde si ofrece visita u orientativo según disponibilidad. Siempre se puede corregir
// a mano sin que la autodetección la vuelva a pisar.
export type TipoSolicitud = 'visita' | 'presupuesto_orientativo';

export const TIPO_SOLICITUD_LABEL: Record<TipoSolicitud, string> = {
  visita: 'Visita',
  presupuesto_orientativo: 'Presupuesto orientativo',
};

// Select completo de `solicitudes` (con el join a presupuesto vinculado) — única fuente de verdad
// para toda pantalla que use la queryKey ['solicitudes'] de Tanstack Query. Varias pantallas la
// comparten (SolicitudesPage, Sidebar, InicioPage); como Tanstack cachea por queryKey, si alguna
// pidiera columnas distintas bajo la misma clave, la última en resolver "ganaría" la caché para
// las demás sin ningún error visible (bug real, corregido 2026-09-10). Importar y usar siempre
// esta constante en la queryFn en vez de escribir el select a mano, para que no pueda volver a
// desincronizarse.
export const SELECT_SOLICITUDES =
  '*, presupuesto_vinculado:presupuestos!solicitudes_presupuesto_vinculado_id_fkey(id, numero), visita:visitas!solicitudes_visita_id_fkey(estado)';

// Mismo motivo que SELECT_SOLICITUDES, para la queryKey ['presupuestos', 'respuestas-pendientes']
// (Sidebar y notificaciones la comparten).
export const SELECT_RESPUESTAS_PRESUPUESTO =
  'id, numero, cliente_nombre, cliente_email, idioma, visita_id, ultima_respuesta_cliente_resumen, ultima_respuesta_cliente_fecha, ultima_respuesta_revisada, mensaje_seguimiento_generado, mensaje_seguimiento_enviado, mensaje_seguimiento_enviado_en, seguimiento_concluido, estado';

export type Solicitud = {
  id: string;
  created_at: string;
  fuente: string;
  nombre: string | null;
  email: string | null;
  telefono: string | null;
  tipo_reforma: string | null;
  comentario_cliente: string | null;
  pagina_origen: string | null;
  // Versión de plantilla de la web filial que generó la solicitud (ordonezfachadas.com, costabath.com):
  // esas webs son experimentos y se comparan plantillas por conversión (Gabriel, 2026-10-20).
  version_plantilla: string | null;
  idioma: string;
  estado: EstadoSolicitud;
  mensaje_generado: string | null;
  mensaje_generado_en: string | null;
  mensaje_enviado_en: string | null;
  presupuesto_vinculado_id: string | null;
  // Embebido vía FK solicitudes_presupuesto_vinculado_id_fkey — solo lo trae la consulta de
  // SolicitudesPage.tsx (lista), no la de SolicitudDetalle.tsx (que ya tiene su propio desplegable).
  presupuesto_vinculado?: { id: string; numero: string } | null;
  visita_id: string | null;
  // Embebido vía FK solicitudes_visita_id_fkey (SELECT_SOLICITUDES) — estado de la visita vinculada.
  visita?: { estado: string } | null;
  notas: string | null;
  ultima_respuesta_cliente_resumen: string | null;
  ultima_respuesta_cliente_fecha: string | null;
  // false cuando el cliente respondió y todavía no se ha atendido — a diferencia del pseudo-estado
  // de las respuestas a presupuestos, aquí NO revierte `estado` a "Nueva" (decisión de Gabriel
  // 2026-08-26, para no distorsionar el embudo de conversión: una vez "Enviada", una solicitud ya
  // contactada no debe volver a contar como "sin responder").
  ultima_respuesta_revisada: boolean;
  tipo_solicitud: TipoSolicitud | null;
  // Fecha del envío programado (Gmail "Schedule send") detectado por revisar-gmail para esta
  // respuesta pendiente — null si no hay ninguno o si ya se envió de verdad (revisar-gmail lo
  // limpia en cuanto detecta el mensaje real ya enviado). Ver [[feedback_badge_respuesta_programada]].
  respuesta_programada_en: string | null;
};

// Respuesta del cliente todavía sin atender. Cuenta también en solicitudes ya Aceptadas (visita
// agendada): cambios de cita o cancelaciones llegan por ahí. Antes la campana buscaba un estado
// imposible ('Nueva' con mensaje enviado) y nunca avisaba, y las Aceptadas no se veían en ningún
// sitio (auditoría 2026-10-01). Con la visita ya cerrada (Realizada/Cancelada) deja de avisar: a
// partir de ahí la conversación no es cosa de Solicitudes (Gabriel, 2026-10-02, mismo criterio que
// la campana desde el 2026-09-30).
export function tieneRespuestaSinRevisar(s: Pick<Solicitud, 'estado' | 'ultima_respuesta_revisada' | 'visita'>): boolean {
  const visitaCerrada = s.visita?.estado === 'Realizada' || s.visita?.estado === 'Cancelada';
  return s.ultima_respuesta_revisada === false && (s.estado === 'Enviada' || s.estado === 'Aceptada') && !visitaCerrada;
}

export type MensajeConversacion = { de: string; fecha: string; texto: string };

export type PresupuestoConRespuesta = {
  id: string;
  numero: string;
  cliente_nombre: string | null;
  cliente_email: string | null;
  idioma: string | null;
  // Estado real del presupuesto (Pendiente/Aceptado/Rechazado/Borrador) — distinto del pseudo-estado
  // de seguimiento de abajo (Nueva/Enviada/Aceptada). Se muestra en columna separada en
  // SolicitudesPage.tsx porque antes "Marcar como Aceptado/Rechazado" cambiaba este campo sin que
  // se reflejara visualmente en ningún sitio de esa tabla (confusión real de Gabriel, 2026-08-20).
  estado: string;
  visita_id: string | null;
  ultima_respuesta_cliente_resumen: string | null;
  ultima_respuesta_cliente_fecha: string | null;
  ultima_respuesta_revisada: boolean;
  mensaje_seguimiento_generado: string | null;
  mensaje_seguimiento_enviado: boolean;
  mensaje_seguimiento_enviado_en: string | null;
  conversacion: MensajeConversacion[] | null;
  // Cierre manual de la conversación de seguimiento (2026-08-19) — independiente del estado real
  // del presupuesto (Pendiente/Aceptado/Rechazado, que se cambia aparte con "Marcar como
  // Aceptado/Rechazado" y sí afecta al embudo). Se usa para dar por concluidas negociaciones ya
  // cerradas con un último mensaje, aunque el presupuesto siga técnicamente Pendiente/Rechazado.
  seguimiento_concluido: boolean;
  seguimiento_no_insistir?: boolean;
};

// El seguimiento no tiene una columna "estado" propia — se deriva de las columnas existentes,
// con un vocabulario parecido al de las solicitudes pero no idéntico: "Aceptada" aquí es el cierre
// manual de la conversación (seguimiento_concluido), no el estado real Aceptado/Rechazado del
// presupuesto — un presupuesto Rechazado puede acabar igualmente en seguimiento "Aceptada" si
// Gabriel ya mandó su último mensaje y da la negociación por zanjada.
export type EstadoSeguimiento = 'Nueva' | 'Enviada' | 'Aceptada';

export function estadoSeguimiento(p: PresupuestoConRespuesta): EstadoSeguimiento {
  if (p.seguimiento_concluido) return 'Aceptada';
  if (p.mensaje_seguimiento_enviado) return 'Enviada';
  return 'Nueva';
}

// Presupuestos con un mensaje de WhatsApp/SMS preparado pero sin marcar como enviado — canales sin
// envío automatizable desde el CRM (a diferencia del email, que sí se manda como borrador real de
// Gmail). Pestaña "Pendientes de enviar" en Solicitudes (2026-09-06): ayuda a no perder de vista a
// los clientes que entran por WhatsApp o llamada, que hasta ahora no dejaban ningún rastro en el
// CRM entre "se redactó el mensaje" y "se envió de verdad" salvo la propia conversación de chat.
export type PresupuestoPendienteEnvio = {
  id: string;
  numero: string | null;
  cliente_nombre: string | null;
  cliente_tel: string | null;
  cliente_email: string | null;
  idioma: string | null;
  mensaje_pendiente_texto: string;
  mensaje_pendiente_enviado_en: string | null;
};

// Fila de la TABLA de "Pendientes de enviar" — a diferencia de PresupuestoPendienteEnvio (usado
// para el badge/KPI, que solo cuenta los que siguen pendientes), esta incluye también los ya
// marcados como enviados (para que la tabla sirva de historial, con columna "Estado") y la zona de
// la obra de la visita vinculada (2026-09-07, petición de Gabriel) — `visita_zona`/`visita_pais`
// se rellenan aparte con una segunda consulta a `visitas` en SolicitudesPage.tsx, no vía embed de
// PostgREST (para no arriesgarse a un error de relación ambigua).
export type MensajeEnvioFila = PresupuestoPendienteEnvio & {
  visita_zona: string | null;
  visita_pais: string | null;
};

export type MensajeGenerado = {
  asunto: string;
  cuerpo: string;
  avisos?: string[];
};

export function parseMensaje(raw: string | null): MensajeGenerado | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as MensajeGenerado;
  } catch {
    return null;
  }
}

export const FUENTE_LABEL: Record<string, string> = {
  landbot: 'Landbot (web)',
  web_wordpress: 'Formulario web',
  web_emailjs: 'Formulario de contacto',
  ordonezfachadas: 'Ordoñez Fachadas (web)',
  costabath: 'Costabath (web)',
  ordonezstudio: 'Ordoñez Studio (web)',
  calculadora_bano: 'Calculadora de baño (web)',
  calculadora_general: 'Calculadora de reformas (web)',
  pdf_bano_4m2: 'PDF del blog (baño 4 m²)',
  foto_web: 'Fotos desde el blog',
  estimador_plazos: 'Estimador de plazos (blog)',
  pagina_contacto: 'Página de contacto (web)',
  pagina_proyecto: 'Página de proyecto (web)',
  asistente_web_es: 'Asistente web (ES)',
  asistente_web_fr: 'Asistente web (FR)',
  autoenvio_gabriel: 'Autoenvío Gabriel',
  email_directo: 'Email directo',
  whatsapp: 'WhatsApp (manual)',
  llamada: 'Llamada (manual)',
  sms: 'SMS (manual)',
  manual: 'Añadida a mano',
  desconocida: 'Desconocida',
};

export const MODELOS_IA: { value: string; label: string; descripcion: string }[] = [
  { value: 'claude-haiku-4-5', label: 'Económico (Haiku)', descripcion: 'Más barato, rápido — recomendado para el día a día' },
  { value: 'claude-sonnet-5', label: 'Preciso (Sonnet)', descripcion: 'Más caro, más matizado — para casos que lo merezcan' },
];
