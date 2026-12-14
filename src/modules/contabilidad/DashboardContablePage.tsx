import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { NotebookPen, Rows3, Boxes, FileText, Wallet } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { TOOLTIP_STYLE } from '../../lib/chartStyles';
import { Select } from '../../components/ui/Select';
import { Input } from '../../components/ui/Input';
import { calcularTotales, formatearPrecio, formatearMiles } from '../finanzas/lineas';
import { GRUPOS_CATEGORIA } from '../finanzas/gastos/categorias';
import { porcentajeIva } from '../finanzas/iva';
import { normalizarTelefono } from '../clientes/types';
import { useComptaFrancia } from '../fiscalidad/useComptaFrancia';
import type { Factura } from '../finanzas/facturas/types';
import type { Presupuesto } from '../finanzas/presupuestos/types';
import type { Gasto } from '../finanzas/gastos/types';

const ACCESOS_CONTABILIDAD = [
  { to: '/contabilidad/diario', label: 'Libro diario', icon: NotebookPen },
  { to: '/contabilidad/mayor', label: 'Libro mayor', icon: Rows3 },
  { to: '/fiscalidad/resultado?ver=inmovilizado', label: 'Inmovilizado', icon: Boxes },
  { to: '/fiscalidad/resultado?ver=liasse', label: 'Liasse fiscale', icon: FileText },
];

const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

const PERIODOS = [
  { value: 'mes', label: 'Este mes' },
  { value: 'trimestre', label: 'Este trimestre' },
  { value: 'anio', label: 'Este año' },
  { value: 'personalizado', label: 'Personalizado' },
];

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function rangoPeriodo(periodo: string, desdeCustom: string, hastaCustom: string) {
  const hoy = new Date();
  if (periodo === 'personalizado') return { desde: desdeCustom, hasta: hastaCustom };
  if (periodo === 'mes') {
    return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: iso(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0)) };
  }
  if (periodo === 'trimestre') {
    const t = Math.floor(hoy.getMonth() / 3);
    return { desde: iso(new Date(hoy.getFullYear(), t * 3, 1)), hasta: iso(new Date(hoy.getFullYear(), t * 3 + 3, 0)) };
  }
  return { desde: iso(new Date(hoy.getFullYear(), 0, 1)), hasta: iso(new Date(hoy.getFullYear(), 11, 31)) };
}

function grupoDeCuenta(cuenta: string | null) {
  if (!cuenta) return null;
  return GRUPOS_CATEGORIA.find((g) => g.cuentas.includes(cuenta)) ?? null;
}

const anioActual = new Date().getFullYear();

