import { calcularTotales } from '../finanzas/lineas';
import type { Linea } from '../finanzas/lineas';

// Ficha de cliente «por obra» (propuesta 8 elegida por Gabriel el 2026-12-12). No hay tabla de obras:
// la obra se deduce de los vínculos que ya existen entre filas, sin migraciones:
//   - presupuesto → visita (visita_id), → orientativo del que sale (presupuesto_origen_id), → original
//     del que es avenant (avenant_de_id)
//   - factura → presupuesto, → visita, → factura original (rectificativa)
//   - planning (proyectos) → visita / presupuesto; visita de seguimiento → planning (visitas.proyecto_id)
//   - ficha de galería → su ancla (presupuesto, factura, planning o visita, en ese orden)
// Lo que queda suelto sin ningún documento (p. ej. la visita de revisión de final de obra que hace
// Ricardo, sin presupuesto ni factura) se une por dirección a la obra con documentos de la misma
// dirección. Dos obras con documentos propios nunca se funden por compartir dirección (baño y cocina
// en la misma casa son dos obras).

export type VisitaObra = {
  id: string;
  created_at?: string | null;
  fecha_visita: string | null;
  direccion: string | null;
  tipo: string | null;
  estado: string | null;
  proyecto_id?: string | null;
};

export type PresupuestoObra = {
  id: string;
  numero: string | null;
  titulo?: string | null;
  visita_id: string | null;
  presupuesto_origen_id?: string | null;
  avenant_de_id?: string | null;
  cliente_dir?: string | null;
  fecha_emision: string | null;
  estado: string;
  tipo: string | null;
  lineas: Linea[];
};

export type FacturaObra = {
  id: string;
  numero: string | null;
  titulo?: string | null;
  tipo?: string | null;
  presupuesto_id: string | null;
  visita_id: string | null;
  factura_original_id?: string | null;
  cliente_dir?: string | null;
  fecha_factura: string | null;
  estado_cobro: string;
  monto_pagado: number | null;
  lineas: Linea[];
};

export type ProyectoObra = {
  id: string;
  visita_id: string | null;
  presupuesto_id: string | null;
  nombre_obra: string;
  fecha_inicio: string | null;
};

export type GaleriaObra = {
  id: string;
  visita_id: string | null;
  proyecto_id: string | null;
  presupuesto_id: string | null;
  factura_id: string | null;
};

export type ObraCliente<V, P, F, R, G> = {
  clave: string;
  titulo: string;
  direccion: string | null;
  fechaInicio: string | null;
  fechaUltima: string | null;
  visitas: V[];
  presupuestos: P[];
  facturas: F[];
  proyectos: R[];
  galerias: G[];
};

// Clave de comparación de una dirección: la calle con su número (lo que va antes del código postal
// o, si no lo hay, de la primera coma), sin acentos, mayúsculas ni signos. Así «14 Rue des Mimosas,
// 64700 Hendaye, France» (Google Maps, visitas) y «14 rue des mimosas 64700 Hendaye» (presupuesto)
// cruzan. Sin calle reconocible devuelve null y no se usa para agrupar.
export function claveDireccion(direccion: string | null | undefined): string | null {
  if (!direccion) return null;
  const texto = direccion
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
  const cp = /\b\d{5}\b/.exec(texto);
  const calle = (cp ? texto.slice(0, cp.index) : texto.split(',')[0])
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return calle || null;
}

export function agruparObrasCliente<
  V extends VisitaObra,
  P extends PresupuestoObra,
  F extends FacturaObra,
  R extends ProyectoObra,
  G extends GaleriaObra,
