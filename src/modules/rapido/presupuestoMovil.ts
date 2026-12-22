import { sumarDiasIso } from '../../lib/fechas';
import {
  calcularLinea,
  calcularTotales,
  validarLineas,
  type Linea,
  type LineaCatalogo,
} from '../finanzas/lineas';
import { porcentajeIva, tipoIvaPorDefecto } from '../finanzas/iva';
import type { NuevoPresupuesto } from '../finanzas/presupuestos/types';
import {
  esTelefonoOtroPais,
  normalizarTelefono,
  nucleoTelefono,
  type Cliente,
} from '../clientes/types';
import { resumenObra } from '../clientes/obrasCliente';
import type { Factura } from '../finanzas/facturas/types';

// Lógica pura de la app móvil (/rapido, propuesta 8 «Una mano», 2026-12-13): buscador de clientes,
// enlaces de llamada/WhatsApp y el borrador del creador de presupuestos. Sin Supabase ni React, para
// poder probarla; el alta real va por insertarPresupuestoNuevo() (crearPresupuesto.ts), la misma del CRM.

/** Datos del cliente que se copian al presupuesto, igual que al elegir cliente en PresupuestoForm. */
export type ClienteBorrador = {
  clienteId: string;
  nombre: string;
  telefono: string;
  email: string | null;
  direccion: string | null;
  direccionExtra: string | null;
  visitaId: string | null;
  pais: 'España' | 'Francia';
  idioma: 'Español' | 'Français';
};

export type BorradorMovil = {
  cliente: ClienteBorrador;
  titulo: string;
  tipoIva: string;
  lineas: Linea[];
};

export function clienteParaPresupuesto(cliente: Cliente): ClienteBorrador {
  const ultima = cliente.visitas[0] ?? null;
  return {
    clienteId: cliente.id,
    nombre: `${cliente.nombre} ${cliente.apellidos}`.trim(),
    telefono: cliente.telefono,
    email: cliente.email,
    direccion: ultima?.direccion ?? null,
    direccionExtra: ultima?.direccion_extra ?? null,
    visitaId: ultima?.id ?? null,
    pais: cliente.pais === 'Francia' ? 'Francia' : 'España',
    idioma: ultima?.idioma === 'Français' ? 'Français' : 'Español',
  };
}

export function borradorNuevo(cliente: Cliente): BorradorMovil {
  const datos = clienteParaPresupuesto(cliente);
  return {
    cliente: datos,
    titulo: cliente.visitas[0]?.tipo ?? '',
    tipoIva: tipoIvaPorDefecto(datos.pais),
    lineas: [],
  };
}

/** Idioma de las líneas sugeridas del catálogo ('es' | 'fr'), el del documento. */
export function idiomaCorto(b: Pick<BorradorMovil, 'cliente'>): 'es' | 'fr' {
  return b.cliente.idioma === 'Français' ? 'fr' : 'es';
}

export function lineaDesdeCatalogo(c: LineaCatalogo, tipoIva: string): Linea {
  return calcularLinea(
    {
      designacion: c.designacion,
      referencia: c.referencia ?? '',
      descripcion: c.descripcion ?? '',
      unidad: c.unidad ?? 'ud',
      tipo_servicio: c.tipo_servicio ?? '—',
      cantidad: 1,
      precio_unit: Number(c.precio_unit ?? 0),
      total_sin_iva: 0,
      total_con_iva: 0,
      es_incluido: false,
    },
    porcentajeIva(tipoIva),
  );
}

export function recalcular(lineas: Linea[], tipoIva: string): Linea[] {
  const pct = porcentajeIva(tipoIva);
  return lineas.map((l) => calcularLinea(l, pct));
}

/** Suma o resta a la cantidad; si llega a 0 la partida se quita (como en el diseño). */
export function cambiarCantidad(
  lineas: Linea[],
  i: number,
  delta: number,
  tipoIva: string,
): Linea[] {
  const l = lineas[i];
  if (!l) return lineas;
  const cantidad = Math.round((l.cantidad + delta) * 100) / 100;
  if (cantidad <= 0) return quitarLinea(lineas, i);
  return lineas.map((x, j) =>
    j === i ? calcularLinea({ ...x, cantidad }, porcentajeIva(tipoIva)) : x,
  );
}

export function duplicarLinea(lineas: Linea[], i: number): Linea[] {
  const l = lineas[i];
  if (!l) return lineas;
  return [...lineas.slice(0, i + 1), { ...l }, ...lineas.slice(i + 1)];
}

export function quitarLinea(lineas: Linea[], i: number): Linea[] {
  return lineas.filter((_, j) => j !== i);
}

export function totalesBorrador(b: Pick<BorradorMovil, 'lineas'>) {
  const { totalSinIva, totalConIva } = calcularTotales(b.lineas);
  return {
    base: totalSinIva,
    iva: Math.round((totalConIva - totalSinIva) * 100) / 100,
    total: totalConIva,
  };
}

/** Mismas reglas que PresupuestoForm: al menos una línea y cada una con referencia, designación y tipo de servicio. */
export function validarBorrador(b: BorradorMovil): string | null {
  if (b.lineas.length === 0) return 'Añade al menos una partida';
  return validarLineas(b.lineas);
}

