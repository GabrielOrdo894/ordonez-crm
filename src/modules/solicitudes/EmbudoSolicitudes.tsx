import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { ETIQUETA_ETAPA_FUNNEL } from '../../lib/funnelTracking';
import { InfoTooltip } from '../../components/ui/InfoTooltip';
import { calcularEmbudo, conversionPorCanal, ETIQUETA_CANAL, type EventoEmbudo } from './embudo';
import type { Solicitud } from './types';

// Embudo de conversión de los últimos 90 días (2026-12-10): recorrido completo hasta el cobro,
// tiempo medio entre etapas y conversión por canal de entrada. Sin orientativos.
export function EmbudoSolicitudes({ solicitudes }: { solicitudes: Solicitud[] }) {
  const desde = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 90);
    return d.toISOString();
  }, []);

  const { data: eventos } = useQuery({
    queryKey: ['funnel_eventos', 'ultimos-90-dias-completo'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('funnel_eventos')
        .select('etapa, solicitud_id, presupuesto_id, created_at, fuente')
        .gte('created_at', desde);
      if (error) throw error;
      return data as EventoEmbudo[];
    },
  });

  // Misma queryKey y mismo select que AsistenteWebPanel/WebsFilialesPanel.
  const { data: orientativos } = useQuery({
    queryKey: ['presupuestos', 'ids-orientativos'],
    queryFn: async () => {
      const { data, error } = await supabase.from('presupuestos').select('id').eq('tipo', 'orientativo').is('eliminado_en', null);
      if (error) throw error;
      return new Set((data ?? []).map((p) => p.id as string));
    },
  });

  const { embudo, canales } = useMemo(() => {
    const lista = eventos ?? [];
    const fuentes = new Map(solicitudes.map((s) => [s.id, s.fuente]));
    return {
      embudo: calcularEmbudo(lista, orientativos, solicitudes),
      canales: conversionPorCanal(lista, fuentes, orientativos, solicitudes),
    };
  }, [eventos, orientativos, solicitudes]);

  return (
    <div className="bg-surface border border-gray-200 rounded-sm p-3 mb-6">
      {/* El tracking fino (funnel_eventos) arrancó el 11/08/2026. */}
      <p className="text-xs uppercase tracking-wide text-gray-400 font-semibold mb-2 flex items-center gap-1.5">
        Embudo de conversión · últimos 90 días
        <InfoTooltip>
          Datos desde el 11/08/2026. Sin presupuestos orientativos. Firmado, obra finalizada y factura cobrada solo
          aparecen si hay alguno registrado. Debajo de cada etapa, días de media desde la anterior.
        </InfoTooltip>
      </p>
      {embudo[0].count === 0 ? (
        <p className="text-sm text-gray-400 py-2">Sin solicitudes registradas en este período</p>
      ) : (
        <>
          <div className="flex items-stretch gap-2 flex-wrap">
            {embudo.map((e, i) => (
              <div key={e.etapa} className="flex items-center gap-2">
                <div className="min-w-[110px]">
                  <p className="text-xs text-gray-400">{ETIQUETA_ETAPA_FUNNEL[e.etapa]}</p>
                  <p className="text-lg font-semibold text-gray-900">
                    {e.count} <span className="text-xs font-normal text-gray-400">({e.pct}%)</span>
                  </p>
                  {i > 0 && (
                    <p className="text-[11px] text-gray-400">{e.diasMedios === null ? '—' : `${e.diasMedios.toLocaleString('es')} días de media`}</p>
                  )}
                </div>
                {i < embudo.length - 1 && <span className="text-gray-300">→</span>}
              </div>
            ))}
          </div>
          {canales.length > 0 && (
            <div className="mt-3 pt-3 border-t border-gray-100 overflow-x-auto">
              <p className="text-xs uppercase tracking-wide text-gray-400 font-semibold mb-1.5">Conversión por canal</p>
              <table className="text-sm w-full">
                <thead>
                  <tr className="text-xs text-gray-400 text-left">
                    <th className="font-normal py-1 pr-4">Canal</th>
                    <th className="font-normal py-1 pr-4 text-right">Entradas</th>
                    <th className="font-normal py-1 pr-4 text-right">Visita</th>
                    <th className="font-normal py-1 pr-4 text-right">Presupuesto enviado</th>
                    <th className="font-normal py-1 pr-4 text-right">Aceptado</th>
                    <th className="font-normal py-1 text-right">Conversión</th>
                  </tr>
                </thead>
                <tbody>
                  {canales.map((c) => (
                    <tr key={c.canal} className="border-t border-gray-100">
                      <td className="py-1 pr-4 text-gray-700">{ETIQUETA_CANAL[c.canal]}</td>
                      <td className="py-1 pr-4 text-right">{c.entradas}</td>
                      <td className="py-1 pr-4 text-right">{c.visitas}</td>
                      <td className="py-1 pr-4 text-right">{c.enviados}</td>
                      <td className="py-1 pr-4 text-right">{c.aceptados}</td>
                      <td className="py-1 text-right font-medium">{c.conversion}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
