import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { Table } from '../../components/ui/Table';
import { Badge } from '../../components/ui/Badge';
import { KpiRow } from '../../components/ui/Kpi';
import { diasEntreIso, hoyLocalIso, isoLocal } from '../../lib/fechas';
import { fechaEnvioPresupuesto, recordatorioQueToca, respondioTrasEnvio, type DiasRecordatorio } from './seguimiento';

// Pestaña «Seguimiento» (2026-12-10): presupuestos enviados (Pendiente), no orientativos y sin
// eliminar, con los días desde el envío y el recordatorio que toca (3, 10 o 25 días; los marcados
// «no insistir» no salen). Al abrir una fila
// se ve la ficha de seguimiento (SolicitudDetalle tipo 'seguimiento'), donde la IA solo redacta el
// borrador: el CRM no envía nada.

type PresupuestoSeguimiento = {
  id: string;
  numero: string | null;
  cliente_nombre: string | null;
  fecha_emision: string | null;
  fecha_validez: string | null;
  ultima_respuesta_cliente_fecha: string | null;
  mensaje_seguimiento_enviado_en: string | null;
};

type Fila = PresupuestoSeguimiento & { envio: string | null; dias: number | null; toca: DiasRecordatorio | null; ultimoRecordatorio: string | null };

function fecha(f: string | null) {
  if (!f) return '—';
  return new Date(f.length === 10 ? `${f}T00:00:00` : f).toLocaleDateString('es', { day: '2-digit', month: 'short', year: '2-digit' });
}

export function SeguimientoPanel({ onAbrir }: { onAbrir: (id: string, envioIso: string | null) => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ['presupuestos', 'seguimiento-enviados'],
    queryFn: async () => {
      const { data: presupuestos, error } = await supabase
        .from('presupuestos')
        .select('id, numero, cliente_nombre, fecha_emision, fecha_validez, ultima_respuesta_cliente_fecha, mensaje_seguimiento_enviado_en')
        .eq('estado', 'Pendiente')
        .neq('tipo', 'orientativo')
        .is('eliminado_en', null)
        .eq('seguimiento_concluido', false)
        .eq('seguimiento_no_insistir', false)
        .order('fecha_emision', { ascending: true });
      if (error) throw error;
      const ids = (presupuestos ?? []).map((p) => p.id);
      const enviadoEn = new Map<string, string>();
      if (ids.length > 0) {
        const { data: eventos, error: errorEventos } = await supabase
          .from('funnel_eventos')
          .select('presupuesto_id, created_at')
          .eq('etapa', 'presupuesto_enviado')
          .in('presupuesto_id', ids);
        if (errorEventos) throw errorEventos;
        for (const e of eventos ?? []) if (e.presupuesto_id) enviadoEn.set(e.presupuesto_id, isoLocal(new Date(e.created_at)));
      }
      return (presupuestos ?? []).map((p) => ({ ...p, envio_evento: enviadoEn.get(p.id) ?? null })) as (PresupuestoSeguimiento & {
        envio_evento: string | null;
      })[];
    },
  });

  const hoy = hoyLocalIso();
  const filas: Fila[] = (data ?? []).map((p) => {
    const envio = fechaEnvioPresupuesto(p.envio_evento, p.fecha_emision);
    const ultimoRecordatorio = p.mensaje_seguimiento_enviado_en ? isoLocal(new Date(p.mensaje_seguimiento_enviado_en)) : null;
    return {
      ...p,
      envio,
      dias: envio ? diasEntreIso(envio, hoy) : null,
      toca: respondioTrasEnvio(p.ultima_respuesta_cliente_fecha, envio) ? null : recordatorioQueToca(envio, hoy, ultimoRecordatorio),
      ultimoRecordatorio,
    };
  });
  const sinRespuesta = filas.filter((f) => !respondioTrasEnvio(f.ultima_respuesta_cliente_fecha, f.envio));
  const conRespuesta = filas.filter((f) => respondioTrasEnvio(f.ultima_respuesta_cliente_fecha, f.envio));
  const tocaHoy = sinRespuesta.filter((f) => f.toca !== null).length;

  const columnas = [
    { key: 'numero', label: 'Presupuesto', render: (f: Fila) => <span className="font-medium">{f.numero ?? 'S/N'}</span> },
    { key: 'cliente_nombre', label: 'Cliente', render: (f: Fila) => f.cliente_nombre || '—' },
    { key: 'envio', label: 'Enviado', sortValue: (f: Fila) => f.envio ?? '', render: (f: Fila) => fecha(f.envio) },
    { key: 'dias', label: 'Días', sortValue: (f: Fila) => f.dias ?? -1, render: (f: Fila) => (f.dias === null ? '—' : f.dias) },
    { key: 'ultimo', label: 'Último recordatorio', sortValue: (f: Fila) => f.ultimoRecordatorio ?? '', render: (f: Fila) => fecha(f.ultimoRecordatorio) },
    { key: 'validez', label: 'Válido hasta', sortValue: (f: Fila) => f.fecha_validez ?? '', render: (f: Fila) => fecha(f.fecha_validez) },
  ];

  return (
    <div>
      <KpiRow
        items={[
          { label: 'Enviados sin respuesta', valor: sinRespuesta.length },
          { label: 'Recordatorio por preparar', valor: tocaHoy, acento: tocaHoy > 0 },
          { label: 'Con respuesta del cliente', valor: conRespuesta.length },
        ]}
      />
      <p className="text-xs text-gray-400 mb-2">
        Presupuestos enviados (Pendiente, sin orientativos) que el cliente no ha contestado. A los 3, 10 y 25 días toca un
        recordatorio: cada mañana a las 8:30 se deja el borrador preparado en la ficha (o puedes generarlo con la IA) para
        copiarlo y enviarlo tú. El CRM no envía nada.
      </p>
      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden mb-6">
        <Table
          loading={isLoading}
          data={sinRespuesta}
          emptyMessage="Ningún presupuesto enviado sin respuesta"
          onRowClick={(f) => onAbrir(f.id, f.envio)}
          rowClassName={(f) => (f.toca ? 'font-semibold text-gray-900' : '')}
          columns={[
            ...columnas,
            {
              key: 'toca',
              label: 'Recordatorio',
              sortValue: (f) => f.toca ?? 0,
              render: (f) => (f.toca ? <Badge variant="pendiente">Toca el de {f.toca} días</Badge> : <span className="text-gray-400">—</span>),
            },
          ]}
        />
      </div>
      <h2 className="text-xs uppercase tracking-wide text-gray-400 font-semibold mb-2">Con respuesta del cliente ({conRespuesta.length})</h2>
      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <Table
          loading={isLoading}
          data={conRespuesta}
          emptyMessage="Ninguno"
          onRowClick={(f) => onAbrir(f.id, f.envio)}
          columns={[
            ...columnas.slice(0, 3),
            { key: 'respuesta', label: 'Respondió', sortValue: (f) => f.ultima_respuesta_cliente_fecha ?? '', render: (f) => fecha(f.ultima_respuesta_cliente_fecha) },
          ]}
        />
      </div>
    </div>
  );
}
