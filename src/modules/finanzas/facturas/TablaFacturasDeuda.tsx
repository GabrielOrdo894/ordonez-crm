import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Badge } from '../../../components/ui/Badge';
import { diasEntreIso, fechaCorta } from '../../../lib/fechas';
import { formatearPrecio } from '../lineas';
import { TRAMOS_DEUDA, type TramoDeuda } from './antiguedadDeuda';
import { totalConIvaFactura, type Factura } from './types';

// Tabla de facturas del diseño «Antigüedad de deuda» (propuesta 1, 2026-12-12): en «Por cobrar» las
// filas van agrupadas por tramo con su subtotal; en el resto de vistas, lista plana.

export type RecordatorioLista = { factura_id: string; paso: number; estado: string; programado_en: string };

export type GrupoFacturas = { tramo: TramoDeuda | null; filas: Factura[] };

type Props = {
  grupos: GrupoFacturas[];
  loading: boolean;
  hoy: string;
  saldos: Map<string, number>;
  cobrado: Map<string, number>;
  retrasos: Map<string, number>;
  recordatorios: Map<string, RecordatorioLista[]>;
  seleccion: Set<string | number>;
  onToggleFila: (id: string) => void;
  onToggleTodas: (ids: string[]) => void;
  onAbrir: (f: Factura) => void;
  acciones: (f: Factura) => ReactNode;
};

const VARIANTE_ESTADO: Record<string, 'pendiente' | 'confirmada' | 'realizada' | 'vencida' | 'default'> = {
  Pendiente: 'pendiente',
  Cobrada: 'realizada',
  'Cobrada parcialmente': 'confirmada',
  Vencida: 'vencida',
};

const COLUMNAS = 12;

function Plazo({ f, retraso, hoy }: { f: Factura; retraso: number; hoy: string }) {
  if (f.tipo === 'rectificativa') return <span className="text-gray-400">—</span>;
  if (f.estado_cobro === 'Cobrada')
    return <span className="text-gray-500">Cobrada {f.fecha_pago ? fechaCorta(f.fecha_pago) : ''}</span>;
  if (retraso > 0) return <span className="text-red-600 font-semibold">+{retraso} días</span>;
  if (!f.fecha_vence) return <span className="text-gray-400">—</span>;
  const n = diasEntreIso(hoy, f.fecha_vence);
  return <span className="text-gray-500">{n === 0 ? 'vence hoy' : `en ${n} día${n === 1 ? '' : 's'}`}</span>;
}

// Pasos 1/3–3/3 de recordatorio-pago-automatico como puntos: lleno = enviado, borde ámbar = programado,
// discontinuo = cancelado, vacío = aún no toca.
function Recordatorios({ f, recs }: { f: Factura; recs: RecordatorioLista[] }) {
  if (f.tipo === 'rectificativa' || f.estado_cobro === 'Cobrada') return <span className="text-gray-400">—</span>;
  if (f.recordatorios_desactivados) return <span className="text-xs text-gray-400">Desactivados</span>;
  const porPaso = new Map(recs.map((r) => [r.paso, r]));
  const programado = recs.find((r) => r.estado === 'programado');
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-flex gap-[3px]">
        {[1, 2, 3].map((paso) => {
          const r = porPaso.get(paso);
          const cls =
            r?.estado === 'enviado'
              ? 'bg-brand border-brand'
              : r?.estado === 'programado'
                ? 'border-amber-600'
                : r?.estado === 'cancelado'
                  ? 'border-dashed border-gray-300'
                  : 'border-gray-300';
          const titulo = r ? `Recordatorio ${paso}/3 ${r.estado}` : `Recordatorio ${paso}/3 sin programar`;
          return <i key={paso} title={titulo} className={`block w-[7px] h-[7px] rounded-full border-[1.5px] ${cls}`} />;
        })}
      </span>
      {programado && <span className="text-[11.5px] text-gray-400">{fechaCorta(programado.programado_en.slice(0, 10))}</span>}
    </span>
  );
}

