import { useNavigate } from 'react-router-dom';
import { Table } from '../../components/ui/Table';
import { Badge } from '../../components/ui/Badge';
import { KpiRow } from '../../components/ui/Kpi';
import { hoyLocalIso, sumarDiasIso } from '../../lib/fechas';
import { presupuestosPorCaducar, visitasSinPresupuestoEnviado } from './avisos';
import { usePresupuestosAvisos, useSolicitudesDescartadasContacto, useVisitasRealizadasAvisos } from './consultasAvisos';
import { FUENTE_LABEL, tieneRespuestaSinRevisar, type PresupuestoPendienteEnvio, type Solicitud } from './types';

// Bandeja «Hoy» (2026-12-10): todo lo que pide acción hoy en un solo sitio. No hace consultas
// propias: recibe las de SolicitudesPage (mismas queryKey que Sidebar) y usa las de Avisos
// (consultasAvisos.ts), así los números coinciden con los de las otras pestañas.

type Categoria = 'respuesta' | 'pendiente_envio' | 'visita_sin_presupuesto' | 'por_caducar' | 'nueva';

const ETIQUETA: Record<Categoria, string> = {
  respuesta: 'Respuesta del cliente',
  pendiente_envio: 'WhatsApp/SMS por enviar',
  visita_sin_presupuesto: 'Visita sin presupuesto',
  por_caducar: 'Presupuesto por caducar',
  nueva: 'Solicitud nueva',
};

const VARIANTE: Record<Categoria, 'pendiente' | 'en-espera' | 'vencida' | 'confirmada'> = {
  respuesta: 'pendiente',
  pendiente_envio: 'en-espera',
  visita_sin_presupuesto: 'vencida',
  por_caducar: 'vencida',
  nueva: 'confirmada',
};

type Fila = { id: string; categoria: Categoria; cliente: string; detalle: string; fecha: string | null; abrir: () => void };

function fecha(f: string | null) {
  if (!f) return '—';
  return new Date(f.length === 10 ? `${f}T00:00:00` : f).toLocaleDateString('es', { day: '2-digit', month: 'short', year: '2-digit' });
}

type Props = {
  solicitudes: Solicitud[];
  pendientesEnvio: PresupuestoPendienteEnvio[];
  cargando: boolean;
  onAbrirSolicitud: (id: string) => void;
  onAbrirPendiente: (id: string) => void;
};

export function HoyPanel({ solicitudes, pendientesEnvio, cargando, onAbrirSolicitud, onAbrirPendiente }: Props) {
  const navigate = useNavigate();
  const { data: visitas, isLoading: cargandoVisitas } = useVisitasRealizadasAvisos();
  const { data: presupuestos, isLoading: cargandoPresupuestos } = usePresupuestosAvisos();
  const { data: descartadas } = useSolicitudesDescartadasContacto();

  const hoy = hoyLocalIso();
  const irAPresupuesto = (id: string) => navigate('/finanzas/presupuestos', { state: { verDocId: id, verDocTipo: 'presupuesto' } });

  const respuestas: Fila[] = solicitudes.filter(tieneRespuestaSinRevisar).map((s) => ({
    id: `respuesta:${s.id}`,
    categoria: 'respuesta',
    cliente: s.nombre || s.email || 'Sin nombre',
    detalle: s.ultima_respuesta_cliente_resumen?.slice(0, 120) || '—',
    fecha: s.ultima_respuesta_cliente_fecha,
    abrir: () => onAbrirSolicitud(s.id),
  }));
  const pendientes: Fila[] = pendientesEnvio.map((p) => ({
    id: `pendiente:${p.id}`,
    categoria: 'pendiente_envio',
    cliente: p.cliente_nombre || '—',
    detalle: `Presupuesto ${p.numero ?? 'S/N'}`,
    fecha: null,
    abrir: () => onAbrirPendiente(p.id),
  }));
  const visitasSinPresupuesto: Fila[] = visitasSinPresupuestoEnviado(visitas ?? [], presupuestos ?? [], descartadas ?? []).map((v) => ({
    id: `visita:${v.id}`,
    categoria: 'visita_sin_presupuesto',
    cliente: `${v.nombre} ${v.apellidos}`.trim(),
    detalle: 'Visita realizada, falta enviar el presupuesto',
    fecha: v.fecha_visita,
    abrir: () => navigate(`/visitas/${v.id}`),
  }));
  const porCaducar: Fila[] = presupuestosPorCaducar(presupuestos ?? [], sumarDiasIso(hoy, 7)).map((p) => ({
    id: `caduca:${p.id}`,
    categoria: 'por_caducar',
    cliente: p.cliente_nombre || '—',
    detalle: `${p.numero ?? 'S/N'} · ${p.fecha_validez! < hoy ? 'caducado' : 'válido hasta'} el ${fecha(p.fecha_validez)}`,
    fecha: p.fecha_validez,
    abrir: () => irAPresupuesto(p.id),
  }));
  const nuevas: Fila[] = solicitudes
    .filter((s) => s.estado === 'Nueva')
    .map((s) => ({
      id: `nueva:${s.id}`,
      categoria: 'nueva',
      cliente: s.nombre || s.email || 'Sin nombre',
      detalle: [FUENTE_LABEL[s.fuente] ?? s.fuente, s.tipo_reforma].filter(Boolean).join(' · '),
      fecha: s.created_at,
      abrir: () => onAbrirSolicitud(s.id),
    }));

  const filas = [...respuestas, ...pendientes, ...visitasSinPresupuesto, ...porCaducar, ...nuevas];

  return (
    <div>
      <KpiRow
        items={[
          { label: 'Respuestas sin revisar', valor: respuestas.length, acento: respuestas.length > 0 },
          { label: 'WhatsApp/SMS por enviar', valor: pendientes.length, acento: pendientes.length > 0 },
          { label: 'Visitas sin presupuesto', valor: visitasSinPresupuesto.length, acento: visitasSinPresupuesto.length > 0 },
          { label: 'Caducan en 7 días o menos', valor: porCaducar.length, acento: porCaducar.length > 0 },
          { label: 'Solicitudes nuevas', valor: nuevas.length, acento: nuevas.length > 0 },
        ]}
      />
      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <Table
          loading={cargando || cargandoVisitas || cargandoPresupuestos}
          data={filas}
          emptyMessage="Nada pendiente para hoy"
          onRowClick={(f) => f.abrir()}
          columns={[
            {
              key: 'categoria',
              label: 'Qué hay que hacer',
              sortValue: (f) => ETIQUETA[f.categoria],
              render: (f) => <Badge variant={VARIANTE[f.categoria]}>{ETIQUETA[f.categoria]}</Badge>,
            },
            { key: 'cliente', label: 'Cliente', sortValue: (f) => f.cliente, render: (f) => f.cliente },
            { key: 'detalle', label: 'Detalle', sortable: false, render: (f) => <span className="line-clamp-2 max-w-md block">{f.detalle}</span> },
            { key: 'fecha', label: 'Fecha', sortValue: (f) => f.fecha ?? '', render: (f) => fecha(f.fecha) },
          ]}
        />
      </div>
    </div>
  );
}