export default function DashboardContablePage() {
  const [periodo, setPeriodo] = useState('anio');
  const [desdeCustom, setDesdeCustom] = useState(iso(new Date(anioActual, 0, 1)));
  const [hastaCustom, setHastaCustom] = useState(iso(new Date()));

  const { desde, hasta } = useMemo(() => rangoPeriodo(periodo, desdeCustom, hastaCustom), [periodo, desdeCustom, hastaCustom]);
  const { bilanActivo } = useComptaFrancia(anioActual);

  // Mismo select que el resto de consumidores de la queryKey ['facturas'] (FacturasPage,
  // Rentabilidad, ambos Dashboard, Clientes, useResultadoEjercicio...) — Tanstack Query cachea por
  // queryKey, así que si esta pantalla pidiera columnas/filtros distintos bajo la misma clave,
  // quien monte primero decidiría qué ven las demás (bug real, ya pasó una vez). El filtro de
  // estructura_anterior se aplica después, en memoria, con `facturasEurl` más abajo.
  const { data: facturas } = useQuery({
    queryKey: ['facturas'],
    queryFn: async () => {
      const { data, error } = await supabase.from('facturas').select('*').is('eliminado_en', null);
      if (error) throw error;
      return data as Factura[];
    },
  });

  // Ingresos que sí son de la EURL actual — excluye cobros de la estructura anterior a la
  // sociedad (autónomo), igual que el resto del CRM desde el 22 ago. 2026.
  const facturasEurl = useMemo(() => (facturas ?? []).filter((f) => !f.estructura_anterior), [facturas]);

  // Ingresos = dinero realmente cobrado por período — un PAGO (pagos_factura), no el
  // monto_pagado/fecha_pago de la factura (esos dos campos son el ÚLTIMO valor tecleado en
  // "Registrar pago", sobrescrito en cada pago nuevo: una factura cobrada en dos meses distintos
  // atribuía todo el importe al mes del último pago — corregido 2026-09-08, ver facturas/types.ts).
  const { data: pagos } = useQuery({
    queryKey: ['pagos_factura', 'dashboard-contable'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos_factura')
        .select('fecha, monto, facturas!inner(pais, tipo_iva, tipo, eliminado_en, estructura_anterior)')
        .is('anulado_en', null)
        .is('facturas.eliminado_en', null)
        .eq('facturas.estructura_anterior', false);
      if (error) throw error;
      return data as unknown as { fecha: string; monto: number; facturas: { pais: string | null; tipo_iva: string | null; tipo: string | null } }[];
    },
  });

  const { data: gastos } = useQuery({
    queryKey: ['gastos'],
    queryFn: async () => {
      const { data, error } = await supabase.from('gastos').select('*');
      if (error) throw error;
      return data as Gasto[];
    },
  });

  const { data: presupuestos } = useQuery({
    queryKey: ['presupuestos'],
    queryFn: async () => {
      const { data, error } = await supabase.from('presupuestos').select('*').is('eliminado_en', null);
      if (error) throw error;
      return data as Presupuesto[];
    },
  });

  const pagosPeriodo = useMemo(() => (pagos ?? []).filter((p) => p.fecha >= desde && p.fecha <= hasta), [pagos, desde, hasta]);

  const gastosPeriodo = useMemo(
    // Sin gastos pendientes de revisar: todavía no son gasto real (auditoría 2026-09-29).
    () => (gastos ?? []).filter((g) => g.estado_gasto !== 'pendiente' && g.fecha && g.fecha >= desde && g.fecha <= hasta),
    [gastos, desde, hasta],
  );

  const kpis = useMemo(() => {
    // Sin IVA (2026-09-29): el IVA cobrado o pagado se liquida con Hacienda, no es resultado — antes
    // este resultado salía con IVA (19.301 € en vez de 18.074 € en septiembre).
    const baseDePago = (p: (typeof pagosPeriodo)[number]) => {
      const pct = porcentajeIva(p.facturas.tipo_iva);
      return pct > 0 ? p.monto / (1 + pct / 100) : p.monto;
    };
    const ingresos = pagosPeriodo.reduce((s, p) => s + baseDePago(p), 0);
    const gastosTotal = gastosPeriodo.reduce((s, g) => s + (g.importe_base ?? 0), 0);
    // El IVA español (Modelo 303) y la TVA francesa (CA3) son declaraciones a administraciones
    // distintas que nunca se compensan entre sí — mezclarlas en un único saldo neto podía leerse
    // como "300€ a favor" cuando en realidad eran, p. ej., 900€ a pagar en España y 600€ a favor en
    // Francia (bug real, corregido 2026-09-10; AsistenteIvaPage ya lo hacía bien, solo para
    // Francia). Se calcula el saldo por separado para cada país.
    const saldoIvaPorPais = (pais: 'España' | 'Francia') => {
      // Francia declara la TVA al COBRO (como el Asistente de IVA); España, a la emisión.
      const repercutido =
        pais === 'Francia'
          ? pagosPeriodo
              .filter((p) => p.facturas.pais === 'Francia' && p.facturas.tipo !== 'rectificativa')
              .reduce((s, p) => s + (p.monto - baseDePago(p)), 0) +
            facturasEurl
              .filter((f) => f.pais === 'Francia' && f.tipo === 'rectificativa' && f.fecha_factura && f.fecha_factura >= desde && f.fecha_factura <= hasta)
              .reduce((s, f) => {
                const { totalSinIva, totalConIva } = calcularTotales(f.lineas);
                return s + (totalConIva - totalSinIva);
              }, 0)
          : facturasEurl
              .filter((f) => f.pais === pais && f.fecha_factura && f.fecha_factura >= desde && f.fecha_factura <= hasta)
              .reduce((s, f) => {
                const { totalSinIva, totalConIva } = calcularTotales(f.lineas);
                return s + (totalConIva - totalSinIva);
              }, 0);
      const deducible = gastosPeriodo.filter((g) => g.pais === pais).reduce((s, g) => s + (g.importe_iva ?? 0), 0);
      return { repercutido, deducible, saldo: repercutido - deducible };
    };
    const resultado = ingresos - gastosTotal;
    return {
      ingresos,
      gastos: gastosTotal,
      resultado,
      margen: ingresos > 0 ? (resultado / ingresos) * 100 : null,
      ivaEspana: saldoIvaPorPais('España'),
      ivaFrancia: saldoIvaPorPais('Francia'),
    };
  }, [pagosPeriodo, gastosPeriodo, facturasEurl, desde, hasta]);

  const evolucionMensual = useMemo(() => {
    const meses = Array.from({ length: 12 }, (_, i) => {
      const d = new Date();
      d.setDate(1);
      d.setMonth(d.getMonth() - (11 - i));
      return { anio: d.getFullYear(), mes: d.getMonth(), etiqueta: `${MESES[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}` };
    });
    return meses.map(({ anio, mes, etiqueta }) => {
      const ingresos = (pagos ?? [])
        .filter((p) => {
          const d = new Date(`${p.fecha}T00:00:00`);
          return d.getFullYear() === anio && d.getMonth() === mes;
        })
        .reduce((s, p) => s + p.monto, 0);
      const gastosMes = (gastos ?? [])
        .filter((g) => g.fecha)
        .filter((g) => {
          const d = new Date(`${g.fecha}T00:00:00`);
          return d.getFullYear() === anio && d.getMonth() === mes;
        })
        .reduce((s, g) => s + (g.importe_base ?? 0) + (g.importe_iva ?? 0), 0);
      return { mes: etiqueta, ingresos, gastos: gastosMes, resultado: ingresos - gastosMes };
    });
  }, [pagos, gastos]);

  const gastosPorCategoria = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of gastosPeriodo) {
      const grupo = grupoDeCuenta(g.cuenta_contable);
      const nombre = grupo?.nombre ?? 'Sin categoría';
      map.set(nombre, (map.get(nombre) ?? 0) + (g.importe_base ?? 0) + (g.importe_iva ?? 0));
    }
    return Array.from(map.entries())
      .map(([categoria, total]) => ({ categoria, total }))
      .sort((a, b) => b.total - a.total);
  }, [gastosPeriodo]);

  const porPais = useMemo(() => {
    const ingresosEs = pagosPeriodo.filter((p) => p.facturas.pais === 'España').reduce((s, p) => s + p.monto, 0);
    const ingresosFr = pagosPeriodo.filter((p) => p.facturas.pais === 'Francia').reduce((s, p) => s + p.monto, 0);
    const gastosEs = gastosPeriodo.filter((g) => g.pais === 'España').reduce((s, g) => s + (g.importe_base ?? 0) + (g.importe_iva ?? 0), 0);
    const gastosFr = gastosPeriodo.filter((g) => g.pais === 'Francia').reduce((s, g) => s + (g.importe_base ?? 0) + (g.importe_iva ?? 0), 0);
    return { ingresosEs, ingresosFr, gastosEs, gastosFr };
  }, [pagosPeriodo, gastosPeriodo]);

  const facturasEstado = useMemo(() => {
    const pendientes = facturasEurl.filter((f) => f.estado_cobro === 'Pendiente' || f.estado_cobro === 'Cobrada parcialmente');
    const vencidas = facturasEurl.filter((f) => f.estado_cobro === 'Vencida');
    const montoDe = (lista: Factura[]) => lista.reduce((s, f) => s + (calcularTotales(f.lineas).totalConIva - (f.monto_pagado ?? 0)), 0);
    return {
      pendientes: { count: pendientes.length, monto: montoDe(pendientes) },
      vencidas: { count: vencidas.length, monto: montoDe(vencidas) },
    };
  }, [facturasEurl]);

  const topProveedores = useMemo(() => {
    const map = new Map<string, number>();
    for (const g of gastosPeriodo) {
      const nombre = g.proveedor ?? 'Sin proveedor';
      map.set(nombre, (map.get(nombre) ?? 0) + (g.importe_base ?? 0) + (g.importe_iva ?? 0));
    }
    return Array.from(map.entries())
      .map(([proveedor, total]) => ({ proveedor, total }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [gastosPeriodo]);

  const topFacturas = useMemo(() => {
    return facturasEurl
      .filter((f) => f.fecha_factura && f.fecha_factura >= desde && f.fecha_factura <= hasta)
      .map((f) => ({ factura: f, total: calcularTotales(f.lineas).totalConIva }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [facturasEurl, desde, hasta]);

  const topClientes = useMemo(() => {
    const map = new Map<string, { nombre: string; total: number }>();
    for (const f of facturasEurl) {
      if (!f.cliente_tel) continue;
      const clave = normalizarTelefono(f.cliente_tel);
      const actual = map.get(clave) ?? { nombre: f.cliente_nombre ?? clave, total: 0 };
      actual.total += calcularTotales(f.lineas).totalConIva;
      map.set(clave, actual);
    }
    return Array.from(map.values())
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);
  }, [facturasEurl]);

  const presupuestosResumen = useMemo(() => {
    const todos = presupuestos ?? [];
    const pendientes = todos.filter((p) => p.estado === 'Pendiente');
    const aceptadosSinFacturar = todos.filter((p) => {
      if (p.estado !== 'Aceptado') return false;
      // Un orientativo no se factura (lo sustituye el presupuesto normal): contarlo duplicaba la obra
      // (auditoría 2026-09-29).
      if (p.tipo === 'orientativo') return false;
      const telAceptado = p.cliente_tel ? normalizarTelefono(p.cliente_tel) : null;
      return !facturasEurl.some(
        (f) => f.presupuesto_id === p.id || (telAceptado && f.cliente_tel && normalizarTelefono(f.cliente_tel) === telAceptado),
      );
    });
    const valorPendientes = pendientes.reduce((s, p) => s + calcularTotales(p.lineas).totalConIva, 0);
    const valorAceptadosSinFacturar = aceptadosSinFacturar.reduce((s, p) => s + calcularTotales(p.lineas).totalConIva, 0);
    return {
      pendientes: { count: pendientes.length, monto: valorPendientes },
      aceptadosSinFacturar: { count: aceptadosSinFacturar.length, monto: valorAceptadosSinFacturar },
    };
  }, [presupuestos, facturasEurl]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end gap-2 flex-wrap">
        <Select label="Período" options={PERIODOS} value={periodo} onChange={(e) => setPeriodo(e.target.value)} className="w-44" />
        {periodo === 'personalizado' && (
          <>
            <Input label="Desde" type="date" value={desdeCustom} onChange={(e) => setDesdeCustom(e.target.value)} className="w-40" />
            <Input label="Hasta" type="date" value={hastaCustom} onChange={(e) => setHastaCustom(e.target.value)} className="w-40" />
          </>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {ACCESOS_CONTABILIDAD.map((a) => (
          <Link
            key={a.to}
            to={a.to}
            className="bg-surface border border-gray-200 rounded-sm p-4 hover:border-brand flex items-center gap-2.5"
          >
            <a.icon size={16} className="text-brand shrink-0" />
            <span className="text-sm text-gray-700">{a.label}</span>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2 flex items-center gap-1.5">
            <Wallet size={13} className="text-brand" /> Trésorerie (libro diario)
          </p>
          <p className="text-2xl font-semibold text-gray-900">{formatearPrecio(bilanActivo.tresoreria)}</p>
          <p className="text-xs text-gray-400 mt-1">cuenta 512, solo Francia contabilizada</p>
        </div>
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2">Ingresos del período (sin IVA)</p>
          <p className="text-2xl font-semibold text-brand">{formatearPrecio(kpis.ingresos)}</p>
        </div>
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2">Gastos del período (sin IVA)</p>
          <p className="text-2xl font-semibold text-red-600">{formatearPrecio(kpis.gastos)}</p>
        </div>
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2">Resultado del período (sin IVA)</p>
          <p className={`text-2xl font-semibold ${kpis.resultado >= 0 ? 'text-brand' : 'text-red-600'}`}>
            {formatearPrecio(kpis.resultado)}
          </p>
          {kpis.margen != null && <p className="text-xs text-gray-400 mt-1">Margen: {kpis.margen.toFixed(0)}%</p>}
        </div>
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2">IVA / TVA del período</p>
          {/* Nunca un único saldo neto: Modelo 303 (España) y CA3 (Francia) son declaraciones
              distintas que no se compensan entre sí (bug real, corregido 2026-09-10). */}
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-gray-500">España</span>
            <span className={`text-base font-semibold ${kpis.ivaEspana.saldo >= 0 ? 'text-red-600' : 'text-brand'}`}>
              {formatearPrecio(Math.abs(kpis.ivaEspana.saldo))} {kpis.ivaEspana.saldo >= 0 ? 'a pagar' : 'a favor'}
            </span>
          </div>
          <div className="flex items-baseline justify-between mt-1">
            <span className="text-xs text-gray-500">Francia</span>
            <span className={`text-base font-semibold ${kpis.ivaFrancia.saldo >= 0 ? 'text-red-600' : 'text-brand'}`}>
              {formatearPrecio(Math.abs(kpis.ivaFrancia.saldo))} {kpis.ivaFrancia.saldo >= 0 ? 'a pagar' : 'a favor'}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2">Ingresos Francia (período)</p>
          <p className="text-2xl font-semibold text-brand">{formatearPrecio(porPais.ingresosFr)}</p>
        </div>
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2">Ingresos España (período)</p>
          <p className="text-2xl font-semibold text-gray-900">{formatearPrecio(porPais.ingresosEs)}</p>
        </div>
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2">Gastos Francia (período)</p>
          <p className="text-2xl font-semibold text-red-600">{formatearPrecio(porPais.gastosFr)}</p>
        </div>
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2">Gastos España (período)</p>
          <p className="text-2xl font-semibold text-red-600">{formatearPrecio(porPais.gastosEs)}</p>
        </div>
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm p-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
          Ingresos, gastos y resultado — últimos 12 meses
        </p>
        <ResponsiveContainer width="100%" height={260}>
          <ComposedChart data={evolucionMensual}>
            <CartesianGrid stroke="#e5e7eb" vertical={false} />
            <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={{ stroke: '#e5e7eb' }} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} width={55} tickFormatter={formatearMiles} />
            <Tooltip formatter={(valor: unknown) => `${formatearPrecio(Number(valor))}`} contentStyle={TOOLTIP_STYLE} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey="ingresos" name="Ingresos" fill="#1a5c38" radius={[2, 2, 0, 0]} />
            <Bar dataKey="gastos" name="Gastos" fill="#b91c1c" radius={[2, 2, 0, 0]} />
            <Line dataKey="resultado" name="Resultado" stroke="#4b5563" strokeWidth={2} dot={{ r: 3 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Gastos por categoría (PCG)
          </p>
          {gastosPorCategoria.length === 0 ? (
            <p className="text-sm text-gray-400 py-10 text-center">Sin gastos en este período</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(160, gastosPorCategoria.length * 32)}>
              <BarChart data={gastosPorCategoria} layout="vertical" margin={{ left: 10 }}>
                <XAxis type="number" tick={{ fontSize: 11, fill: '#6b7280' }} tickFormatter={formatearMiles} />
                <YAxis type="category" dataKey="categoria" width={150} tick={{ fontSize: 11, fill: '#374151' }} />
                <Tooltip formatter={(valor: unknown) => `${formatearPrecio(Number(valor))}`} contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="total" fill="#1a5c38" radius={[0, 2, 2, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Top 5 proveedores (gasto del período)
          </p>
          <table className="w-full border-collapse text-sm">
            <tbody>
              {topProveedores.length === 0 && (
                <tr>
                  <td className="text-center text-sm text-gray-400 py-6">Sin gastos en este período</td>
                </tr>
              )}
              {topProveedores.map((p) => (
                <tr key={p.proveedor} className="border-t border-gray-100">
                  <td className="py-1.5 text-gray-900">{p.proveedor}</td>
                  <td className="py-1.5 text-right text-gray-700">{formatearPrecio(p.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Top 5 facturas más grandes (período)
          </p>
          <table className="w-full border-collapse text-sm">
            <tbody>
              {topFacturas.length === 0 && (
                <tr>
                  <td className="text-center text-sm text-gray-400 py-6">Sin facturas en este período</td>
                </tr>
              )}
              {topFacturas.map(({ factura, total }) => (
                <tr key={factura.id} className="border-t border-gray-100">
                  <td className="py-1.5 text-gray-900">
                    {factura.numero} · {factura.cliente_nombre}
                  </td>
                  <td className="py-1.5 text-right text-gray-700">{formatearPrecio(total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Top 5 clientes por facturación (histórico)
          </p>
          <table className="w-full border-collapse text-sm">
            <tbody>
              {topClientes.length === 0 && (
                <tr>
                  <td className="text-center text-sm text-gray-400 py-6">Sin facturas todavía</td>
                </tr>
              )}
              {topClientes.map((c) => (
                <tr key={c.nombre} className="border-t border-gray-100">
                  <td className="py-1.5 text-gray-900">{c.nombre}</td>
                  <td className="py-1.5 text-right text-gray-700">{formatearPrecio(c.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Resultado por país — período
          </p>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-gray-400">Resultado Francia</p>
              <p className={`font-medium ${porPais.ingresosFr - porPais.gastosFr >= 0 ? 'text-brand' : 'text-red-600'}`}>
                {formatearPrecio((porPais.ingresosFr - porPais.gastosFr))}
              </p>
            </div>
            <div>
              <p className="text-xs text-gray-400">Resultado España</p>
              <p className={`font-medium ${porPais.ingresosEs - porPais.gastosEs >= 0 ? 'text-brand' : 'text-red-600'}`}>
                {formatearPrecio((porPais.ingresosEs - porPais.gastosEs))}
              </p>
            </div>
          </div>
        </div>

        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Cobros pendientes (todas las facturas)
          </p>
          <div className="flex flex-col gap-1.5 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Pendientes ({facturasEstado.pendientes.count})</span>
              <span className="text-amber-600 font-medium">{formatearPrecio(facturasEstado.pendientes.monto)}</span>
            </div>
            <div className="flex justify-between border-t border-gray-100 pt-1.5">
              <span className="text-gray-500">Vencidas ({facturasEstado.vencidas.count})</span>
              <span className="text-red-600 font-medium">{formatearPrecio(facturasEstado.vencidas.monto)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm p-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
          Presupuestos (todos, sin filtrar por período)
        </p>
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <p className="text-xs text-gray-400">Pendientes de respuesta ({presupuestosResumen.pendientes.count})</p>
            <p className="text-gray-900 font-medium">{formatearPrecio(presupuestosResumen.pendientes.monto)}</p>
          </div>
          <div>
            <p className="text-xs text-gray-400">Aceptados sin facturar ({presupuestosResumen.aceptadosSinFacturar.count})</p>
            <p className="text-gray-900 font-medium">{formatearPrecio(presupuestosResumen.aceptadosSinFacturar.monto)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
