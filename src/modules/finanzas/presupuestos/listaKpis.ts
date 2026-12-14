import { calcularTotales, formatearPrecioEntero } from '../lineas';
import { paisDesdeTipoIva } from '../iva';
import { diasEntreIso } from '../../../lib/fechas';
import type { FacturaParaCobro } from './estadoCobro';
import type { Presupuesto } from './types';

// KPIs de la lista de Presupuestos (diseño «Dos países», elegido por Gabriel el 2026-12-12). Los KPIs cambian de
// conjunto según el estado filtrado y se calculan con lo que se ve (país, tipo, fechas, búsqueda). Lo cobrado sale
// de pagos_factura (pagos no anulados), nunca de la fecha de la factura.

export type PaisCodigo = 'FR' | 'ES';
export type FaseCobro = 'sin' | 'primer' | 'pagado';
export type Subfiltro =
  | 'sin'
  | 'primer'
  | 'pagado'
  | 'falta'
  | 'sinFinal'
  | 'semana'
  | 'caducado'
  | 'enlace'
  | 'sinEnlace'
  | 'porConvertir';

export type PresupuestoLista = Pick<
  Presupuesto,
  | 'id'
  | 'estado'
  | 'tipo'
  | 'pais'
  | 'tipo_iva'
  | 'lineas'
  | 'fecha_validez'
  | 'documenso_signing_url'
  | 'presupuesto_origen_id'
>;

/** Pago no anulado con la factura a la que pertenece (embed de PostgREST). */
export type PagoConFactura = {
  monto: number | string;
  facturas: { presupuesto_id: string | null; tipo: string } | null;
};

export type ContextoKpis = {
  hoy: string;
  /** Cobrado por presupuesto, desde pagos_factura. */
  cobrado: Map<string, number>;
  facturas: FacturaParaCobro[];
  /** Orientativos que ya tienen su presupuesto normal (presupuesto_origen_id). */
  convertidos: Set<string>;
};

export const esNormal = (p: Pick<Presupuesto, 'tipo'>) => (p.tipo ?? 'normal') === 'normal';

export function paisCodigo(p: Pick<Presupuesto, 'pais' | 'tipo_iva'>): PaisCodigo {
  if (p.pais === 'Francia') return 'FR';
  if (p.pais === 'España') return 'ES';
  return paisDesdeTipoIva(p.tipo_iva) === 'Francia' ? 'FR' : 'ES';
}

export function totalSinIva(p: Pick<Presupuesto, 'lineas'>) {
  return calcularTotales(p.lineas).totalSinIva;
}

/** Orientativo nunca lleva IVA: su total es la base. */
export function totalConIva(p: Pick<Presupuesto, 'lineas' | 'tipo'>) {
  return esNormal(p) ? calcularTotales(p.lineas).totalConIva : totalSinIva(p);
}

const redondear = (n: number) => Math.round(n * 100) / 100;

/** Suma de pagos activos por presupuesto. Las rectificativas no son un cobro del cliente (como en estadoCobro). */
export function cobradoPorPresupuesto(pagos: PagoConFactura[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const pg of pagos) {
    const id = pg.facturas?.presupuesto_id;
    if (!id || pg.facturas?.tipo === 'rectificativa') continue;
    m.set(id, redondear((m.get(id) ?? 0) + Number(pg.monto)));
  }
  return m;
}

/** Fase de cobro de un presupuesto normal aceptado (null en el resto). */
export function faseCobro(
  p: Pick<Presupuesto, 'id' | 'estado' | 'tipo' | 'lineas'>,
  ctx: Pick<ContextoKpis, 'cobrado' | 'facturas'>,
): FaseCobro | null {
  if (p.estado !== 'Aceptado' || !esNormal(p)) return null;
  const cobrado = ctx.cobrado.get(p.id) ?? 0;
  if (cobrado <= 0.01) return 'sin';
  if (cobrado >= totalConIva(p) - 0.01) return 'pagado';
  // Con avenants el total final cambia: si ya está la factura final y todas están cobradas, está pagado.
  const suyas = ctx.facturas.filter((f) => f.presupuesto_id === p.id && f.tipo !== 'rectificativa');
  if (suyas.some((f) => f.tipo === 'normal') && suyas.every((f) => f.estado_cobro === 'Cobrada'))
    return 'pagado';
  return 'primer';
}

