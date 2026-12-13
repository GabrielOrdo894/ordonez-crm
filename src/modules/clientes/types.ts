import type { Visita } from '../visitas/types';
import type { GaleriaObra, PresupuestoObra } from './obrasCliente';
import type { FotoGaleria } from '../galeria/types';

export type Cliente = {
  id: string;
  nombre: string;
  apellidos: string;
  telefono: string;
  email: string | null;
  zona: string | null;
  pais: string | null;
  visitas: Visita[];
};

export const ETAPAS_PIPELINE = [
  'Contacto',
  'Visita programada',
  'Visita realizada',
  'Presupuesto enviado',
  'Presupuesto aceptado',
  'En obra',
  'Finalizado',
] as const;

// Solicitudes web y presupuestos orientativos solo guardan el nombre completo en un único campo,
// nunca separan nombre/apellidos como sí hace `visitas` — no hay ninguna heurística mejor que la
// posición de las palabras disponible sin depender de un servicio externo, así que se asume que la
// primera palabra es el nombre y el resto los apellidos (petición de Gabriel 2026-09-02, para no
// tener que rellenar los apellidos a mano cada vez que se elige un potencial en VisitaForm.tsx).
export function dividirNombreCompleto(nombreCompleto: string): { nombre: string; apellidos: string } {
  const partes = nombreCompleto.trim().split(/\s+/).filter(Boolean);
  return { nombre: partes[0] ?? '', apellidos: partes.slice(1).join(' ') };
}

export function normalizarTelefono(tel: string) {
  // Se queda con los últimos 9 dígitos (núcleo del número en España y Francia) para que el mismo
  // teléfono cruce sin importar si está guardado en formato nacional (0612345678) o internacional
  // (+33612345678 / 33612345678) — antes ambos formatos generaban claves distintas y no cruzaban
  // (bug real, ver funnelTracking.ts / pipelineSync.ts).
  return tel.replace(/\D/g, '').slice(-9);
}

