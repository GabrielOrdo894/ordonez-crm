import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { exportarCSV } from '../../../lib/exportarCSV';
import { hoyLocalIso } from '../../../lib/fechas';
import { formatearPrecio } from '../lineas';
import {
  cobradoDe,
  cobradoPorPresupuesto,
  faltaFacturaFinal,
  paisCodigo,
  totalConIva,
  type ContextoKpis,
  type PresupuestoLista,
} from '../presupuestos/listaKpis';
import type { FacturaParaCobro } from '../presupuestos/estadoCobro';
import type { Factura } from './types';

// Presupuestos aceptados con algún cobro y sin factura final todavía (petición de Gabriel 2026-12-14): el mismo
// criterio que el filtro «Falta factura final» de Presupuestos, visto desde «Por cobrar» y descargable.

type PresupuestoFila = PresupuestoLista & { numero: string | null; cliente_nombre: string | null };

const SELECT =
  'id, numero, cliente_nombre, estado, tipo, pais, tipo_iva, lineas, fecha_validez, documenso_signing_url, presupuesto_origen_id';

export function FaltaFacturaFinal({
  facturas,
  pagos,
  onAbrirPresupuesto,
}: {
  facturas: Factura[];
  pagos: { factura_id: string; monto: number }[];
  onAbrirPresupuesto: (id: string) => void;
}) {
  // queryKey propia: el select no coincide con el de la lista de Presupuestos.
  const { data: presupuestos } = useQuery({
    queryKey: ['presupuestos', 'falta-factura-final'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos')
        .select(SELECT)
        .eq('estado', 'Aceptado')
        .is('eliminado_en', null);
      if (error) throw error;
      return data as PresupuestoFila[];
    },
  });

  const filas = useMemo(() => {
    const dePresupuesto = facturas.filter((f) => f.presupuesto_id);
    const facturaA = new Map(dePresupuesto.map((f) => [f.id, f]));
    // Mismo cálculo que la lista de Presupuestos (cobradoPorPresupuesto): sin rectificativas.
    const cobrado = cobradoPorPresupuesto(
      pagos.map((pg) => {
        const f = facturaA.get(pg.factura_id);
        return { monto: pg.monto, facturas: f ? { presupuesto_id: f.presupuesto_id, tipo: f.tipo } : null };
      }),
    );
    const ctx: ContextoKpis = {
      hoy: hoyLocalIso(),
      cobrado,
      facturas: dePresupuesto as FacturaParaCobro[],
      convertidos: new Set(),
    };
    return (presupuestos ?? [])
      .filter((p) => faltaFacturaFinal(p, ctx))
      .map((p) => {
        const total = totalConIva(p);
        const cob = cobradoDe(p, ctx);
        return { p, total, cobrado: cob, pendiente: Math.round((total - cob) * 100) / 100 };
      })
      .sort((a, b) => (a.p.numero ?? '').localeCompare(b.p.numero ?? ''));
  }, [presupuestos, facturas, pagos]);

  if (filas.length === 0) return null;

  const descargar = () =>
    exportarCSV(
      `falta-factura-final-${hoyLocalIso()}.csv`,
      [
        { key: 'numero', label: 'Presupuesto' },
        { key: 'cliente', label: 'Cliente' },
        { key: 'pais', label: 'País' },
        { key: 'total', label: 'Total con IVA' },
        { key: 'cobrado', label: 'Cobrado' },
        { key: 'pendiente', label: 'Pendiente' },
      ],
      filas.map((f) => ({
        numero: f.p.numero,
        cliente: f.p.cliente_nombre,
        pais: paisCodigo(f.p) === 'FR' ? 'Francia' : 'España',
        total: formatearPrecio(f.total),
        cobrado: formatearPrecio(f.cobrado),
        pendiente: formatearPrecio(f.pendiente),
      })),
    );

  const sumaPendiente = filas.reduce((s, f) => s + f.pendiente, 0);

  return (
    <section className="bg-surface border border-gray-200 rounded-sm mb-4" aria-label="Falta factura final">
      <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-200 flex-wrap">
        <span className="text-xs uppercase tracking-wide text-gray-400 font-medium">Falta factura final</span>
        <span className="text-sm text-gray-500">
          {filas.length} presupuesto{filas.length === 1 ? '' : 's'} con anticipo cobrado ·{' '}
          <b className="text-gray-900 font-semibold">{formatearPrecio(sumaPendiente)}</b> pendiente de cobro
        </span>
        <button
          type="button"
          onClick={descargar}
          className="ml-auto flex items-center gap-1.5 bg-white border border-gray-200 text-gray-700 px-3 py-1.5 rounded-sm text-sm hover:border-brand"
        >
          <Download size={14} />
          Descargar listado
        </button>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs uppercase tracking-wide text-gray-400 text-left">
            <th className="px-4 py-2 font-medium">Presupuesto</th>
            <th className="px-4 py-2 font-medium">Cliente</th>
            <th className="px-4 py-2 font-medium text-right">Total</th>
            <th className="px-4 py-2 font-medium text-right">Cobrado</th>
            <th className="px-4 py-2 font-medium text-right">Pendiente</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr
              key={f.p.id}
              onClick={() => onAbrirPresupuesto(f.p.id)}
              className="border-t border-gray-100 hover:bg-brand-light cursor-pointer"
            >
              <td className="px-4 py-2 font-medium text-gray-900 whitespace-nowrap">
                {f.p.numero}
                <span className="ml-1.5 text-xs text-gray-400">{paisCodigo(f.p)}</span>
              </td>
              <td className="px-4 py-2 text-gray-600">{f.p.cliente_nombre}</td>
              <td className="px-4 py-2 text-right tabular-nums">{formatearPrecio(f.total)}</td>
              <td className="px-4 py-2 text-right tabular-nums text-gray-600">{formatearPrecio(f.cobrado)}</td>
              <td className="px-4 py-2 text-right tabular-nums font-semibold">{formatearPrecio(f.pendiente)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