type Banco = {
  titular?: string | null;
  nombre?: string | null;
  iban?: string | null;
  bic?: string | null;
};

/** Fila nueva de `presupuestos` en Borrador: validez emisión + 15 días, formato rápido, sin firma ni Documenso. */
export function construirNuevoPresupuesto(
  b: BorradorMovil,
  hoy: string,
  banco: Banco = {},
): NuevoPresupuesto {
  return {
    numero: null,
    visita_id: b.cliente.visitaId,
    pais: b.cliente.pais,
    titulo: b.titulo.trim() || null,
    cliente_nombre: b.cliente.nombre || null,
    cliente_dir: b.cliente.direccion || null,
    cliente_dir_extra: b.cliente.direccionExtra || null,
    cliente_email: b.cliente.email || null,
    cliente_tel: b.cliente.telefono || null,
    idioma: b.cliente.idioma,
    fecha_emision: hoy,
    fecha_validez: sumarDiasIso(hoy, 15),
    tipo_iva: b.tipoIva,
    tipo: 'normal',
    formato: 'rapido',
    portada_foto_url: null,
    presupuesto_origen_id: null,
    avenant_de_id: null,
    banco_titular: banco.titular || null,
    banco_nombre: banco.nombre || null,
    banco_iban: banco.iban || null,
    banco_bic: banco.bic || null,
    lineas: recalcular(b.lineas, b.tipoIva),
    plan_pago: [],
    terminos_condiciones: null,
    condiciones_pago: null,
    nota: null,
    estado: 'Borrador',
    firmado: false,
    firma_nombre: null,
    firma_fecha: null,
    firma_base64: null,
    firma_metodo: 'manual',
    documenso_envelope_id: null,
    documenso_signing_url: null,
    documenso_estado: null,
    documenso_pdf_firmado_path: null,
  };
}

// ---- Buscador de clientes ----------------------------------------------------------------------

export function normalizarTexto(t: string): string {
  return t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

/** Nombre, email, zona, dirección de cualquiera de sus visitas o teléfono (por dígitos, últimos 9). */
export function filtrarClientes(clientes: Cliente[], consulta: string): Cliente[] {
  const q = normalizarTexto(consulta);
  if (!q) return clientes;
  const digitos = consulta.replace(/\D/g, '');
  const palabras = q.split(/\s+/).filter(Boolean);
  return clientes.filter((c) => {
    // Tecleado en nacional («06 87…», el 0 no está en el núcleo) o con prefijo («+33 6 87…»).
    if (digitos.length >= 3) {
      const tel = c.telefono ?? '';
      const sinCero = digitos.replace(/^0+/, '');
      if (sinCero && normalizarTelefono(tel).includes(sinCero.slice(-9))) return true;
      if (tel.replace(/\D/g, '').includes(digitos)) return true;
    }
    const texto = normalizarTexto(
      [
        c.nombre,
        c.apellidos,
        c.email,
        c.zona,
        ...c.visitas.flatMap((v) => [v.direccion, v.direccion_extra]),
      ]
        .filter(Boolean)
        .join(' '),
    );
    return palabras.every((p) => texto.includes(p));
  });
}

/** Pendiente de cobro por cliente (clave = últimos 9 dígitos del teléfono), con el mismo cálculo que la ficha. */
export function pendientePorTelefono(
  facturas: Pick<Factura, 'cliente_tel' | 'estado_cobro' | 'tipo' | 'lineas' | 'monto_pagado'>[],
): Map<string, number> {
  const grupos = new Map<string, typeof facturas>();
  for (const f of facturas) {
    const tel = f.cliente_tel ? normalizarTelefono(f.cliente_tel) : '';
    if (!tel) continue;
    grupos.set(tel, [...(grupos.get(tel) ?? []), f]);
  }
  const res = new Map<string, number>();
  for (const [tel, fs] of grupos) {
    const { pendiente } = resumenObra({ presupuestos: [], facturas: fs, visitas: [] });
    if (pendiente > 0.01) res.set(tel, pendiente);
  }
  return res;
}

// ---- Llamar y WhatsApp -------------------------------------------------------------------------

export function urlLlamada(telefono: string | null | undefined): string | null {
  const limpio = (telefono ?? '').replace(/[^\d+]/g, '');
  return limpio.replace(/\D/g, '').length >= 9 ? `tel:${limpio}` : null;
}

/** wa.me necesita el prefijo del país; un número sin prefijo nunca se adivina (regla de teléfonos). */
export function urlWhatsapp(telefono: string | null | undefined): string | null {
  const info = nucleoTelefono(telefono);
  if (info) return `https://wa.me/${info.pais === 'FR' ? '33' : '34'}${info.nucleo}`;
  if (esTelefonoOtroPais(telefono)) return `https://wa.me/${(telefono ?? '').replace(/\D/g, '')}`;
  return null;
}

export function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] ?? '') + (partes[1]?.[0] ?? '')).toUpperCase() || '·';
}
