import { Fragment, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Copy } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { KpiRow } from '../../components/ui/Kpi';
import { BotonExportar } from '../../components/ui/BotonExportar';
import { porcentajeIva } from '../finanzas/iva';
import { formatearPrecio, formatearPrecioEntero } from '../finanzas/lineas';
import { useToast } from '../../hooks/useToast';
import { CabeceraContable } from './CabeceraContable';
import '../../styles/animaciones-contabilidad-ajustes-clientes.css';

// Mismo superconjunto de columnas que LibroIngresosPage.tsx — comparten esta queryKey y Tanstack
// Query cachea por key, no por select (ver LibroMayorPage.tsx para el mismo patrón de bug).
type PagoIngreso = {
  id: string;
  fecha: string;
  monto: number;
  facturas: { numero: string | null; cliente_nombre: string | null; tipo_iva: string | null };
};

type GastoFila = {
  fecha: string | null;
  estado_gasto: string | null;
  categoria: string | null;
  proveedor: string | null;
  importe_base: number | null;
};

type DesgloseItem = { etiqueta: string; importe: number; n: number };

type FilaMes = {
  mes: string;
  ingresos: number;
  gastos: number;
  resultado: number;
  ingresosPorCliente: DesgloseItem[];
  gastosPorCategoria: DesgloseItem[];
};

// Cascada «de lo cobrado al resultado»: las categorías más grandes por separado y el resto juntas.
const MAX_CATEGORIAS_CASCADA = 6;

type BarraCascada = {
  etiqueta: string;
  desde: number;
  hasta: number;
  tipo: 'ingreso' | 'gasto' | 'resultado';
};

function nombreMes(mesISO: string) {
  const [anio, mes] = mesISO.split('-');
  const nombres = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];
  return `${nombres[Number(mes) - 1]} ${anio}`;
}

