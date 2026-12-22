import { calcularTotales, calcularTotalesRango } from '../finanzas/lineas';
import { porcentajeIva } from '../finanzas/iva';
import type { Presupuesto } from '../finanzas/presupuestos/types';
import { normalizarTelefono, type Cliente } from '../clientes/types';
import { normalizarTexto } from './presupuestoMovil';

// Lógica pura de la lista y la ficha de presupuestos del móvil (2026-12-22).

export const FILTROS_PRESUPUESTO = [
  'Todos',
  'Borrador',
  'Pendiente',
  'Aceptado',
  'Rechazado',
] as const;
export type FiltroPresupuesto = (typeof FILTROS_PRESUPUESTO)[number];

/** Por número, cliente, título, dirección, email o teléfono; el más reciente primero. */
export function filtrarPresupuestos(
  presupuestos: Presupuesto[],
  consulta: string,
  estado: FiltroPresupuesto,
): Presupuesto[] {
  const palabras = normalizarTexto(consulta).split(/\s+/).filter(Boolean);
  const digitos = consulta.replace(/\D/g, '').replace(/^0+/, '');
  // Solo se busca como teléfono si se han tecleado cifras y separadores («06 87…»), no «P-2026-0144».
  const esTelefono = digitos.length >= 3 && /^[\d\s+().-]+$/.test(consulta.trim());
  return presupuestos
    .filter((p) => estado === 'Todos' || p.estado === estado)
    .filter((p) => {
      if (palabras.length === 0) return true;
      if (
        esTelefono &&
        p.cliente_tel &&
        normalizarTelefono(p.cliente_tel).includes(digitos.slice(-9))
      )
        return true;
      const texto = normalizarTexto(
        [p.numero, p.cliente_nombre, p.titulo, p.cliente_dir, p.cliente_dir_extra, p.cliente_email]
          .filter(Boolean)
          .join(' '),
      );
      return palabras.every((x) => texto.includes(x));
    })
    .sort(
      (a, b) =>
        (b.fecha_emision ?? '').localeCompare(a.fecha_emision ?? '') ||
        (b.created_at ?? '').localeCompare(a.created_at ?? ''),
    );
}

/** Cliente del presupuesto: por su visita y, si no tiene, por teléfono o email. */
export function clienteDePresupuesto(
  p: Pick<Presupuesto, 'visita_id' | 'cliente_tel' | 'cliente_email'>,
  clientes: Cliente[],
): Cliente | null {
  const porVisita =
    p.visita_id && clientes.find((c) => c.visitas.some((v) => v.id === p.visita_id));
  if (porVisita) return porVisita;
  const tel = p.cliente_tel ? normalizarTelefono(p.cliente_tel) : '';
  const porTelefono =
    tel && clientes.find((c) => c.telefono && normalizarTelefono(c.telefono) === tel);
  if (porTelefono) return porTelefono;
  const email = p.cliente_email?.trim().toLowerCase();
  return (email && clientes.find((c) => c.email?.trim().toLowerCase() === email)) || null;
}

/** Totales del documento; `totalMax` solo en los orientativos con rango de precios. */
export function resumenImportes(p: Pick<Presupuesto, 'lineas' | 'tipo' | 'tipo_iva'>): {
  base: number;
  iva: number;
  total: number;
  totalMax: number | null;
} {
  const lineas = p.lineas ?? [];
  const { totalSinIva, totalConIva } = calcularTotales(lineas);
  const max =
    p.tipo === 'orientativo'
      ? calcularTotalesRango(lineas, porcentajeIva(p.tipo_iva)).totalConIvaMax
      : null;
  return {
    base: totalSinIva,
    iva: Math.round((totalConIva - totalSinIva) * 100) / 100,
    total: totalConIva,
    totalMax: max !== null && max - totalConIva > 0.01 ? max : null,
  };
}

/** Texto que acompaña al PDF al compartirlo con el cliente, en el idioma del documento. Nunca lleva
 * notas internas ni importes: eso va en el PDF. */
export function textoCompartir(
  p: Pick<Presupuesto, 'idioma' | 'numero' | 'titulo' | 'cliente_nombre'>,
): string {
  const nombre = p.cliente_nombre?.trim();
  const titulo = p.titulo?.trim();
  if (p.idioma === 'Français') {
    return `Bonjour${nombre ? ` ${nombre}` : ''},\n\nVoici votre devis${p.numero ? ` ${p.numero}` : ''}${titulo ? ` (${titulo})` : ''}. Nous restons à votre disposition pour toute question.\n\nReformas Ordoñez`;
  }
  return `Hola${nombre ? ` ${nombre}` : ''}:\n\nAquí tiene su presupuesto${p.numero ? ` ${p.numero}` : ''}${titulo ? ` (${titulo})` : ''}. Quedamos a su disposición para cualquier duda.\n\nReformas Ordoñez`;
}

/** Copia para ver sin cobertura: sin lo que pesa y no se enseña en el móvil. */
export function aligerar(p: Presupuesto): Presupuesto {
  return {
    ...p,
    firma_base64: null,
    terminos_condiciones: null,
    condiciones_pago: null,
    traduccion: null,
    portada_foto_url: null,
  };
}