export function TablaFacturasDeuda({
  grupos,
  loading,
  hoy,
  saldos,
  cobrado,
  retrasos,
  recordatorios,
  seleccion,
  onToggleFila,
  onToggleTodas,
  onAbrir,
  acciones,
}: Props) {
  const ids = grupos.flatMap((g) => g.filas.map((f) => f.id));
  const todas = ids.length > 0 && ids.every((id) => seleccion.has(id));

  // Animación de la propuesta 1: al cambiar de vista, país o tramo las filas que siguen se deslizan a su
  // nuevo sitio (FLIP sobre las celdas, solo transform/opacity) y las nuevas entran subiendo 6 px.
  const cuerpoRef = useRef<HTMLTableSectionElement>(null);
  const posiciones = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const tb = cuerpoRef.current;
    if (!tb) return;
    const antes = posiciones.current;
    const ahora = new Map<string, number>();
    const filas = Array.from(tb.querySelectorAll<HTMLTableRowElement>('tr[data-k]'));
    filas.forEach((r) => ahora.set(r.dataset.k!, r.offsetTop));
    posiciones.current = ahora;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const celdas: HTMLElement[] = [];
    filas.forEach((r) => {
      const a = antes.get(r.dataset.k!);
      const y = ahora.get(r.dataset.k!)!;
      if (a === y) return;
      for (const c of Array.from(r.children) as HTMLElement[]) {
        c.style.transition = 'none';
        if (a === undefined) {
          c.style.opacity = '0';
          c.style.transform = 'translateY(6px)';
        } else c.style.transform = `translateY(${a - y}px)`;
        celdas.push(c);
      }
    });
    if (celdas.length === 0) return;
    let segundo = 0;
    const primero = requestAnimationFrame(() => {
      segundo = requestAnimationFrame(() => {
        celdas.forEach((c) => {
          c.style.transition = 'transform 320ms cubic-bezier(.2,.7,.2,1), opacity 320ms';
          c.style.transform = '';
          c.style.opacity = '';
        });
      });
    });
    return () => {
      cancelAnimationFrame(primero);
      cancelAnimationFrame(segundo);
      celdas.forEach((c) => {
        c.style.transform = '';
        c.style.opacity = '';
      });
    };
  }, [grupos, loading]);

  const fila = (f: Factura) => {
    const esRect = f.tipo === 'rectificativa';
    const total = totalConIvaFactura(f);
    const pagado = cobrado.get(f.id) ?? 0;
    const pct = esRect || total <= 0 ? 0 : Math.max(0, Math.min(1, pagado / total));
    const saldo = saldos.get(f.id);
    const pais = f.pais === 'Francia' ? 'FR' : f.pais === 'España' ? 'ES' : '—';
    return (
      <tr
        key={f.id}
        data-k={f.id}
        onClick={() => onAbrir(f)}
        className={`group cursor-pointer text-sm border-b border-gray-100 hover:bg-brand-light ${seleccion.has(f.id) ? 'bg-brand-light' : 'bg-surface'}`}
      >
        <td className="px-3 py-2.5" onClick={(e) => e.stopPropagation()}>
          <input type="checkbox" checked={seleccion.has(f.id)} onChange={() => onToggleFila(f.id)} aria-label={`Seleccionar ${f.numero ?? ''}`} />
        </td>
        <td className="px-2.5 py-2.5 min-w-[260px]">
          <p className="font-semibold text-gray-900">
            {f.numero ?? '—'}
            {f.titulo && <span className="font-normal text-gray-500"> · {f.titulo}</span>}
          </p>
          <p className="text-xs text-gray-400 truncate max-w-[340px]">{f.cliente_nombre}</p>
        </td>
        <td className="px-2.5 py-2.5">
          <span
            className={`inline-block border rounded-sm px-1.5 text-[10.5px] leading-[18px] ${
              pais === 'FR' ? 'text-[#2f5f8f] border-[#d6e2ef]' : pais === 'ES' ? 'text-[#9a5b1e] border-[#efdcc6]' : 'text-gray-400 border-gray-200'
            }`}
          >
            {pais}
          </span>
        </td>
        <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums">{fechaCorta(f.fecha_factura)}</td>
        <td className="px-2.5 py-2.5 whitespace-nowrap tabular-nums">{fechaCorta(f.fecha_vence)}</td>
        <td className="px-2.5 py-2.5 whitespace-nowrap">
          <Plazo f={f} retraso={retrasos.get(f.id) ?? 0} hoy={hoy} />
        </td>
        <td className="px-2.5 py-2.5 whitespace-nowrap text-right tabular-nums">{formatearPrecio(total)}</td>
        <td className="px-2.5 py-2.5 whitespace-nowrap">
          {esRect ? (
            <span className="text-gray-400">—</span>
          ) : (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-[70px] h-1.5 rounded-full bg-gray-200 overflow-hidden">
                <span className="block h-full bg-brand motion-safe:transition-[width] motion-safe:duration-[600ms] motion-safe:ease-[cubic-bezier(.2,.7,.2,1)]" style={{ width: `${pct * 100}%` }} />
              </span>
              <span className="text-[11.5px] text-gray-400 tabular-nums">{Math.round(pct * 100)} %</span>
            </span>
          )}
        </td>
        <td className="px-2.5 py-2.5 whitespace-nowrap text-right tabular-nums font-semibold">
          {!esRect && saldo ? formatearPrecio(saldo) : <span className="text-gray-400 font-normal">—</span>}
        </td>
        <td className="px-2.5 py-2.5 whitespace-nowrap">
          <Badge variant={VARIANTE_ESTADO[f.estado_cobro] ?? 'default'}>{f.estado_cobro}</Badge>
        </td>
        <td className="px-2.5 py-2.5 whitespace-nowrap">
          <Recordatorios f={f} recs={recordatorios.get(f.id) ?? []} />
        </td>
        <td className="px-2.5 py-2.5">{acciones(f)}</td>
      </tr>
    );
  };

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse min-w-[1080px]">
        <thead>
          <tr className="bg-brand text-white text-xs uppercase tracking-wide">
            <th className="w-8 px-3 py-2">
              <input type="checkbox" checked={todas} onChange={() => onToggleTodas(ids)} aria-label="Seleccionar todas" />
            </th>
            <th className="text-left px-2.5 py-2 font-medium">Factura</th>
            <th className="text-left px-2.5 py-2 font-medium">País</th>
            <th className="text-left px-2.5 py-2 font-medium">Emitida</th>
            <th className="text-left px-2.5 py-2 font-medium">Vence</th>
            <th className="text-left px-2.5 py-2 font-medium">Plazo</th>
            <th className="text-right px-2.5 py-2 font-medium">Total</th>
            <th className="text-left px-2.5 py-2 font-medium">Cobrado</th>
            <th className="text-right px-2.5 py-2 font-medium">Pendiente</th>
            <th className="text-left px-2.5 py-2 font-medium">Estado</th>
            <th className="text-left px-2.5 py-2 font-medium">Recordatorios</th>
            <th className="px-2.5 py-2" />
          </tr>
        </thead>
        <tbody ref={cuerpoRef}>
          {loading &&
            Array.from({ length: 5 }).map((_, i) => (
              <tr key={i} className="bg-surface border-b border-gray-100">
                <td colSpan={COLUMNAS} className="px-3 py-3">
                  <div className="h-3 bg-gray-200 rounded-sm animate-pulse" />
                </td>
              </tr>
            ))}
          {!loading && ids.length === 0 && (
            <tr className="bg-surface">
              <td colSpan={COLUMNAS} className="text-center text-sm text-gray-400 py-8">
                No hay facturas con estos filtros
              </td>
            </tr>
          )}
          {!loading &&
            grupos.map((g) => {
              if (g.filas.length === 0) return null;
              if (g.tramo === null) return g.filas.map(fila);
              const t = TRAMOS_DEUDA[g.tramo];
              const subtotal = g.filas.reduce((s, f) => s + (saldos.get(f.id) ?? 0), 0);
              return [
                <tr key={`g${g.tramo}`} data-k={`g${g.tramo}`} className="bg-gray-50">
                  <td colSpan={COLUMNAS} className="px-3 py-1.5 text-[11px] uppercase tracking-wide text-gray-500">
                    <span className={`inline-block w-[9px] h-[9px] rounded-[3px] mr-1.5 align-[-1px] ${t.color}`} />
                    {t.nombre} · {g.filas.length} ·{' '}
                    <b className="text-gray-900 tracking-normal tabular-nums">{formatearPrecio(subtotal)}</b>
                  </td>
                </tr>,
                ...g.filas.map(fila),
              ];
            })}
        </tbody>
      </table>
    </div>
  );
}
