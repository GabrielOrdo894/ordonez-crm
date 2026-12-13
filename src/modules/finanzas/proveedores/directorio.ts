import { GRUPOS_CATEGORIA } from '../gastos/categorias';
import type { Proveedor } from './types';

// Directorio de proveedores (diseño «Proveedores · propuesta 2», elegido por Gabriel el 12/12). No
// hay campo «oficio» en la base: las secciones salen de la cuenta contable habitual del proveedor
// (los mismos grupos que el selector de cuentas de Gastos).

export const SIN_CUENTA = 'sin-cuenta';

/** Id del grupo de GRUPOS_CATEGORIA al que pertenece una cuenta, o SIN_CUENTA. */
export function grupoDeCuenta(cuenta: string | null | undefined): string {
  if (!cuenta) return SIN_CUENTA;
  return GRUPOS_CATEGORIA.find((g) => g.cuentas.includes(cuenta))?.id ?? SIN_CUENTA;
}

export type GastoResumen = {
  proveedor_id: string | null;
  fecha: string | null;
  importe_base: number | null;
  importe_iva: number | null;
};

export type ResumenProveedor = { total: number; cantidad: number; ultimo: string | null };

/** Gasto con IVA del año, número de gastos del año y fecha del último gasto (de cualquier año). */
export function resumenGastosPorProveedor(gastos: GastoResumen[], anio: string): Map<string, ResumenProveedor> {
  const m = new Map<string, ResumenProveedor>();
  for (const g of gastos) {
    if (!g.proveedor_id) continue;
    const r = m.get(g.proveedor_id) ?? { total: 0, cantidad: 0, ultimo: null };
    if (g.fecha?.startsWith(anio)) {
      r.total = Math.round((r.total + (g.importe_base ?? 0) + (g.importe_iva ?? 0)) * 100) / 100;
      r.cantidad += 1;
    }
    if (g.fecha && (!r.ultimo || g.fecha > r.ultimo)) r.ultimo = g.fecha;
    m.set(g.proveedor_id, r);
  }
  return m;
}

/** Datos de la ficha que faltan (identificador fiscal, nº TVA si es de Francia, email). */
export function datosQueFaltan(p: Pick<Proveedor, 'pais' | 'identificador' | 'identificador_extra' | 'email'>): string[] {
  const falta: string[] = [];
  if (!p.identificador) falta.push(p.pais === 'Francia' ? 'SIRET' : 'CIF');
  if (p.pais === 'Francia' && !p.identificador_extra) falta.push('nº TVA');
  if (!p.email) falta.push('email');
  return falta;
}

/** Dos iniciales del nombre, sin la forma jurídica. */
export function inicialesProveedor(nombre: string | null): string {
  const palabras = (nombre ?? '')
    .replace(/\b(S\.?L\.?U?|S\.?A\.?|SARL|SASU?|EURL|SCI|de|la|del|des|du|le|les|et|y)\b\.?/gi, ' ')
    .split(/\s+/)
    .filter((w) => /[\p{L}\p{N}]/u.test(w));
  return palabras
    .slice(0, 2)
    .map((w) => w.match(/[\p{L}\p{N}]/u)?.[0] ?? '')
    .join('')
    .toUpperCase() || '?';
}

/** Teléfono en dígitos para tel: y wa.me (con prefijo internacional si lo lleva). */
export function digitosTelefono(telefono: string | null): string {
  return (telefono ?? '').replace(/[^\d]/g, '');
}