export default function ResultadoPage() {
  const toast = useToast();
  const { data: pagos, isLoading: cargandoPagos } = useQuery({
    queryKey: ['pagos_factura', 'ingresos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos_factura')
        .select(
          'id, fecha, monto, facturas!inner(numero, cliente_nombre, tipo_iva, eliminado_en, estructura_anterior)',
        )
        .is('anulado_en', null)
        .is('facturas.eliminado_en', null)
        .eq('facturas.estructura_anterior', false);
      if (error) throw error;
      return data as unknown as PagoIngreso[];
    },
  });

  const { data: gastos, isLoading: cargandoGastos } = useQuery({
    queryKey: ['gastos', 'resultado'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos')
        .select('fecha, categoria, proveedor, importe_base, estado_gasto');
      if (error) throw error;
      return data as GastoFila[];
    },
  });

  const filas = useMemo<FilaMes[]>(() => {
    type Acumulado = {
      ingresos: number;
      gastos: number;
      porCliente: Map<string, DesgloseItem>;
      porCategoria: Map<string, DesgloseItem>;
    };
    const porMes = new Map<string, Acumulado>();

    const obtenerMes = (mes: string): Acumulado => {
      const existente = porMes.get(mes);
      if (existente) return existente;
      const nuevo: Acumulado = {
        ingresos: 0,
        gastos: 0,
        porCliente: new Map(),
        porCategoria: new Map(),
      };
      porMes.set(mes, nuevo);
      return nuevo;
    };

    for (const p of pagos ?? []) {
      const mes = p.fecha.slice(0, 7);
      const pct = porcentajeIva(p.facturas.tipo_iva);
      const conIva = p.monto;
      const sinIva = pct > 0 ? conIva / (1 + pct / 100) : conIva;
      const actual = obtenerMes(mes);
      actual.ingresos += sinIva;
      const clave = p.facturas.cliente_nombre ?? 'Sin cliente';
      const item = actual.porCliente.get(clave) ?? { etiqueta: clave, importe: 0, n: 0 };
      item.importe += sinIva;
      item.n += 1;
      actual.porCliente.set(clave, item);
    }

    for (const g of gastos ?? []) {
      // Un gasto pendiente de revisar todavía no es gasto real (auditoría 2026-09-29).
      if (!g.fecha || g.estado_gasto === 'pendiente') continue;
      const mes = g.fecha.slice(0, 7);
      const actual = obtenerMes(mes);
      const importe = g.importe_base ?? 0;
      actual.gastos += importe;
      const clave = g.categoria ?? g.proveedor ?? 'Sin categoría';
      const item = actual.porCategoria.get(clave) ?? { etiqueta: clave, importe: 0, n: 0 };
      item.importe += importe;
      item.n += 1;
      actual.porCategoria.set(clave, item);
    }

    return Array.from(porMes.entries())
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([mes, v]) => ({
        mes,
        ingresos: v.ingresos,
        gastos: v.gastos,
        resultado: v.ingresos - v.gastos,
        ingresosPorCliente: Array.from(v.porCliente.values()).sort((a, b) => b.importe - a.importe),
        gastosPorCategoria: Array.from(v.porCategoria.values()).sort(
          (a, b) => b.importe - a.importe,
        ),
      }));
  }, [pagos, gastos]);

  const [mesesExpandidos, setMesesExpandidos] = useState<Set<string>>(new Set());

  const toggleMes = (mes: string) => {
    setMesesExpandidos((actual) => {
      const siguiente = new Set(actual);
      if (siguiente.has(mes)) siguiente.delete(mes);
      else siguiente.add(mes);
      return siguiente;
    });
  };

  const totales = useMemo(() => {
    const ingresos = filas.reduce((s, f) => s + f.ingresos, 0);
    const gastosTotal = filas.reduce((s, f) => s + f.gastos, 0);
    return { ingresos, gastos: gastosTotal, resultado: ingresos - gastosTotal };
  }, [filas]);

  // Solo presentación: reagrupa por categoría lo que ya se ha sumado mes a mes arriba.
  const gastosPorCategoria = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const f of filas)
      for (const item of f.gastosPorCategoria)
        mapa.set(item.etiqueta, (mapa.get(item.etiqueta) ?? 0) + item.importe);
    return Array.from(mapa, ([etiqueta, importe]) => ({ etiqueta, importe })).sort(
      (a, b) => b.importe - a.importe,
    );
  }, [filas]);

  const cascada = useMemo(() => {
    const visibles = gastosPorCategoria.slice(0, MAX_CATEGORIAS_CASCADA);
    const resto = gastosPorCategoria
      .slice(MAX_CATEGORIAS_CASCADA)
      .reduce((s, c) => s + c.importe, 0);
    if (resto > 0) visibles.push({ etiqueta: 'Otros', importe: resto });
    const barras: BarraCascada[] = [
      { etiqueta: 'Ingresos cobrados', desde: 0, hasta: totales.ingresos, tipo: 'ingreso' },
    ];
    let nivel = totales.ingresos;
    for (const c of visibles) {
      barras.push({ etiqueta: c.etiqueta, desde: nivel, hasta: nivel - c.importe, tipo: 'gasto' });
      nivel -= c.importe;
    }
    barras.push({ etiqueta: 'Resultado', desde: 0, hasta: totales.resultado, tipo: 'resultado' });
    const minimo = Math.min(0, ...barras.map((b) => Math.min(b.desde, b.hasta)));
    const maximo = Math.max(0, ...barras.map((b) => Math.max(b.desde, b.hasta)));
    return { barras, minimo, rango: maximo - minimo || 1 };
  }, [gastosPorCategoria, totales]);

  const copiar = (importe: number) => {
    navigator.clipboard
      .writeText(importe.toFixed(2).replace('.', ','))
      .then(() => toast.success('Importe copiado'))
      .catch(() => toast.error('No se ha podido copiar el importe'));
  };

  const kpis = [
    { label: 'Ingresos totales (sin IVA)', valor: `${formatearPrecioEntero(totales.ingresos)}` },
    { label: 'Gastos totales (sin IVA)', valor: `${formatearPrecioEntero(totales.gastos)}` },
    {
      label: 'Resultado total',
      valor: `${formatearPrecioEntero(totales.resultado)}`,
      acento: totales.resultado >= 0,
    },
  ];

  if (cargandoPagos || cargandoGastos) {
    return <div className="h-96 bg-surface border border-gray-200 rounded-sm animate-pulse" />;
  }

  const botonCopiar = (importe: number) => (
    <button
      onClick={() => copiar(importe)}
      title="Copiar importe"
      aria-label="Copiar importe"
      className="ml-1.5 text-gray-400 hover:text-brand align-[-2px]"
    >
      <Copy size={13} />
    </button>
  );

  return (
    <div>
      <CabeceraContable
        titulo="Resultado"
        descripcion="Ingresos cobrados sin IVA menos gastos pagados sin IVA, mes a mes."
        acciones={
          <BotonExportar
            nombreArchivo="resultado.csv"
            filas={[
              ...filas,
              {
                mes: 'TOTAL',
                ingresos: totales.ingresos,
                gastos: totales.gastos,
                resultado: totales.resultado,
              },
            ]}
            columnas={[
              {
                key: 'mes',
                label: 'Mes',
                valor: (f) => (f.mes === 'TOTAL' ? 'TOTAL' : nombreMes(f.mes)),
              },
              { key: 'ingresos', label: 'Ingresos (sin IVA)', valor: (f) => f.ingresos.toFixed(2) },
              { key: 'gastos', label: 'Gastos (sin IVA)', valor: (f) => f.gastos.toFixed(2) },
              { key: 'resultado', label: 'Resultado', valor: (f) => f.resultado.toFixed(2) },
            ]}
          />
        }
      />

      <KpiRow items={kpis} />

      {filas.length > 0 && (
        <>
          <h3 className="text-sm font-semibold text-gray-900 mt-1">De lo cobrado al resultado</h3>
          <div
            className="grid gap-2.5 items-end mt-1.5 mb-6 pt-7 border-b border-gray-900"
            style={{ gridTemplateColumns: `repeat(${cascada.barras.length}, minmax(0, 1fr))` }}
          >
            {cascada.barras.map((b, i) => {
              const abajo = Math.min(b.desde, b.hasta);
              const alto = Math.abs(b.hasta - b.desde);
              const negativo = b.tipo === 'resultado' && b.hasta < 0;
              const color =
                b.tipo === 'ingreso'
                  ? 'bg-brand/45'
                  : b.tipo === 'gasto' || negativo
                    ? 'bg-red-300/60'
                    : 'bg-brand';
              return (
                <div key={`${b.etiqueta}-${i}`}>
                  <div className="relative h-[220px]">
                    <span
                      className={`absolute inset-x-[8%] anim-barra-y ${color} ${b.tipo === 'gasto' ? 'anim-desde-arriba rounded-b-md rounded-t-sm' : 'rounded-t-md rounded-b-sm'}`}
                      style={{
                        animationDelay: `${i * 70}ms`,
                        bottom: `${((abajo - cascada.minimo) / cascada.rango) * 100}%`,
                        height: `${Math.max((alto / cascada.rango) * 100, 0.6)}%`,
                      }}
                    >
                      <em
                        className={`absolute left-1/2 -translate-x-1/2 not-italic text-[11px] font-semibold text-gray-700 whitespace-nowrap ${
                          b.tipo === 'gasto' ? 'top-[calc(100%+4px)]' : 'bottom-[calc(100%+4px)]'
                        }`}
                      >
                        {b.tipo === 'gasto' ? '−' : ''}
                        {formatearPrecioEntero(alto)}
                      </em>
                    </span>
                  </div>
                  <span className="block text-[11px] text-gray-500 text-center px-0.5 py-2 leading-tight min-h-10 break-words">
                    {b.etiqueta}
                  </span>
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] gap-5 items-start">
        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-2">Cuenta de resultados</h3>
          <div className="border border-brand-hover rounded-sm overflow-hidden">
            <table className="w-full border-collapse text-sm">
              <tbody>
                <tr>
                  <td
                    colSpan={3}
                    className="bg-brand-hover/70 text-gray-900 font-semibold px-3.5 py-2.5"
                  >
                    A · Ingresos cobrados (sin IVA)
                  </td>
                </tr>
                <tr className="border-t border-brand-light">
                  <td className="w-11 px-3 py-2 text-brand bg-brand-light/60 font-semibold tabular-nums">
                    01
                  </td>
                  <td className="px-3 py-2 text-gray-900">Ingresos cobrados</td>
                  <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                    {formatearPrecio(totales.ingresos)}
                    {botonCopiar(totales.ingresos)}
                  </td>
                </tr>
                <tr>
                  <td
                    colSpan={3}
                    className="bg-brand-hover/70 text-gray-900 font-semibold px-3.5 py-2.5"
                  >
                    B · Gastos de explotación (pagados, sin IVA)
                  </td>
                </tr>
                {gastosPorCategoria.length === 0 && (
                  <tr className="border-t border-brand-light">
                    <td colSpan={3} className="px-3 py-2 text-gray-400">
                      Sin gastos pagados todavía
                    </td>
                  </tr>
                )}
                {gastosPorCategoria.map((c, i) => (
                  <tr key={c.etiqueta} className="border-t border-brand-light">
                    <td className="w-11 px-3 py-2 text-brand bg-brand-light/60 font-semibold tabular-nums">
                      {String(i + 2).padStart(2, '0')}
                    </td>
                    <td className="px-3 py-2 text-gray-900">{c.etiqueta}</td>
                    <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                      {formatearPrecio(c.importe)}
                      {botonCopiar(c.importe)}
                    </td>
                  </tr>
                ))}
                <tr className="border-t border-brand-light font-semibold">
                  <td className="w-11 px-3 py-2 bg-brand-light/60" />
                  <td className="px-3 py-2 text-gray-900">Total gastos</td>
                  <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                    {formatearPrecio(totales.gastos)}
                    {botonCopiar(totales.gastos)}
                  </td>
                </tr>
                <tr>
                  <td
                    colSpan={3}
                    className="bg-brand-hover/70 text-gray-900 font-semibold px-3.5 py-2.5"
                  >
                    C · Resultado
                  </td>
                </tr>
                <tr className="border-t border-brand-light">
                  <td className="w-11 px-3 py-2 text-brand bg-brand-light/60 font-semibold tabular-nums">
                    {String(gastosPorCategoria.length + 2).padStart(2, '0')}
                  </td>
                  <td
                    className={`px-3 py-2 font-bold ${totales.resultado >= 0 ? 'text-brand' : 'text-red-600'}`}
                  >
                    Resultado (A − B)
                  </td>
                  <td
                    className={`px-3 py-2 text-right tabular-nums whitespace-nowrap font-bold ${
                      totales.resultado >= 0 ? 'text-brand' : 'text-red-600'
                    }`}
                  >
                    {formatearPrecio(totales.resultado)}
                    {botonCopiar(totales.resultado)}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-semibold text-gray-900 mb-2">Mes a mes</h3>
          <div className="bg-surface border border-gray-200 rounded-sm overflow-x-auto">
            <table className="w-full border-collapse min-w-[560px]">
              <thead>
                <tr className="bg-brand-light text-brand text-xs uppercase tracking-wide">
                  <th className="text-left px-3 py-2 font-semibold w-8"></th>
                  <th className="text-left px-3 py-2 font-semibold">Mes</th>
                  <th className="text-right px-3 py-2 font-semibold">Ingresos (sin IVA)</th>
                  <th className="text-right px-3 py-2 font-semibold">Gastos (sin IVA)</th>
                  <th className="text-right px-3 py-2 font-semibold">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {filas.length === 0 && (
                  <tr>
                    <td colSpan={5} className="text-center text-sm text-gray-400 py-6">
                      Sin datos todavía
                    </td>
                  </tr>
                )}
                {filas.map((f) => {
                  const expandido = mesesExpandidos.has(f.mes);
                  return (
                    <Fragment key={f.mes}>
                      <tr
                        onClick={() => toggleMes(f.mes)}
                        className="border-t border-gray-100 text-sm cursor-pointer hover:bg-brand-light"
                      >
                        <td className="px-3 py-2 text-gray-400">
                          {expandido ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </td>
                        <td className="px-3 py-2 text-gray-900">{nombreMes(f.mes)}</td>
                        <td className="px-3 py-2 text-right text-gray-700">
                          {formatearPrecio(f.ingresos)}
                        </td>
                        <td className="px-3 py-2 text-right text-gray-700">
                          {formatearPrecio(f.gastos)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-medium ${f.resultado >= 0 ? 'text-brand' : 'text-red-600'}`}
                        >
                          {formatearPrecio(f.resultado)}
                        </td>
                      </tr>
                      {expandido && (
                        <tr key={`${f.mes}-detalle`}>
                          <td></td>
                          <td colSpan={4} className="px-3 pb-4 pt-1 bg-gray-50">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1.5">
                                  Ingresos por cliente
                                </p>
                                {f.ingresosPorCliente.length === 0 ? (
                                  <p className="text-xs text-gray-400">Sin ingresos este mes</p>
                                ) : (
                                  <div className="flex flex-col gap-1">
                                    {f.ingresosPorCliente.map((item) => (
                                      <div
                                        key={item.etiqueta}
                                        className="flex justify-between text-xs"
                                      >
                                        <span className="text-gray-600 truncate">
                                          {item.etiqueta}{' '}
                                          <span className="text-gray-400">({item.n})</span>
                                        </span>
                                        <span className="text-gray-900 font-medium shrink-0 ml-2">
                                          {formatearPrecio(item.importe)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                              <div>
                                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1.5">
                                  Gastos por categoría
                                </p>
                                {f.gastosPorCategoria.length === 0 ? (
                                  <p className="text-xs text-gray-400">Sin gastos este mes</p>
                                ) : (
                                  <div className="flex flex-col gap-1">
                                    {f.gastosPorCategoria.map((item) => (
                                      <div
                                        key={item.etiqueta}
                                        className="flex justify-between text-xs"
                                      >
                                        <span className="text-gray-600 truncate">
                                          {item.etiqueta}{' '}
                                          <span className="text-gray-400">({item.n})</span>
                                        </span>
                                        <span className="text-gray-900 font-medium shrink-0 ml-2">
                                          {formatearPrecio(item.importe)}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
              {filas.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-gray-200 text-sm font-semibold">
                    <td></td>
                    <td className="px-3 py-2 text-gray-900">Total</td>
                    <td className="px-3 py-2 text-right text-gray-900">
                      {formatearPrecio(totales.ingresos)}
                    </td>
                    <td className="px-3 py-2 text-right text-gray-900">
                      {formatearPrecio(totales.gastos)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right ${totales.resultado >= 0 ? 'text-brand' : 'text-red-600'}`}
                    >
                      {formatearPrecio(totales.resultado)}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