>(datos: { visitas: V[]; presupuestos: P[]; facturas: F[]; proyectos: R[]; galerias: G[] }): ObraCliente<V, P, F, R, G>[] {
  const padre = new Map<string, string>();
  const raiz = (k: string): string => {
    let r = k;
    while (padre.get(r) !== r) r = padre.get(r)!;
    let x = k;
    while (padre.get(x) !== r) {
      const siguiente = padre.get(x)!;
      padre.set(x, r);
      x = siguiente;
    }
    return r;
  };
  // La raíz es siempre la clave menor: la clave de la obra no depende del orden de los datos.
  const unir = (a: string, b: string) => {
    if (!padre.has(a) || !padre.has(b)) return;
    const ra = raiz(a);
    const rb = raiz(b);
    if (ra === rb) return;
    if (ra < rb) padre.set(rb, ra);
    else padre.set(ra, rb);
  };

  const visitaPorNodo = new Map<string, V>();
  const presupuestoPorNodo = new Map<string, P>();
  const facturaPorNodo = new Map<string, F>();
  const proyectoPorNodo = new Map<string, R>();
  const galeriaPorNodo = new Map<string, G>();
  for (const v of datos.visitas) visitaPorNodo.set(`v:${v.id}`, v);
  for (const p of datos.presupuestos) presupuestoPorNodo.set(`p:${p.id}`, p);
  for (const f of datos.facturas) facturaPorNodo.set(`f:${f.id}`, f);
  for (const r of datos.proyectos) proyectoPorNodo.set(`r:${r.id}`, r);
  for (const g of datos.galerias) galeriaPorNodo.set(`g:${g.id}`, g);
  for (const mapa of [visitaPorNodo, presupuestoPorNodo, facturaPorNodo, proyectoPorNodo, galeriaPorNodo]) {
    for (const nodo of mapa.keys()) padre.set(nodo, nodo);
  }

  for (const p of datos.presupuestos) {
    if (p.visita_id) unir(`p:${p.id}`, `v:${p.visita_id}`);
    if (p.presupuesto_origen_id) unir(`p:${p.id}`, `p:${p.presupuesto_origen_id}`);
    if (p.avenant_de_id) unir(`p:${p.id}`, `p:${p.avenant_de_id}`);
  }
  for (const f of datos.facturas) {
    if (f.presupuesto_id) unir(`f:${f.id}`, `p:${f.presupuesto_id}`);
    if (f.visita_id) unir(`f:${f.id}`, `v:${f.visita_id}`);
    if (f.factura_original_id) unir(`f:${f.id}`, `f:${f.factura_original_id}`);
  }
  for (const r of datos.proyectos) {
    if (r.visita_id) unir(`r:${r.id}`, `v:${r.visita_id}`);
    if (r.presupuesto_id) unir(`r:${r.id}`, `p:${r.presupuesto_id}`);
  }
  for (const v of datos.visitas) {
    if (v.proyecto_id) unir(`v:${v.id}`, `r:${v.proyecto_id}`);
  }
  for (const g of datos.galerias) {
    const ancla = g.presupuesto_id
      ? `p:${g.presupuesto_id}`
      : g.factura_id
        ? `f:${g.factura_id}`
        : g.proyecto_id
          ? `r:${g.proyecto_id}`
          : g.visita_id
            ? `v:${g.visita_id}`
            : null;
    if (ancla) unir(`g:${g.id}`, ancla);
  }

  const fechaDe = (nodo: string): string | null => {
    const v = visitaPorNodo.get(nodo);
    if (v) return v.fecha_visita ?? v.created_at?.slice(0, 10) ?? null;
    const p = presupuestoPorNodo.get(nodo);
    if (p) return p.fecha_emision;
    const f = facturaPorNodo.get(nodo);
    if (f) return f.fecha_factura;
    const r = proyectoPorNodo.get(nodo);
    if (r) return r.fecha_inicio;
    return null;
  };
  const direccionDe = (nodo: string): string | null =>
    visitaPorNodo.get(nodo)?.direccion ??
    presupuestoPorNodo.get(nodo)?.cliente_dir ??
    facturaPorNodo.get(nodo)?.cliente_dir ??
    null;

  type Componente = { raiz: string; nodos: string[]; conDocumentos: boolean; inicio: string | null; claves: Set<string> };
  const componentes = (): Componente[] => {
    const grupos = new Map<string, string[]>();
    for (const nodo of padre.keys()) {
      const r = raiz(nodo);
      const g = grupos.get(r);
      if (g) g.push(nodo);
      else grupos.set(r, [nodo]);
    }
    return Array.from(grupos.entries()).map(([r, nodos]) => {
      const fechas = nodos.map(fechaDe).filter((f): f is string => !!f).sort();
      const claves = new Set(nodos.map((n) => claveDireccion(direccionDe(n))).filter((c): c is string => !!c));
      return {
        raiz: r,
        nodos,
        conDocumentos: nodos.some((n) => n.startsWith('p:') || n.startsWith('f:') || n.startsWith('r:')),
        inicio: fechas[0] ?? null,
        claves,
      };
    });
  };

  // Lo suelto sin documentos va a la obra con documentos de la misma dirección: la que empezó más
  // recientemente antes de esa visita (una revisión es posterior a la obra) o, si todas son
  // posteriores, la primera.
  const iniciales = componentes();
  const conDocumentos = iniciales.filter((c) => c.conDocumentos);
  const sueltos = iniciales.filter((c) => !c.conDocumentos);
  const sinObra: Componente[] = [];
  for (const suelto of sueltos) {
    const candidatas = conDocumentos.filter((c) => [...suelto.claves].some((k) => c.claves.has(k)));
    if (candidatas.length === 0) {
      sinObra.push(suelto);
      continue;
    }
    const anteriores = candidatas.filter((c) => !suelto.inicio || !c.inicio || c.inicio <= suelto.inicio);
    const elegida = anteriores.length
      ? anteriores.reduce((a, b) => ((b.inicio ?? '') > (a.inicio ?? '') ? b : a))
      : candidatas.reduce((a, b) => ((b.inicio ?? '') < (a.inicio ?? '') ? b : a));
    unir(suelto.raiz, elegida.raiz);
  }
  // Visitas sueltas de una misma dirección sin ningún documento: una sola obra.
  const primeraPorClave = new Map<string, string>();
  for (const suelto of sinObra) {
    for (const k of suelto.claves) {
      const otra = primeraPorClave.get(k);
      if (otra) unir(suelto.raiz, otra);
      else primeraPorClave.set(k, suelto.raiz);
    }
  }

  const desc = (a: string | null, b: string | null) => (b ?? '').localeCompare(a ?? '');
  const obras = componentes().map((c): ObraCliente<V, P, F, R, G> => {
    const visitas = c.nodos.flatMap((n) => visitaPorNodo.get(n) ?? []).sort((a, b) => desc(a.fecha_visita, b.fecha_visita));
    const presupuestos = c.nodos
      .flatMap((n) => presupuestoPorNodo.get(n) ?? [])
      .sort((a, b) => desc(a.fecha_emision, b.fecha_emision));
    const facturas = c.nodos.flatMap((n) => facturaPorNodo.get(n) ?? []).sort((a, b) => desc(a.fecha_factura, b.fecha_factura));
    const proyectos = c.nodos.flatMap((n) => proyectoPorNodo.get(n) ?? []);
    const galerias = c.nodos.flatMap((n) => galeriaPorNodo.get(n) ?? []);
    const fechas = c.nodos.map(fechaDe).filter((f): f is string => !!f).sort();

    // Título: el del presupuesto que manda (normal antes que orientativo, aceptado antes que el resto),
    // si no el del planning, el de una factura o el tipo de reforma de la visita.
    const principal =
      [...presupuestos].sort((a, b) => {
        const peso = (p: P) => (p.tipo === 'orientativo' ? 2 : 0) + (p.estado === 'Aceptado' ? 0 : 1);
        return peso(a) - peso(b);
      })[0] ?? null;
    const titulo =
      principal?.titulo?.trim() ||
      proyectos[0]?.nombre_obra?.trim() ||
      facturas.find((f) => f.titulo?.trim())?.titulo?.trim() ||
      visitas.find((v) => v.tipo?.trim())?.tipo?.trim() ||
      'Obra sin título';
    const direccion =
      visitas.find((v) => v.direccion?.trim())?.direccion ??
      presupuestos.find((p) => p.cliente_dir?.trim())?.cliente_dir ??
      facturas.find((f) => f.cliente_dir?.trim())?.cliente_dir ??
      null;

    return {
      clave: c.raiz,
      titulo,
      direccion,
      fechaInicio: fechas[0] ?? null,
      fechaUltima: fechas[fechas.length - 1] ?? null,
      visitas,
      presupuestos,
      facturas,
      proyectos,
      galerias,
    };
  });

  return obras.sort((a, b) => desc(a.fechaUltima, b.fechaUltima));
}

