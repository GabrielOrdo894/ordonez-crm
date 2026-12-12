import { formatearPrecio } from '../lineas';
import { fechaCorta } from '../../../lib/fechas';
import type { Linea } from '../lineas';
import type { PlazoPago, Presupuesto, SnapshotVersion, VersionPresupuesto } from './types';

// Versiones de presupuesto (2026-12-12, plan aprobado por Gabriel). Lógica pura: qué se congela en cada versión,
// cuándo un cambio pide versión nueva, qué cambió entre dos versiones, la etiqueta siguiente y los avisos que se
// enseñan antes de tocar una versión. La fila de `presupuestos` es la versión en curso; las demás viven en
// `presupuesto_versiones`.

/** La fecha prevista de cobro de cada plazo es un dato interno (aviso de la campana): no forma parte de lo que
 * firma el cliente ni obliga a regenerar el enlace de firma. */
export function planSinFechas(plan: PlazoPago[] | null | undefined) {
  return (plan ?? []).map(({ concepto, porcentaje, importe }) => ({ concepto, porcentaje, importe }));
}

type ConSnapshot = Pick<
  Presupuesto,
  | 'lineas'
  | 'plan_pago'
  | 'nota'
  | 'formato'
  | 'titulo'
  | 'tipo_iva'
  | 'terminos_condiciones'
  | 'condiciones_pago'
  | 'portada_foto_url'
  | 'fecha_emision'
  | 'fecha_validez'
> & { traduccion?: Presupuesto['traduccion'] };

/** Contenido que se congela en una versión. */
export function snapshotDe(p: ConSnapshot): SnapshotVersion {
  return {
    lineas: p.lineas ?? [],
    plan_pago: p.plan_pago ?? [],
    nota: p.nota || null,
    traduccion: p.traduccion ?? null,
    formato: p.formato,
    titulo: p.titulo || null,
    tipo_iva: p.tipo_iva,
    terminos_condiciones: p.terminos_condiciones || null,
    condiciones_pago: p.condiciones_pago ?? null,
    portada_foto_url: p.portada_foto_url || null,
    fecha_emision: p.fecha_emision,
    fecha_validez: p.fecha_validez,
  };
}

/** Presupuesto combinado con el contenido de una versión, para la vista previa y el PDF de esa versión. */
export function presupuestoConVersion(p: Presupuesto, v: SnapshotVersion): Presupuesto {
  return { ...p, ...snapshotDe(v) };
}