/** Aceptado normal con algún cobro y sin factura final (tipo normal) todavía: toca emitirla (petición de
 * Gabriel 2026-12-14). Cuenta también el que ya está cobrado entero solo con acomptes. */
export function faltaFacturaFinal(p: PresupuestoLista, ctx: Pick<ContextoKpis, 'cobrado' | 'facturas'>): boolean {
  if (p.estado !== 'Aceptado' || !esNormal(p)) return false;
  if ((ctx.cobrado.get(p.id) ?? 0) <= 0.01) return false;
  return !ctx.facturas.some((f) => f.presupuesto_id === p.id && f.tipo === 'normal');
}

/** Lo cobrado que cuenta en los KPIs: nunca más que el total del presupuesto. */
export function cobradoDe(p: PresupuestoLista, ctx: ContextoKpis): number {
  const f = faseCobro(p, ctx);
  if (f === null) return 0;
  if (f === 'pagado') return totalConIva(p);
  return Math.min(ctx.cobrado.get(p.id) ?? 0, totalConIva(p));
}

export function diasValidez(p: Pick<Presupuesto, 'fecha_validez'>, hoy: string): number | null {
  return p.fecha_validez ? diasEntreIso(hoy, p.fecha_validez) : null;
}

export const ETIQUETA_SUBFILTRO: Record<Subfiltro, string> = {
  sin: 'Sin primer cobro',
  primer: 'Primer cobro recibido',
  pagado: 'Todo cobrado',
  falta: 'Falta por cobrar',
  sinFinal: 'Falta factura final',
  semana: 'Caducan esta semana',
  caducado: 'Caducados sin respuesta',
  enlace: 'Con enlace de firma',
  sinEnlace: 'Sin enlace de firma',
  porConvertir: 'Orientativos por convertir',
};

export function cumpleSubfiltro(p: PresupuestoLista, s: Subfiltro, ctx: ContextoKpis): boolean {
  const fase = faseCobro(p, ctx);
  const dias = diasValidez(p, ctx.hoy);
  switch (s) {
    case 'sin':
    case 'primer':
    case 'pagado':
      return fase === s;
    case 'falta':
      return fase === 'sin' || fase === 'primer';
    case 'sinFinal':
      return faltaFacturaFinal(p, ctx);
    case 'semana':
      return p.estado === 'Pendiente' && dias !== null && dias >= 0 && dias <= 7;
    case 'caducado':
      return p.estado === 'Pendiente' && dias !== null && dias < 0;
    case 'enlace':
      return !!p.documenso_signing_url;
    case 'sinEnlace':
      return !p.documenso_signing_url;
    case 'porConvertir':
      return p.estado === 'Aceptado' && !esNormal(p) && !ctx.convertidos.has(p.id);
  }
}

export type TarjetaKpi = {
  label: string;
  valor: string;
  detalle: string;
  color?: string;
  /** Filtra la lista por esta fase (chip para quitarlo). */
  subfiltro?: Subfiltro;
  /** Cambia el filtro de estado. */
  irEstado?: string;
};
export type SegmentoBarra = { label: string; valor: string; peso: number; color: string };
export type ConjuntoKpis = {
  tarjetas: TarjetaKpi[];
  barra: SegmentoBarra[] | null;
  barraTexto: string;
  nota: string;
};

export const COLOR_ESTADO: Record<string, string> = {
  Borrador: '#9ca3af',
  Pendiente: '#d99a2b',
  Aceptado: '#1a5c38',
  Rechazado: '#d9746b',
};

const n = (k: number, uno: string, varios: string) => `${k} ${k === 1 ? uno : varios}`;
const pres = (k: number) => n(k, 'presupuesto', 'presupuestos');
const eur = formatearPrecioEntero;
const suma = (l: PresupuestoLista[], f: (p: PresupuestoLista) => number) =>
  l.reduce((s, p) => s + f(p), 0);

