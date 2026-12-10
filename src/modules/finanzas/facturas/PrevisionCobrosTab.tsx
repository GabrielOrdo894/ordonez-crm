import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../../lib/supabase';
import { fechaCorta, hoyLocalIso, sumarDiasIso } from '../../../lib/fechas';
import { KpiRow } from '../../../components/ui/Kpi';
import { formatearPrecio } from '../lineas';
import type { Factura } from './types';
import {
  calcularPrevision,
  DIAS_PREVISION,
  type CobroPrevisto,
  type PagoPrevision,
  type PresupuestoPrevision,
} from './previsionCobros';

type PrevisionCobrosProps = {
  facturas: Factura[];
  onAbrirFactura: (id: string) => void;
  onAbrirPresupuesto: (id: string) => void;
};

// Previsión de cobros a 90 días por semanas (2026-12-10). Los cálculos viven en previsionCobros.ts.
export function PrevisionCobros({ facturas, onAbrirFactura, onAbrirPresupuesto }: PrevisionCobrosProps) {
  const { data: pagos, isLoading: cargandoPagos } = useQuery({
    queryKey: ['pagos_factura', 'prevision'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos_factura')
        .select('factura_id, monto')
        .is('anulado_en', null);
      if (error) throw error;
      return data as PagoPrevision[];
    },
  });

  const { data: presupuestos, isLoading: cargandoPresupuestos } = useQuery({
    queryKey: ['presupuestos', 'prevision-plan-pago'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos')
        .select('id, numero, cliente_nombre, estado, tipo, avenant_de_id, plan_pago')
        .eq('estado', 'Aceptado')
        .is('eliminado_en', null);
      if (error) throw error;
      return data as PresupuestoPrevision[];
    },
  });

  const hoy = hoyLocalIso();
  const prevision = useMemo(
    () => calcularPrevision(facturas, pagos ?? [], presupuestos ?? [], hoy),
    [facturas, pagos, presupuestos, hoy],
  );

  if (cargandoPagos || cargandoPresupuestos) return <p className="text-sm text-gray-400">Cargando previsión…</p>;

  const en30 = sumarDiasIso(hoy, 30);
  const proximos30 = prevision.semanas
    .flatMap((s) => s.cobros)
    .filter((c) => c.fecha <= en30)
    .reduce((s, c) => s + c.importe, 0);

  const abrir = (c: CobroPrevisto) =>
    c.origen === 'factura' ? onAbrirFactura(c.id) : onAbrirPresupuesto(c.id.split(':')[0]);

  const filas = (cobros: CobroPrevisto[]) => (
    <ul className="divide-y divide-gray-100">
      {cobros.map((c) => (
        <li key={c.id}>
          <button
            onClick={() => abrir(c)}
            className="w-full flex items-center justify-between gap-3 px-3 py-1.5 text-left text-sm hover:bg-brand-light"
          >
            <span className="min-w-0">
              <span className="font-medium text-gray-900">{c.numero ?? '—'}</span>
              <span className="text-gray-500"> · {c.cliente ?? '—'}</span>
              <span className="block text-xs text-gray-400 truncate">
                {c.concepto} · {c.origen === 'factura' ? 'vence' : 'previsto'} {fechaCorta(c.fecha)}
              </span>
            </span>
            <span className="text-gray-800 shrink-0">{formatearPrecio(c.importe)}</span>
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="flex flex-col gap-4">
      <KpiRow
        items={[
          { label: 'Atrasado (vencido sin cobrar)', valor: formatearPrecio(prevision.totalAtrasado), acento: prevision.totalAtrasado > 0 },
          { label: 'Próximos 30 días', valor: formatearPrecio(proximos30) },
          { label: `Total a ${DIAS_PREVISION} días (con atrasado)`, valor: formatearPrecio(prevision.total), acento: true },
        ]}
      />
      <p className="text-xs text-gray-500">
        Importes con IVA. Facturas con saldo pendiente por su vencimiento (descontados cobros y rectificativas) y
        plazos de planes de pago con fecha prevista que aún no tienen factura. Sin facturas eliminadas, rectificativas
        ni de la estructura anterior.
      </p>

      {prevision.atrasado.length > 0 && (
        <section className="bg-surface border border-amber-200 rounded-sm overflow-hidden">
          <p className="flex justify-between bg-amber-50 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-amber-800">
            <span>Atrasado</span>
            <span>{formatearPrecio(prevision.totalAtrasado)}</span>
          </p>
          {filas(prevision.atrasado)}
        </section>
      )}

      <section className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        {prevision.semanas.map((s) => (
          <div key={s.inicio} className="border-b border-gray-200 last:border-0">
            <p className="flex justify-between px-3 py-2 text-xs font-semibold uppercase tracking-wide text-gray-500 bg-gray-50">
              <span>
                Semana del {fechaCorta(s.inicio)} al {fechaCorta(s.fin)}
              </span>
              <span className={s.total > 0 ? 'text-gray-900' : 'text-gray-400'}>
                {s.total > 0 ? formatearPrecio(s.total) : '—'}
              </span>
            </p>
            {s.cobros.length > 0 && filas(s.cobros)}
          </div>
        ))}
      </section>
    </div>
  );
}