// JSON con las claves ordenadas: jsonb no conserva el orden de las claves y el formulario sí.
function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(',')}]`;
  if (valor && typeof valor === 'object') {
    const obj = valor as Record<string, unknown>;
    return `{${Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonico(obj[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(valor ?? null);
}

type Comparable = Pick<
  Presupuesto,
  'lineas' | 'plan_pago' | 'nota' | 'titulo' | 'tipo_iva' | 'terminos_condiciones' | 'condiciones_pago'
>;

/** ¿Cambió lo que ve o firma el cliente? Líneas, IVA, plan de pago (sin fechas previstas), nota, título, T&C y
 * condiciones de pago. Mismo criterio que la función SQL presupuesto_difiere_de_version. */
export function difiereDeSnapshot(a: Comparable, b: Comparable): boolean {
  const clave = (x: Comparable) =>
    canonico([
      x.lineas ?? [],
      x.tipo_iva ?? '',
      planSinFechas(x.plan_pago),
      x.nota || '',
      x.titulo || '',
      x.terminos_condiciones || '',
      x.condiciones_pago ?? null,
    ]);
  return clave(a) !== clave(b);
}

const importesLinea = (l: Linea) =>
  canonico([l.referencia ?? '', Number(l.cantidad), Number(l.precio_unit), l.precio_unit_max ?? null, !!l.es_incluido]);

/** ¿Cambian los importes? Cantidades, precios, líneas añadidas o quitadas, IVA o reparto del plan de pago. */
export function cambiaImportes(
  a: Pick<Presupuesto, 'lineas' | 'tipo_iva' | 'plan_pago'>,
  b: Pick<Presupuesto, 'lineas' | 'tipo_iva' | 'plan_pago'>,
): boolean {
  const la = a.lineas ?? [];
  const lb = b.lineas ?? [];
  if (la.length !== lb.length || (a.tipo_iva ?? '') !== (b.tipo_iva ?? '')) return true;
  if (la.some((l, i) => importesLinea(l) !== importesLinea(lb[i]))) return true;
  const pa = planSinFechas(a.plan_pago).map((p) => p.porcentaje);
  const pb = planSinFechas(b.plan_pago).map((p) => p.porcentaje);
  return canonico(pa) !== canonico(pb);
}

/** Solo se añaden líneas: las de antes siguen con sus importes y hay alguna más (caso de avenant). */
export function esSoloAnadido(
  antes: Pick<Presupuesto, 'lineas' | 'tipo_iva'>,
  despues: Pick<Presupuesto, 'lineas' | 'tipo_iva'>,
): boolean {
  const la = antes.lineas ?? [];
  const lb = despues.lineas ?? [];
  if (lb.length <= la.length || (antes.tipo_iva ?? '') !== (despues.tipo_iva ?? '')) return false;
  const restantes = lb.map(importesLinea);
  return la.every((l) => {
    const i = restantes.indexOf(importesLinea(l));
    if (i === -1) return false;
    restantes.splice(i, 1);
    return true;
  });
}

export type CambioVersion = { ref: string; partida: string; antes: string; ahora: string };

const importeTexto = (l: Linea | undefined) =>
  !l ? '—' : l.es_incluido ? 'Incluido' : formatearPrecio(Number(l.total_sin_iva) || 0);

/** Qué cambió entre dos versiones, línea a línea por referencia (importes sin IVA). */
export function diffVersiones(
  antes: Pick<Presupuesto, 'lineas'>,
  despues: Pick<Presupuesto, 'lineas'>,
): CambioVersion[] {
  const la = antes.lineas ?? [];
  const lb = despues.lineas ?? [];
  const clave = (l: Linea, i: number) => l.referencia || `#${i + 1}`;
  const mapaA = new Map(la.map((l, i) => [clave(l, i), l]));
  const mapaB = new Map(lb.map((l, i) => [clave(l, i), l]));
  const cambios: CambioVersion[] = [];
  lb.forEach((l, i) => {
    const ref = clave(l, i);
    const previa = mapaA.get(ref);
    if (!previa) {
      cambios.push({ ref, partida: l.designacion, antes: '—', ahora: importeTexto(l) });
    } else if (importeTexto(previa) !== importeTexto(l) || Number(previa.cantidad) !== Number(l.cantidad)) {
      cambios.push({ ref, partida: l.designacion, antes: importeTexto(previa), ahora: importeTexto(l) });
    }
  });
  la.forEach((l, i) => {
    const ref = clave(l, i);
    if (!mapaB.has(ref)) cambios.push({ ref, partida: l.designacion, antes: importeTexto(l), ahora: '—' });
  });
  return cambios;
}

function partesEtiqueta(etiqueta: string): [number, number] | null {
  const m = /^V(\d+)(?:\.(\d+))?$/.exec(etiqueta.trim());
  return m ? [Number(m[1]), m[2] ? Number(m[2]) : 0] : null;
}

/** Etiqueta propuesta para la versión siguiente: V3 tras V2.1 o, si es un ajuste menor, V2.2 tras V2.1 (y V2.1
 * tras V2). */
export function siguienteEtiqueta(etiquetas: string[], ajusteMenor = false): string {
  const partes = etiquetas.map(partesEtiqueta).filter((x): x is [number, number] => !!x);
  if (partes.length === 0) return 'V1';
  const mayor = Math.max(...partes.map(([m]) => m));
  if (!ajusteMenor) return `V${mayor + 1}`;
  const menor = Math.max(...partes.filter(([m]) => m === mayor).map(([, n]) => n));
  return `V${mayor}.${menor + 1}`;
}

// ---------- Lista de versiones (chips) ----------

export type EtiquetaChip = 'en_curso' | 'aceptada' | 'propuesta' | 'reconstruida' | 'solo_resumen';

export const TEXTO_CHIP: Record<EtiquetaChip, string> = {
  en_curso: 'En curso',
  aceptada: 'Aceptada',
  propuesta: 'Propuesta',
  reconstruida: 'Reconstruida',
  solo_resumen: 'Solo resumen',
};

/** Entrada del registro del presupuesto (lo que hace falta de ella aquí). */
export type EntradaVersionRegistro = {
  id: string;
  tipo: string;
  fecha: string;
  titulo: string;
  created_at: string;
  datos: { version?: number; version_id?: string; etiqueta?: string; total_ttc?: number; cambios?: CambioVersion[] } | null;
};

export type ItemVersion = {
  clave: string;
  etiqueta: string;
  fecha: string;
  total_ttc: number | null;
  chips: EtiquetaChip[];
  version: VersionPresupuesto | null;
  resumen: EntradaVersionRegistro | null;
};

/** La versión es una propuesta: posterior a la aceptada y todavía sin aceptar. */
export function esPropuesta(
  v: Pick<VersionPresupuesto, 'id' | 'orden'>,
  p: Pick<Presupuesto, 'estado' | 'version_aceptada_id'>,
  versiones: Pick<VersionPresupuesto, 'id' | 'orden'>[],
): boolean {
  if (p.estado !== 'Aceptado' || !p.version_aceptada_id || v.id === p.version_aceptada_id) return false;
  const aceptada = versiones.find((x) => x.id === p.version_aceptada_id);
  return !!aceptada && v.orden > aceptada.orden;
}

/** Versiones guardadas + versiones del registro antiguas sin contenido («solo resumen»), por fecha. */
export function listarVersiones(
  p: Pick<Presupuesto, 'estado' | 'version_id' | 'version_aceptada_id'>,
  versiones: VersionPresupuesto[],
  registro: EntradaVersionRegistro[],
): ItemVersion[] {
  const orden = new Map<string, number>(versiones.map((v) => [v.id, v.orden]));
  const items: ItemVersion[] = versiones.map((v) => {
    const chips: EtiquetaChip[] = [];
    if (v.id === p.version_id) chips.push('en_curso');
    if (v.id === p.version_aceptada_id) chips.push('aceptada');
    if (esPropuesta(v, p, versiones)) chips.push('propuesta');
    if (v.origen === 'reconstruida') chips.push('reconstruida');
    return {
      clave: v.id,
      etiqueta: v.etiqueta,
      fecha: v.fecha_emision ?? v.created_at.slice(0, 10),
      total_ttc: Number(v.total_ttc),
      chips,
      version: v,
      resumen: null,
    };
  });
  const etiquetas = new Set(versiones.map((v) => v.etiqueta));
  registro
    .filter((e) => e.tipo === 'version' && !e.datos?.version_id && e.datos?.total_ttc != null)
    .forEach((e) => {
      const etiqueta = e.datos?.etiqueta ?? (e.datos?.version != null ? `V${e.datos.version}` : e.titulo);
      if (etiquetas.has(etiqueta)) return;
      etiquetas.add(etiqueta);
      items.push({
        clave: e.id,
        etiqueta,
        fecha: e.fecha,
        total_ttc: e.datos?.total_ttc ?? null,
        chips: ['solo_resumen'],
        version: null,
        resumen: e,
      });
    });
  return items.sort(
    (a, b) => a.fecha.localeCompare(b.fecha) || (orden.get(a.clave) ?? -1) - (orden.get(b.clave) ?? -1),
  );
}

// ---------- Avisos ----------

export type NivelAviso = 'bloqueo' | 'aviso' | 'sugerencia' | 'info';
export type AvisoVersion = { nivel: NivelAviso; texto: string };

export type FacturaDelPresupuesto = { tipo: string; numero: string | null };

export type ContextoAviso = {
  presupuesto: Pick<Presupuesto, 'estado' | 'firmado' | 'firma_fecha' | 'firma_metodo' | 'version_id' | 'version_aceptada_id'>;
  versiones: Pick<VersionPresupuesto, 'id' | 'etiqueta' | 'total_ttc' | 'orden'>[];
  /** Facturas vivas del presupuesto (sin las de la papelera). */
  facturas: FacturaDelPresupuesto[];
  /** Qué se va a hacer: editar la versión en curso, editar o crear una propuesta, o volver a una versión. */
  accion: 'editar_vigente' | 'editar_propuesta' | 'restaurar' | 'aceptar_propuesta';
  /** Versión sobre la que se actúa (la restaurada, la propuesta…). */
  version?: Pick<VersionPresupuesto, 'etiqueta'> | null;
  /** Etiqueta con la que se guardará la propuesta nueva. */
  etiquetaPropuesta?: string;
  cambiaImportes?: boolean;
  soloAnadido?: boolean;
  /** Fecha de aceptación (evento de firma o de «Marcado como Aceptado»), si la hay. */
  fechaAceptacion?: string | null;
  /** La fila viva tiene cambios que no están en ninguna versión (al restaurar se congelan antes). */
  hayCambiosSinVersion?: boolean;
};

/** Avisos antes de tocar una versión. El bloqueo impide la acción; el resto se enseña en el diálogo. */
export function avisoVersion(c: ContextoAviso): AvisoVersion[] {
  const avisos: AvisoVersion[] = [];
  const p = c.presupuesto;
  const finales = c.facturas.filter((f) => f.tipo === 'normal');
  const acomptes = c.facturas.filter((f) => f.tipo === 'acompte');
  const aceptado = p.estado === 'Aceptado';
  const toca =
    c.accion === 'restaurar' || c.accion === 'aceptar_propuesta' || c.accion === 'editar_propuesta' || !!c.cambiaImportes;

  if (finales.length > 0 && toca) {
    avisos.push({
      nivel: 'bloqueo',
      texto: `Ya existe la factura final ${finales.map((f) => f.numero ?? '').join(', ')} de este presupuesto: no se pueden cambiar sus importes ni aceptar otra versión. Si hay que corregir algo, se hace con una factura rectificativa.`,
    });
    return avisos;
  }

  if (c.accion === 'restaurar') {
    if (aceptado) {
      avisos.push({
        nivel: 'bloqueo',
        texto: 'El presupuesto ya está aceptado: no se puede volver a otra versión. Guarda los cambios como una versión nueva (propuesta).',
      });
      return avisos;
    }
    avisos.push({
      nivel: 'info',
      texto: `La ${c.version?.etiqueta ?? 'versión'} pasa a ser la versión en curso, con fecha de hoy y 15 días de validez.${c.hayCambiosSinVersion ? ' Los cambios que todavía no tienen versión se guardan antes como una versión nueva.' : ''} Se genera un enlace de firma nuevo y el actual queda cancelado: envía el nuevo al cliente.`,
    });
    return avisos;
  }

  const aceptada = c.versiones.find((v) => v.id === p.version_aceptada_id);
  if (aceptado && (c.accion !== 'editar_vigente' || c.cambiaImportes)) {
    const cuando = c.fechaAceptacion ? ` el ${fechaCorta(c.fechaAceptacion.slice(0, 10))}` : '';
    const firma = p.firmado && p.firma_metodo === 'documenso' ? ', firmada por Documenso' : '';
    const importe = aceptada ? ` (${formatearPrecio(Number(aceptada.total_ttc))} TTC)` : '';
    const destino =
      c.accion === 'aceptar_propuesta'
        ? `Si la marcas como aceptada, la ${c.version?.etiqueta ?? 'propuesta'} sustituye a la ${aceptada?.etiqueta ?? 'aceptada'} y la obra pasa a salir de ella.`
        : `Lo que cambies aquí se guarda en la ${c.etiquetaPropuesta ?? c.version?.etiqueta ?? 'versión nueva'} como propuesta: no cambia nada de lo aceptado hasta que el cliente la acepte (firmándola o marcándola a mano).`;
    let texto = `${c.accion === 'editar_vigente' ? 'Los importes de la versión aceptada no se cambian.' : 'Esta no es la versión con la que se está trabajando.'} El cliente aceptó la ${aceptada?.etiqueta ?? 'versión anterior'}${importe}${cuando}${firma}. La obra, los acomptes y la factura final salen de esa versión. ${destino}`;
    if (acomptes.length > 0) {
      texto += ` Ya está facturado ${acomptes.length === 1 ? 'el acompte' : 'los acomptes'} ${acomptes.map((f) => f.numero ?? '').join(', ')}: se ${acomptes.length === 1 ? 'descontará' : 'descontarán'} en la factura final.`;
    }
    avisos.push({ nivel: 'aviso', texto });
  }

  if (aceptado && c.soloAnadido) {
    avisos.push({
      nivel: 'sugerencia',
      texto: 'Solo se añaden trabajos: lo normal es hacer un avenant (se firma aparte y suma a la obra) en vez de una versión nueva. Créalo desde el menú del presupuesto.',
    });
  }
  return avisos;
}