/**
 * @param lista lo filtrado incluido el estado (sin subfiltro de fase)
 * @param base lo filtrado sin el estado (para «sobre enviados» y «orientativos por convertir»)
 * @param pais null = Francia + España
 */
export function calcularKpis(
  lista: PresupuestoLista[],
  base: PresupuestoLista[],
  estado: string,
  pais: PaisCodigo | null,
  ctx: ContextoKpis,
): ConjuntoKpis {
  const impuesto = pais === 'FR' ? 'TVA' : pais === 'ES' ? 'IVA' : 'TVA + IVA';
  const de = (e: string) => lista.filter((p) => p.estado === e);
  const out: ConjuntoKpis = { tarjetas: [], barra: null, barraTexto: '', nota: '' };
  const normales = lista.filter(esNormal);

  if (estado === 'Todos') {
    const ac = de('Aceptado').filter(esNormal);
    const pe = de('Pendiente').filter(esNormal);
    if (pais === null) {
      const fr = lista.filter((p) => paisCodigo(p) === 'FR').length;
      out.tarjetas.push({
        label: 'Presupuestos',
        valor: String(lista.length),
        detalle: `FR ${fr} · ES ${lista.length - fr}`,
      });
    }
    out.tarjetas.push({
      label: 'Aceptado',
      valor: eur(suma(ac, totalSinIva)),
      detalle: `${n(ac.length, 'normal', 'normales')} · base`,
      irEstado: 'Aceptado',
      color: COLOR_ESTADO.Aceptado,
    });
    out.tarjetas.push({
      label: 'En espera',
      valor: eur(suma(pe, totalSinIva)),
      detalle: `${n(de('Pendiente').length, 'pendiente', 'pendientes')} · base`,
      irEstado: 'Pendiente',
      color: COLOR_ESTADO.Pendiente,
    });
    out.tarjetas.push({
      label: `${impuesto} prevista`,
      valor: eur(suma([...ac, ...pe], (p) => totalConIva(p) - totalSinIva(p))),
      detalle: 'aceptados + pendientes',
    });
    const tot = lista.length || 1;
    out.barra = ['Borrador', 'Pendiente', 'Aceptado', 'Rechazado'].map((e) => ({
      label: e,
      valor: String(de(e).length),
      peso: de(e).length / tot,
      color: COLOR_ESTADO[e],
    }));
  } else if (estado === 'Aceptado') {
    const fase = (f: FaseCobro) => normales.filter((p) => faseCobro(p, ctx) === f);
    const sin = fase('sin');
    const pri = fase('primer');
    const pag = fase('pagado');
    const tt = suma(normales, totalConIva);
    const cob = suma(normales, (p) => cobradoDe(p, ctx));
    const priTot = suma(pri, totalConIva);
    const priCob = suma(pri, (p) => cobradoDe(p, ctx));
    const sinTot = suma(sin, totalConIva);
    const sinFin = normales.filter((p) => faltaFacturaFinal(p, ctx));
    out.tarjetas.push(
      {
        subfiltro: 'sin',
        label: 'Sin primer cobro',
        valor: eur(sinTot),
        detalle: pres(sin.length),
        color: '#c9cdd2',
      },
      {
        subfiltro: 'primer',
        label: 'Primer cobro recibido',
        valor: eur(priCob),
        detalle: `${pri.length} · de ${eur(priTot)}`,
        color: '#5b8fd6',
      },
      {
        subfiltro: 'pagado',
        label: 'Todo cobrado',
        valor: eur(suma(pag, totalConIva)),
        detalle: pres(pag.length),
        color: COLOR_ESTADO.Aceptado,
      },
      {
        subfiltro: 'falta',
        label: 'Falta por cobrar',
        valor: eur(tt - cob),
        detalle: `${tt ? Math.round((cob / tt) * 100) : 0} % cobrado`,
        color: '#e3b25a',
      },
      {
        subfiltro: 'sinFinal',
        label: 'Falta factura final',
        valor: String(sinFin.length),
        detalle: `${eur(suma(sinFin, (p) => totalConIva(p) - cobradoDe(p, ctx)))} pendiente de cobro`,
        color: '#8a6fc4',
      },
    );
    const w = tt || 1;
    out.barra = [
      { label: 'Cobrado', valor: eur(cob), peso: cob / w, color: COLOR_ESTADO.Aceptado },
      {
        label: 'Pendiente con primer cobro',
        valor: eur(priTot - priCob),
        peso: (priTot - priCob) / w,
        color: '#9dbbe6',
      },
      { label: 'Sin primer cobro', valor: eur(sinTot), peso: sinTot / w, color: '#d4d7db' },
    ];
    out.barraTexto = `con ${impuesto}, según los pagos registrados`;
    const or = lista.length - normales.length;
    if (or)
      out.nota = `+ ${n(or, 'orientativo aceptado', 'orientativos aceptados')}, sin cobro hasta hacer el presupuesto normal`;
  } else if (estado === 'Pendiente') {
    const sem = lista.filter((p) => cumpleSubfiltro(p, 'semana', ctx));
    const cad = lista.filter((p) => cumpleSubfiltro(p, 'caducado', ctx));
    const enl = lista.filter((p) => cumpleSubfiltro(p, 'enlace', ctx));
    const base_ = (l: PresupuestoLista[]) => eur(suma(l.filter(esNormal), totalSinIva));
    out.tarjetas.push(
      {
        label: 'En espera',
        valor: base_(lista),
        detalle: `${pres(lista.length)} · base`,
        color: COLOR_ESTADO.Pendiente,
      },
      {
        subfiltro: 'semana',
        label: 'Caducan esta semana',
        valor: String(sem.length),
        detalle: base_(sem),
        color: '#e3b25a',
      },
      {
        subfiltro: 'caducado',
        label: 'Caducados sin respuesta',
        valor: String(cad.length),
        detalle: base_(cad),
        color: '#d9746b',
      },
      {
        subfiltro: 'enlace',
        label: 'Con enlace de firma',
        valor: `${enl.length} de ${lista.length}`,
        detalle: 'Documenso generado',
        color: COLOR_ESTADO.Aceptado,
      },
    );
    const tot = lista.length || 1;
    const mas = lista.length - sem.length - cad.length;
    out.barra = [
      { label: 'Caducados', valor: String(cad.length), peso: cad.length / tot, color: '#d9746b' },
      { label: 'Esta semana', valor: String(sem.length), peso: sem.length / tot, color: '#e3b25a' },
      { label: 'Más de 7 días', valor: String(mas), peso: mas / tot, color: '#cfd8cf' },
    ];
    out.barraTexto = 'por días de validez';
  } else if (estado === 'Borrador') {
    const se = lista.filter((p) => cumpleSubfiltro(p, 'sinEnlace', ctx));
    const orc = base.filter((p) => cumpleSubfiltro(p, 'porConvertir', ctx));
    out.tarjetas.push(
      {
        label: 'Sin enviar',
        valor: String(lista.length),
        detalle: `${eur(suma(normales, totalSinIva))} base`,
        color: COLOR_ESTADO.Borrador,
      },
      {
        subfiltro: 'sinEnlace',
        label: 'Sin enlace de firma',
        valor: String(se.length),
        detalle: 'generarlo antes de enviar',
      },
      {
        subfiltro: 'porConvertir',
        label: 'Orientativos por convertir',
        valor: String(orc.length),
        detalle: 'aceptados, falta el normal',
        color: '#d4a64a',
      },
    );
  } else if (estado === 'Rechazado') {
    const enviados = base.filter((p) => p.estado !== 'Borrador');
    const or = lista.length - normales.length;
    out.tarjetas.push(
      {
        label: 'Rechazados',
        valor: String(lista.length),
        detalle: `${n(normales.length, 'normal', 'normales')} · ${n(or, 'orientativo', 'orientativos')}`,
        color: COLOR_ESTADO.Rechazado,
      },
      {
        label: 'Importe perdido',
        valor: eur(suma(normales, totalSinIva)),
        detalle: 'base, sin orientativos',
      },
      {
        label: 'Sobre enviados',
        valor: `${enviados.length ? Math.round((lista.length / enviados.length) * 100) : 0} %`,
        detalle: `${lista.length} de ${enviados.length} enviados`,
      },
    );
  }
  return out;
}
