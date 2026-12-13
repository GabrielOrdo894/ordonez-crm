import {
  Palette,
  Image as ImageIcon,
  LayoutTemplate,
  Building2,
  Receipt,
  FileText,
  Wallet,
  BookOpen,
  Heart,
  Percent,
  Star,
  Gift,
  Plug,
  Bell,
  ListChecks,
  Banknote,
  Sparkles,
  CalendarCheck,
  Ban,
  History,
  Trash2,
  Settings2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

// Navegación de Configuración (rediseño «propuesta 9», 2026-12-13): Centro de control + columna de grupos +
// pestañas de sección. Los ids de sección son los de siempre (`bloque-*`) para no romper enlaces ni el
// registro de cambios.

export type SeccionNav = { id: string; label: string; icon: LucideIcon; descripcion: string };
export type GrupoNav = { id: string; label: string; icon: LucideIcon; secciones: SeccionNav[] };

export const CENTRO_CONTROL = 'centro';

export const GRUPOS_AJUSTES: GrupoNav[] = [
  {
    id: 'marca',
    label: 'Apariencia y marca',
    icon: Palette,
    secciones: [
      { id: 'bloque-apariencia', label: 'Apariencia', icon: Palette, descripcion: 'Preferencia personal de este navegador: no afecta al resto del equipo.' },
      { id: 'bloque-logo', label: 'Logo', icon: ImageIcon, descripcion: 'Logo de la barra lateral del CRM. El de los documentos se cambia en el constructor de portadas.' },
      { id: 'bloque-plantillas', label: 'Plantillas', icon: LayoutTemplate, descripcion: 'Cómo salen presupuestos, facturas, planning y portada en PDF. A4, márgenes de 15 mm, Helvetica.' },
    ],
  },
  {
    id: 'empresa',
    label: 'Empresa',
    icon: Building2,
    secciones: [
      { id: 'bloque-datos', label: 'Datos de empresa', icon: Building2, descripcion: 'Ficha de la empresa en Francia (EURL) y en España (autónomo). Cada documento toma los datos del país de la obra.' },
      { id: 'bloque-fiscal', label: 'Fechas fiscales y bloqueo', icon: Receipt, descripcion: 'Alimentan el calendario fiscal. El bloqueo contable no se edita a mano: se fija al declarar una CA3 o al aprobar las cuentas.' },
    ],
  },
  {
    id: 'documentos',
    label: 'Documentos',
    icon: FileText,
    secciones: [
      { id: 'bloque-condiciones-pago', label: 'Condiciones de pago', icon: Wallet, descripcion: 'Valor por defecto: sale encima del bloque de seguro. Se puede anular en cada presupuesto.' },
      { id: 'bloque-catalogo-lineas', label: 'Catálogo de líneas', icon: BookOpen, descripcion: 'Líneas reutilizables al montar un presupuesto. Toda línea lleva referencia, designación y tipo de servicio.' },
      { id: 'bloque-tc', label: 'Términos y condiciones', icon: FileText, descripcion: 'Se congelan en cada presupuesto al generar el enlace de firma.' },
      { id: 'bloque-gracias', label: 'Mensaje de agradecimiento', icon: Heart, descripcion: 'Aparece al final de presupuestos y facturas, según el idioma del documento.' },
    ],
  },
  {
    id: 'comercial',
    label: 'Comercial',
    icon: Star,
    secciones: [
      { id: 'bloque-fidelidad', label: 'Descuento por fidelidad', icon: Percent, descripcion: 'Se propone al crear un presupuesto para un cliente con más de una obra registrada.' },
      { id: 'bloque-resenas', label: 'Recordatorio de reseña', icon: Star, descripcion: 'Una por cliente, automática a los días del cobro, con 24 h para cancelarla.' },
      { id: 'bloque-referidos', label: 'Programa de referidos', icon: Gift, descripcion: 'Descuento para quien recomienda y para el cliente que llega recomendado.' },
    ],
  },
  {
    id: 'integraciones',
    label: 'Integraciones',
    icon: Plug,
    secciones: [
      { id: 'bloque-integraciones', label: 'Integraciones', icon: Plug, descripcion: 'Estado en vivo. automatizaciones-crm las comprueba cada 30 min y avisa en la campana si alguna cae.' },
      { id: 'bloque-notificaciones', label: 'Notificaciones de visitas', icon: Bell, descripcion: 'El aviso interno sale siempre al momento. La confirmación al cliente solo de 08:00 a 18:30 (hora de Francia).' },
      { id: 'bloque-catalogos-visitas', label: 'Catálogos de visitas', icon: ListChecks, descripcion: 'Opciones de los desplegables del formulario de visita.' },
      { id: 'bloque-banco', label: 'Sincronización bancaria', icon: Banknote, descripcion: 'open-banking.io, preparado sin activar. Conciliación automática solo con coincidencia única y exacta.' },
    ],
  },
  {
    id: 'ia',
    label: 'IA y mensajes',
    icon: Sparkles,
    secciones: [
      { id: 'bloque-directrices', label: 'Directrices para la IA', icon: Sparkles, descripcion: 'Casillas fijas: el texto de cada una lo recibe la IA tal cual al redactar mensajes. La IA solo redacta, no decide.' },
      { id: 'bloque-uso-ia', label: 'Presupuesto mensual de IA', icon: Sparkles, descripcion: 'Tope de gasto mensual de la redacción con IA (indicador de % usado en cada solicitud).' },
      { id: 'bloque-disponibilidad', label: 'Disponibilidad de visitas', icon: CalendarCheck, descripcion: 'La IA no propone huecos antes de esta fecha.' },
      { id: 'bloque-lista-negra', label: 'Lista negra de emails', icon: Ban, descripcion: 'Solicitudes de estos remitentes no entran en la bandeja. Admite dominios completos.' },
    ],
  },
  {
    id: 'sistema',
    label: 'Sistema',
    icon: Settings2,
    secciones: [
      { id: 'bloque-registro', label: 'Registro de cambios', icon: History, descripcion: 'Quién cambió qué ajuste y cuándo, con el valor antes y después. Pulsa una fila para ir al ajuste.' },
      { id: 'bloque-papelera', label: 'Papelera', icon: Trash2, descripcion: 'Visitas y presupuestos se pueden restaurar o eliminar. Las facturas nunca se borran.' },
    ],
  },
];

export const SECCIONES: SeccionNav[] = GRUPOS_AJUSTES.flatMap((g) => g.secciones);
export const GRUPO_DE_SECCION: Record<string, GrupoNav> = Object.fromEntries(
  GRUPOS_AJUSTES.flatMap((g) => g.secciones.map((s) => [s.id, g])),
);
export const seccionPorId = (id: string) => SECCIONES.find((s) => s.id === id);

// Ids antiguos que aún pueden llegar por URL (?seccion=) → id actual.
export const ALIAS_SECCION: Record<string, string> = {
  'bloque-espana': 'bloque-datos',
  'bloque-francia': 'bloque-datos',
  'bloque-gcal': 'bloque-integraciones',
};

// ---------- Búsqueda dentro de Ajustes ----------

export type EntradaBusqueda = {
  etiqueta: string;
  seccion: string;
  // Valor de data-ajuste del campo a resaltar; sin él se resalta la sección entera.
  ajuste?: string;
  palabras?: string;
};

const CAMPOS_BUSQUEDA: EntradaBusqueda[] = [
  { etiqueta: 'Modo claro, oscuro o automático', seccion: 'bloque-apariencia', ajuste: 'modo', palabras: 'tema noche dia' },
  { etiqueta: 'Color del CRM', seccion: 'bloque-apariencia', ajuste: 'color', palabras: 'tema verde azul granate grafito' },
  { etiqueta: 'Logo del CRM', seccion: 'bloque-logo', ajuste: 'logo', palabras: 'imagen marca' },
  { etiqueta: 'Constructor de plantillas', seccion: 'bloque-plantillas', ajuste: 'constructores', palabras: 'presupuestos facturas colores pie' },
  { etiqueta: 'Constructor de portadas', seccion: 'bloque-plantillas', ajuste: 'constructores', palabras: 'logo oficial documentos foto frase' },
  { etiqueta: 'Constructor de planning', seccion: 'bloque-plantillas', ajuste: 'constructores', palabras: 'cronograma obra' },
  { etiqueta: 'Periodo bloqueado hasta', seccion: 'bloque-fiscal', ajuste: 'bloqueo', palabras: 'bloqueo contable cierre ca3' },
  { etiqueta: 'Solde IS (declaración anual)', seccion: 'bloque-fiscal', ajuste: 'solde-is', palabras: 'impuesto sociedades' },
  { etiqueta: 'TVA — día límite mensual', seccion: 'bloque-fiscal', ajuste: 'tva-dia', palabras: 'iva ca3' },
  { etiqueta: 'Acomptes IS — día límite', seccion: 'bloque-fiscal', ajuste: 'acompte-is', palabras: 'impuesto sociedades' },
  { etiqueta: 'CFE — día límite', seccion: 'bloque-fiscal', ajuste: 'cfe', palabras: 'impuesto' },
  { etiqueta: 'Modo de los T&C', seccion: 'bloque-tc', ajuste: 'tc-modo', palabras: 'bilingue idioma terminos condiciones firma cgv' },
  { etiqueta: 'Tamaño de letra de los T&C', seccion: 'bloque-tc', ajuste: 'tc-tamano', palabras: 'terminos condiciones' },
  { etiqueta: 'Umbral de fidelidad', seccion: 'bloque-fidelidad', ajuste: 'fidelidad-umbral', palabras: 'descuento' },
  { etiqueta: 'Enlace a Google Reviews', seccion: 'bloque-resenas', ajuste: 'resena-enlace', palabras: 'resena opinion google' },
  { etiqueta: 'Días de espera de la reseña', seccion: 'bloque-resenas', ajuste: 'resena-dias', palabras: 'resena cobro' },
  { etiqueta: 'Gmail', seccion: 'bloque-integraciones', ajuste: 'gmail', palabras: 'correo email solicitudes conectar reconectar' },
  { etiqueta: 'Google Calendar', seccion: 'bloque-integraciones', ajuste: 'gcal', palabras: 'calendario agenda visitas conectar reconectar' },
  { etiqueta: 'Google Maps', seccion: 'bloque-integraciones', ajuste: 'maps', palabras: 'mapa direcciones kilometraje clave' },
  { etiqueta: 'Documenso', seccion: 'bloque-integraciones', ajuste: 'documenso', palabras: 'firma electronica servidor' },
  { etiqueta: 'Super PDP', seccion: 'bloque-integraciones', ajuste: 'superpdp', palabras: 'factura electronica' },
  { etiqueta: 'Emails que reciben el aviso de visita', seccion: 'bloque-notificaciones', ajuste: 'notif-emails', palabras: 'correo notificacion' },
  { etiqueta: 'IBAN de la cuenta profesional (sincronización)', seccion: 'bloque-banco', ajuste: 'banco-iban', palabras: 'banco conciliacion open banking' },
  { etiqueta: 'Presupuesto mensual de IA', seccion: 'bloque-uso-ia', ajuste: 'ia-presupuesto', palabras: 'gasto ia tope usd' },
  { etiqueta: 'No ofrecer visitas antes de', seccion: 'bloque-disponibilidad', ajuste: 'visitas-desde', palabras: 'fecha vacaciones cierre' },
  { etiqueta: 'Emails o dominios excluidos', seccion: 'bloque-lista-negra', ajuste: 'lista-negra', palabras: 'spam aseguradora proveedores' },
];

const PALABRAS_SECCION: Record<string, string> = {
  'bloque-datos': 'empresa iva nif tva siret siren decennale eurl autonomo iban banco seguro direccion telefono email web razon social',
  'bloque-fiscal': 'bloqueo ca3 is cfe tva impuestos calendario',
  'bloque-tc': 'firma cgv conditions terminos',
  'bloque-integraciones': 'gmail calendar maps documenso super pdp banco conexion',
  'bloque-directrices': 'ia mensajes vacaciones navidad agosto',
  'bloque-papelera': 'borrar restaurar eliminar',
  'bloque-registro': 'historial cambios auditoria quien',
  'bloque-catalogos-visitas': 'empleados zonas horas tipos de reforma',
  'bloque-condiciones-pago': 'plazo penalizacion medio pago transferencia',
};

export function crearIndiceBusqueda(camposExtra: EntradaBusqueda[] = []): EntradaBusqueda[] {
  const secciones = SECCIONES.map((s) => ({ etiqueta: s.label, seccion: s.id, palabras: `${PALABRAS_SECCION[s.id] ?? ''} ${s.descripcion}` }));
  return [...secciones, ...CAMPOS_BUSQUEDA, ...camposExtra];
}

export function normalizarBusqueda(t: string) {
  return t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function rutaDe(seccionId: string) {
  const g = GRUPO_DE_SECCION[seccionId];
  const s = seccionPorId(seccionId);
  return g && s ? `${g.label} › ${s.label}` : '';
}

// Todas las palabras de la consulta deben aparecer; primero lo que coincide en la etiqueta.
export function buscarAjustes(indice: EntradaBusqueda[], consulta: string, limite = 8): EntradaBusqueda[] {
  const tokens = normalizarBusqueda(consulta).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const puntuadas = indice
    .map((e) => {
      const etiqueta = normalizarBusqueda(e.etiqueta);
      const todo = `${etiqueta} ${normalizarBusqueda(rutaDe(e.seccion))} ${normalizarBusqueda(e.palabras ?? '')}`;
      if (!tokens.every((t) => todo.includes(t))) return null;
      const puntos = tokens.reduce((p, t) => p + (etiqueta.startsWith(t) ? 3 : etiqueta.includes(t) ? 2 : 0), 0);
      return { e, puntos };
    })
    .filter((x): x is { e: EntradaBusqueda; puntos: number } => x !== null)
    .sort((a, b) => b.puntos - a.puntos);
  return puntuadas.slice(0, limite).map((x) => x.e);
}