// Tercer criterio de cruce (2026-09-16, petición de Gabriel), además de teléfono/email, en
// vincularSolicitudPorVisita/vincularSolicitudPorContacto — encuentra más coincidencias cuando el
// mismo cliente aparece con teléfono/email distinto en cada sitio (p. ej. un formulario con el
// email de un familiar) pero el nombre es el mismo. Minúsculas + sin espacios repetidos/extremos +
// sin acentos, para que "José García " y "jose garcia" crucen igual — pero es una coincidencia
// EXACTA del nombre completo, no parcial, para no unir a dos personas distintas que comparten solo
// el nombre de pila (frecuente en Francia/España).
export function normalizarNombre(nombre: string) {
  return nombre
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

// País y núcleo (9 dígitos) de un teléfono, solo cuando el número trae el indicio: prefijo
// +33/0033/+34/0034 (o 33/34 delante de 11 dígitos), o el "0" nacional francés (10 dígitos). Un
// número suelto de 9 dígitos sin nada de eso es AMBIGUO a propósito — un móvil francés sin su 0
// ("689456552") es indistinguible de uno español ("618949480"), hay casos reales de ambos en
// producción — y devuelve null. Tampoco se deduce del país de la visita/obra: el cliente puede ser
// español con obra en Francia y móvil francés (caso real 2026-09-25, Ricardo no conseguía llamarle
// desde su móvil español sin el +33). Quien sabe el país es Gabriel: VisitaForm pide el prefijo al
// guardar (tieneCodigoPais) y a partir de ahí el número ya queda guardado en internacional.
export function nucleoTelefono(tel: string | null | undefined): { pais: PaisTelefono; nucleo: string } | null {
  if (!tel) return null;
  const bruto = tel.trim();
  const digitos = bruto.replace(/\D/g, '');
  const conMas = bruto.startsWith('+');

  let nucleoFr: string | null = null;
  if (digitos.startsWith('33') && digitos.length === 11) nucleoFr = digitos.slice(2);
  else if (!conMas && digitos.startsWith('0033') && digitos.length === 13) nucleoFr = digitos.slice(4);
  else if (!conMas && digitos.startsWith('0') && digitos.length === 10) nucleoFr = digitos.slice(1);
  if (nucleoFr && nucleoFr.length === 9) return { pais: 'FR', nucleo: nucleoFr };

  let nucleoEs: string | null = null;
  if (digitos.startsWith('34') && digitos.length === 11) nucleoEs = digitos.slice(2);
  else if (!conMas && digitos.startsWith('0034') && digitos.length === 13) nucleoEs = digitos.slice(4);
  if (nucleoEs && nucleoEs.length === 9) return { pais: 'ES', nucleo: nucleoEs };

  return null;
}

// Número de otro país (opción «Otro» de TelefonoInput, 2026-11-12, cliente real con móvil suizo):
// escrito libre, pero siempre con «+» y su prefijo, y entre 8 y 15 dígitos. Un +34/+33 nunca entra
// aquí: o es un número español/francés completo (nucleoTelefono) o está mal escrito.
export function esTelefonoOtroPais(tel: string | null | undefined): boolean {
  if (!tel) return false;
  const bruto = tel.trim();
  if (!bruto.startsWith('+')) return false;
  const digitos = bruto.replace(/\D/g, '');
  if (digitos.startsWith('34') || digitos.startsWith('33')) return false;
  return digitos.length >= 8 && digitos.length <= 15;
}

export function tieneCodigoPais(tel: string | null | undefined): boolean {
  return nucleoTelefono(tel) !== null || esTelefonoOtroPais(tel);
}

// Formato internacional con separaciones — "+34 659 88 47 06" / "+33 6 87 52 40 12" (petición de
// Gabriel 2026-09-25: siempre con +34/+33 y sus espacios, en Calendar, en el aviso al equipo y en
// cualquier sitio donde se lea el número; antes, desde 2026-09-15, salía en formato nacional sin
// prefijo). Nunca toca normalizarTelefono() de arriba, que sigue igual para deduplicación. Un
// número ambiguo (ver nucleoTelefono) se devuelve tal cual, nunca se adivina el prefijo.
export function formatearTelefonoVisual(tel: string | null | undefined): string {
  if (!tel) return '';
  const bruto = tel.trim();
  const info = nucleoTelefono(bruto);
  if (!info) return esTelefonoOtroPais(bruto) ? bruto.replace(/\s+/g, ' ') : bruto;
  return telefonoInternacional(info.pais, info.nucleo);
}

export type PaisTelefono = 'ES' | 'FR';
const PREFIJO_TELEFONO: Record<PaisTelefono, string> = { ES: '+34', FR: '+33' };
const GRUPOS_TELEFONO: Record<PaisTelefono, number[]> = { ES: [3, 2, 2, 2], FR: [1, 2, 2, 2, 2] };

// Núcleo (hasta 9 dígitos) a partir de lo que se teclea o pega en el campo de teléfono, ya sabido
// el país (selector de TelefonoInput.tsx): solo dígitos, y en Francia se quita el 0 inicial del
// formato nacional ("0744501173" → "744501173") — el núcleo francés nunca empieza por 0.
export function nucleoDesdeTexto(pais: PaisTelefono, texto: string): string {
  let digitos = texto.replace(/\D/g, '');
  if (pais === 'FR') digitos = digitos.replace(/^0+/, '');
  return digitos.slice(0, 9);
}

// Núcleo de un valor que TelefonoInput ya guardó con su prefijo pero todavía a medias ("+34 6",
// "+33 7 44"): nucleoTelefono() solo reconoce números completos, y sin quitar antes el prefijo sus
// dígitos se colaban en el número ("+34 6" se leía como "346" — hallazgo real de Gabriel).
export function nucleoDeValorParcial(pais: PaisTelefono, valor: string): string {
  const limpio = valor.trim();
  const prefijo = PREFIJO_TELEFONO[pais];
  return nucleoDesdeTexto(pais, limpio.startsWith(prefijo) ? limpio.slice(prefijo.length) : limpio);
}

// Agrupa un núcleo (completo o a medias, mientras se escribe): "659 88 47 06" / "7 44 50 11 73".
export function formatearNucleoTelefono(pais: PaisTelefono, nucleo: string): string {
  const trozos: string[] = [];
  let i = 0;
  for (const tam of GRUPOS_TELEFONO[pais]) {
    if (i >= nucleo.length) break;
    trozos.push(nucleo.slice(i, i + tam));
    i += tam;
  }
  return trozos.join(' ');
}

// Valor que se guarda en la base de datos: "+34 659 88 47 06" / "+33 7 44 50 11 73".
export function telefonoInternacional(pais: PaisTelefono, nucleo: string): string {
  return `${PREFIJO_TELEFONO[pais]} ${formatearNucleoTelefono(pais, nucleo)}`;
}

export function agruparClientes(visitas: Visita[]): Cliente[] {
  const grupos = new Map<string, Visita[]>();
  for (const v of visitas) {
    // Un teléfono sin ningún dígito ("N/A", "-", "sin whatsapp"...) normaliza a cadena vacía —
    // usarla tal cual como clave fundía en una sola ficha a todos los clientes distintos que
    // hubieran escrito un teléfono así (bug real corregido 2026-08-11). Se cae a email y, en
    // último caso, al id de la propia visita, para no agrupar por una clave vacía compartida.
    const telNormalizado = v.telefono ? normalizarTelefono(v.telefono) : '';
    const clave = telNormalizado || v.email || v.id;
    const grupo = grupos.get(clave);
    if (grupo) grupo.push(v);
    else grupos.set(clave, [v]);
  }

  // Cliente con la visita más reciente primero — sin esto el orden dependía de qué pantalla había
  // cargado antes la caché compartida ['visitas'] (hallazgo real 2026-09-25).
  return Array.from(grupos.entries()).map(([clave, vs]) => {
    const ordenadas = [...vs].sort((a, b) =>
      (b.created_at ?? '').localeCompare(a.created_at ?? ''),
    );
    const ultima = ordenadas[0];
    return {
      id: clave,
      nombre: ultima.nombre,
      apellidos: ultima.apellidos,
      telefono: ultima.telefono,
      email: ultima.email,
      zona: ultima.zona,
      pais: ultima.pais,
      visitas: ordenadas,
    };
  }).sort((a, b) => (b.visitas[0].created_at ?? '').localeCompare(a.visitas[0].created_at ?? ''));
}

// "Cliente potencial": alguien que todavía no tiene ninguna visita registrada, pero del que ya
// tenemos datos de contacto porque escribió por el formulario web/email (solicitudes) o pidió un
// presupuesto orientativo sin llegar a convertirse en cliente real. No vive en ninguna tabla propia
// — se calcula al vuelo igual que agruparClientes(), y deja de aparecer aquí en cuanto esa persona
// tiene su primera visita real (pasa a agruparClientes() de forma automática, sin ninguna
// "conversión" que mantener).
export type OrigenPotencial = 'solicitud' | 'orientativo' | 'visita';

export type ClientePotencial = {
  id: string;
  origen: OrigenPotencial;
  nombre: string;
  telefono: string;
  email: string | null;
  idioma: string | null;
  detalle: string | null;
};

export const ETIQUETA_ORIGEN_POTENCIAL: Record<OrigenPotencial, string> = {
  solicitud: 'Potencial · Solicitud web',
  orientativo: 'Potencial · Presupuesto orientativo',
  visita: 'Potencial · Visita realizada',
};

export type SolicitudPotencialRow = {
  id: string;
  nombre: string | null;
  telefono: string | null;
  email: string | null;
  idioma: string;
  tipo_reforma: string | null;
  estado: string;
};

export type OrientativoPotencialRow = {
  id: string;
  cliente_nombre: string | null;
  cliente_tel: string | null;
  cliente_email: string | null;
  idioma: string;
  numero: string | null;
};

export function agruparPotenciales(
  solicitudes: SolicitudPotencialRow[],
  orientativos: OrientativoPotencialRow[],
  clientesReales: Cliente[],
): ClientePotencial[] {
  const clavesReales = new Set<string>();
  for (const c of clientesReales) {
    const tel = normalizarTelefono(c.telefono);
    if (tel) clavesReales.add(tel);
    if (c.email) clavesReales.add(c.email.toLowerCase());
  }

  const resultado = new Map<string, ClientePotencial>();

  for (const s of solicitudes) {
    if (s.estado === 'Rechazada' || s.estado === 'Eliminada') continue;
    const nombre = s.nombre?.trim();
    if (!nombre && !s.email && !s.telefono) continue;
    const tel = s.telefono ? normalizarTelefono(s.telefono) : '';
    const email = s.email?.toLowerCase() ?? '';
    const clave = tel || email;
    if (!clave || clavesReales.has(clave) || resultado.has(clave)) continue;
    resultado.set(clave, {
      id: s.id,
      origen: 'solicitud',
      nombre: nombre || s.email || 'Sin nombre',
      telefono: s.telefono ?? '',
      email: s.email,
      idioma: s.idioma,
      detalle: s.tipo_reforma,
    });
  }

  for (const p of orientativos) {
    const nombre = p.cliente_nombre?.trim();
    if (!nombre && !p.cliente_email && !p.cliente_tel) continue;
    const tel = p.cliente_tel ? normalizarTelefono(p.cliente_tel) : '';
    const email = p.cliente_email?.toLowerCase() ?? '';
    const clave = tel || email;
    if (!clave || clavesReales.has(clave) || resultado.has(clave)) continue;
    resultado.set(clave, {
      id: p.id,
      origen: 'orientativo',
      nombre: nombre || p.cliente_email || 'Sin nombre',
      telefono: p.cliente_tel ?? '',
      email: p.cliente_email,
      idioma: p.idioma,
      detalle: p.numero ? `Presupuesto orientativo ${p.numero}` : 'Presupuesto orientativo',
    });
  }

  return Array.from(resultado.values());
}

// "Cliente confirmado": decisión explícita de Gabriel 2026-08-26 — hacer una visita no basta para
// considerar a alguien cliente real, solo cuenta cuando acepta un presupuesto (y a partir de ahí se
// trabaja/factura con él). Hasta entonces se muestra en /clientes como potencial, con el mismo
// distintivo que las solicitudes/orientativos — pero sigue siendo un Cliente normal (agruparClientes
// no cambia) para Pipeline, Presupuestos, Facturas y Planning, que necesitan verlo desde el primer
// contacto para poder trabajar las etapas previas a la aceptación.
export type PresupuestoParaClaves = { estado: string; tipo?: string | null; cliente_tel: string | null; cliente_email: string | null };

export function clavesPresupuestosAceptados(presupuestos: PresupuestoParaClaves[]): Set<string> {
  const claves = new Set<string>();
  for (const p of presupuestos) {
    // Un orientativo 'Aceptado' es un estado interno (lo sustituye un presupuesto normal), no una
    // aceptación real del cliente (auditoría 2026-10-01).
    if (p.estado !== 'Aceptado' || p.tipo === 'orientativo') continue;
    if (p.cliente_tel) claves.add(normalizarTelefono(p.cliente_tel));
    if (p.cliente_email) claves.add(p.cliente_email.toLowerCase());
  }
  return claves;
}

export function esClienteConfirmado(cliente: Cliente, clavesAceptadas: Set<string>): boolean {
  const tel = normalizarTelefono(cliente.telefono);
  return (!!tel && clavesAceptadas.has(tel)) || (!!cliente.email && clavesAceptadas.has(cliente.email.toLowerCase()));
}

// Clientes (agrupados por visita) que todavía no tienen ningún presupuesto Aceptado — se muestran
// como potenciales en /clientes, con acceso directo a su ficha real (ya tienen historial de
// visitas, a diferencia de los potenciales por solicitud/orientativo que aún no tienen ninguna).
export function potencialesPorVisita(clientes: Cliente[], clavesAceptadas: Set<string>): ClientePotencial[] {
  return clientes
    .filter((c) => !esClienteConfirmado(c, clavesAceptadas))
    .map((c) => ({
      id: c.id,
      origen: 'visita' as const,
      nombre: `${c.nombre} ${c.apellidos}`.trim() || 'Sin nombre',
      telefono: c.telefono,
      email: c.email,
      idioma: c.visitas[0]?.idioma ?? null,
      detalle: `${c.visitas.length} visita${c.visitas.length === 1 ? '' : 's'} · última ${c.visitas[0]?.fecha_visita ?? '—'}`,
    }));
}

// Filas que carga la ficha de cliente por obra (ClienteDetalleContenido.tsx y sus vistas).
export type NotaCliente = {
  id: string;
  created_at: string;
  visita_id: string;
  tipo: string;
  texto: string;
  autor: string;
  fecha_seguimiento: string | null;
};

export type PresupuestoFicha = PresupuestoObra & { cliente_tel: string | null };

export type PagoFicha = { id: string; factura_id: string; fecha: string; monto: number };

export type GaleriaFicha = GaleriaObra & { titulo: string | null; fotos: FotoGaleria[] };