export type VarianteEstadoObra = 'pendiente' | 'confirmada' | 'realizada' | 'cancelada' | 'vencida' | 'default';

export type ResumenObra = {
  facturado: number;
  cobrado: number;
  pendiente: number;
  enPresupuesto: number;
  aceptado: number;
  estado: { texto: string; variante: VarianteEstadoObra } | null;
};

// Cifras de una obra (o de todo el cliente): mismas fuentes que el resto del CRM — lo facturado sale
// de las facturas reales, lo cobrado de monto_pagado (derivado de pagos_factura) y «en presupuesto»
// de los presupuestos todavía pendientes de respuesta.
export function resumenObra(docs: {
  presupuestos: Pick<PresupuestoObra, 'estado' | 'tipo' | 'lineas'>[];
  facturas: Pick<FacturaObra, 'estado_cobro' | 'tipo' | 'lineas' | 'monto_pagado'>[];
  visitas: Pick<VisitaObra, 'estado'>[];
}): ResumenObra {
  let facturado = 0;
  let cobrado = 0;
  let pendiente = 0;
  for (const f of docs.facturas) {
    const total = calcularTotales(f.lineas).totalConIva;
    facturado += total;
    if (f.tipo === 'rectificativa') continue;
    const pagado = f.monto_pagado ?? 0;
    cobrado += pagado;
    if (f.estado_cobro !== 'Cobrada') pendiente += Math.max(0, total - pagado);
  }
  const enPresupuesto = docs.presupuestos
    .filter((p) => p.estado === 'Pendiente')
    .reduce((s, p) => s + calcularTotales(p.lineas).totalConIva, 0);
  // Si hay un normal y un orientativo aceptados, el normal es el importe real.
  const aceptados = docs.presupuestos.filter((p) => p.estado === 'Aceptado');
  const normales = aceptados.filter((p) => p.tipo !== 'orientativo');
  const aceptado = (normales.length ? normales : aceptados.slice(0, 1)).reduce(
    (s, p) => s + calcularTotales(p.lineas).totalConIva,
    0,
  );

  const normalesFacturas = docs.facturas.filter((f) => f.tipo !== 'rectificativa');
  let estado: ResumenObra['estado'] = null;
  if (normalesFacturas.some((f) => f.estado_cobro === 'Vencida')) estado = { texto: 'Vencida', variante: 'vencida' };
  else if (pendiente > 0.01) estado = { texto: 'Cobro pendiente', variante: 'pendiente' };
  else if (normalesFacturas.length > 0) estado = { texto: 'Cobrada', variante: 'realizada' };
  else if (aceptados.some((p) => p.tipo !== 'orientativo')) estado = { texto: 'Aceptado', variante: 'realizada' };
  else if (docs.presupuestos.some((p) => p.estado === 'Pendiente')) estado = { texto: 'Pendiente', variante: 'pendiente' };
  else if (docs.presupuestos.some((p) => p.estado === 'Borrador')) estado = { texto: 'Borrador', variante: 'default' };
  else if (docs.presupuestos.length > 0 && docs.presupuestos.every((p) => p.estado === 'Rechazado'))
    estado = { texto: 'Rechazado', variante: 'cancelada' };
  else if (docs.visitas[0]?.estado) {
    const e = docs.visitas[0].estado;
    const variante: VarianteEstadoObra =
      e === 'Realizada' ? 'realizada' : e === 'Confirmada' ? 'confirmada' : e === 'Cancelada' ? 'cancelada' : 'pendiente';
    estado = { texto: `Visita ${e.toLowerCase()}`, variante };
  }

  return { facturado, cobrado, pendiente, enPresupuesto, aceptado, estado };
}
