import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Copy as CopyIcon } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { registrarEventoFunnel } from '../../lib/funnelTracking';
import { hoyLocalIso } from '../../lib/fechas';
import { useToast } from '../../hooks/useToast';
import { useConfirmar } from '../../hooks/useConfirm';
import { Button } from '../../components/ui/Button';
import { buscarCoincidencias, ETIQUETA_MOTIVO, notaUnion, type MotivoCoincidencia } from './duplicados';
import { ETIQUETA_ESTADO_SOLICITUD, type EstadoSolicitud, type Solicitud } from './types';

// Aviso de posibles duplicados en la ficha de una solicitud (2026-12-10): otra solicitud, visita o
// presupuesto con el mismo teléfono o email. «Unir» vincula la visita/presupuesto a esta solicitud
// y, si la coincidencia es otra solicitud, la marca como Eliminada con nota (igual que el borrado
// del módulo: también se borra su rastro en el embudo y se registra aquí lo que aporta).

type SolicitudCand = {
  id: string;
  nombre: string | null;
  telefono: string | null;
  email: string | null;
  estado: EstadoSolicitud;
  created_at: string;
  fuente: string;
  visita_id: string | null;
  presupuesto_vinculado_id: string | null;
  notas: string | null;
};
type VisitaCand = { id: string; nombre: string; apellidos: string | null; telefono: string | null; email: string | null; fecha_visita: string | null };
type PresupuestoCand = { id: string; numero: string | null; cliente_nombre: string | null; telefono: string | null; email: string | null; estado: string };

type Coincidencia =
  | { tipo: 'solicitud'; id: string; motivo: MotivoCoincidencia; fila: SolicitudCand }
  | { tipo: 'visita'; id: string; motivo: MotivoCoincidencia; fila: VisitaCand }
  | { tipo: 'presupuesto'; id: string; motivo: MotivoCoincidencia; fila: PresupuestoCand };

function fecha(f: string | null) {
  if (!f) return 'sin fecha';
  return new Date(f.length === 10 ? `${f}T00:00:00` : f).toLocaleDateString('es', { day: '2-digit', month: 'short', year: '2-digit' });
}

type Props = { solicitud: Solicitud; onAbrirSolicitud?: (id: string) => void };

export function DuplicadosAviso({ solicitud, onAbrirSolicitud }: Props) {
  const toast = useToast();
  const confirmar = useConfirmar();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const hayContacto = !!(solicitud.telefono || solicitud.email);

  const { data: solicitudes } = useQuery({
    queryKey: ['solicitudes', 'contacto-duplicados'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('solicitudes')
        .select('id, nombre, telefono, email, estado, created_at, fuente, visita_id, presupuesto_vinculado_id, notas')
        .neq('estado', 'Eliminada');
      if (error) throw error;
      return data as SolicitudCand[];
    },
    enabled: hayContacto,
  });
  const { data: visitas } = useQuery({
    queryKey: ['visitas', 'contacto-duplicados'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('visitas')
        .select('id, nombre, apellidos, telefono, email, fecha_visita')
        .is('eliminado_en', null);
      if (error) throw error;
      return data as VisitaCand[];
    },
    enabled: hayContacto,
  });
  const { data: presupuestos } = useQuery({
    queryKey: ['presupuestos', 'contacto-duplicados'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos')
        .select('id, numero, cliente_nombre, cliente_tel, cliente_email, estado')
        .is('eliminado_en', null);
      if (error) throw error;
      return (data ?? []).map((p) => ({
        id: p.id,
        numero: p.numero,
        cliente_nombre: p.cliente_nombre,
        telefono: p.cliente_tel,
        email: p.cliente_email,
        estado: p.estado,
      })) as PresupuestoCand[];
    },
    enabled: hayContacto,
  });

  const contacto = { id: solicitud.id, telefono: solicitud.telefono, email: solicitud.email };
  const coincidencias: Coincidencia[] = [
    ...buscarCoincidencias(contacto, solicitudes ?? []).map((f) => ({ tipo: 'solicitud' as const, id: f.id, motivo: f.motivo, fila: f })),
    ...buscarCoincidencias(contacto, visitas ?? [])
      .filter((f) => f.id !== solicitud.visita_id)
      .map((f) => ({ tipo: 'visita' as const, id: f.id, motivo: f.motivo, fila: f })),
    ...buscarCoincidencias(contacto, presupuestos ?? [])
      .filter((f) => f.id !== solicitud.presupuesto_vinculado_id)
      .map((f) => ({ tipo: 'presupuesto' as const, id: f.id, motivo: f.motivo, fila: f })),
  ];

  const nombreAqui = solicitud.nombre || solicitud.email || 'esta solicitud';

  const unirMutation = useMutation({
    mutationFn: async (c: Coincidencia) => {
      const patch: Record<string, unknown> = {};
      let visitaNueva: string | null = null;
      let presupuestoNuevo: string | null = null;
      if (c.tipo === 'visita') visitaNueva = c.id;
      if (c.tipo === 'presupuesto') presupuestoNuevo = c.id;
      if (c.tipo === 'solicitud') {
        if (!solicitud.visita_id && c.fila.visita_id) visitaNueva = c.fila.visita_id;
        if (!solicitud.presupuesto_vinculado_id && c.fila.presupuesto_vinculado_id) presupuestoNuevo = c.fila.presupuesto_vinculado_id;
      }
      if (visitaNueva) patch.visita_id = visitaNueva;
      if (presupuestoNuevo) patch.presupuesto_vinculado_id = presupuestoNuevo;
      // Vincular visita o presupuesto es aceptación, mismo criterio que los desplegables de la ficha.
      if (visitaNueva || presupuestoNuevo) patch.estado = 'Aceptada';
      if (Object.keys(patch).length > 0) {
        const { error } = await supabase.from('solicitudes').update(patch).eq('id', solicitud.id);
        if (error) throw error;
      }

      let fechaVisita: string | null = null;
      if (visitaNueva) {
        const { data: v, error } = await supabase.from('visitas').select('fecha_visita').eq('id', visitaNueva).maybeSingle();
        if (error) throw error;
        fechaVisita = v?.fecha_visita ?? null;
      }

      if (c.tipo === 'solicitud') {
        const { error } = await supabase
          .from('solicitudes')
          .update({ estado: 'Eliminada', notas: notaUnion(c.fila.notas, hoyLocalIso(), nombreAqui) })
          .eq('id', c.id);
        if (error) throw error;
        // Igual que «Eliminar solicitud(es)» en SolicitudesPage: la eliminada deja de contar en el embudo.
        const { error: errorFunnel } = await supabase.from('funnel_eventos').delete().eq('solicitud_id', c.id);
        if (errorFunnel) throw errorFunnel;
        if (c.fila.estado !== 'Nueva') {
          await registrarEventoFunnel('solicitud_respondida', { solicitudId: solicitud.id, fuente: solicitud.fuente });
        }
      }
      if (presupuestoNuevo) {
        await registrarEventoFunnel('solicitud_respondida', { solicitudId: solicitud.id, fuente: solicitud.fuente });
        await registrarEventoFunnel('solicitud_vinculada_presupuesto', {
          solicitudId: solicitud.id,
          presupuestoId: presupuestoNuevo,
          fuente: solicitud.fuente,
        });
      }
      // «Visita agendada» solo cuenta visitas con fecha (misma regla que el resto del módulo).
      if (visitaNueva && fechaVisita) {
        await registrarEventoFunnel('visita_agendada', { solicitudId: solicitud.id, fuente: solicitud.fuente });
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['solicitudes'] });
      queryClient.invalidateQueries({ queryKey: ['funnel_eventos'] });
      toast.success('Unido');
    },
    onError: (error) => toast.error(error.message),
  });

  const unir = async (c: Coincidencia) => {
    const texto =
      c.tipo === 'solicitud'
        ? `¿Unir la otra solicitud de ${c.fila.nombre || c.fila.email || 'este cliente'} con esta? Su visita y presupuesto vinculados pasan aquí si esta no los tiene, y la otra queda como Eliminada con una nota.`
        : c.tipo === 'visita'
          ? '¿Vincular esta visita a la solicitud? La solicitud pasa a Aceptada.'
          : '¿Vincular este presupuesto a la solicitud? La solicitud pasa a Aceptada.';
    if (await confirmar(texto)) unirMutation.mutate(c);
  };

  if (coincidencias.length === 0) return null;

  const yaTieneVisita = !!solicitud.visita_id;
  const yaTienePresupuesto = !!solicitud.presupuesto_vinculado_id;

  return (
    <div className="bg-amber-50 border border-amber-200 rounded-sm p-3 mb-5 text-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-amber-800 mb-2 flex items-center gap-1.5">
        <CopyIcon size={13} />
        Posible duplicado ({coincidencias.length})
      </p>
      <ul className="space-y-1.5">
        {coincidencias.map((c) => {
          const bloqueado = (c.tipo === 'visita' && yaTieneVisita) || (c.tipo === 'presupuesto' && yaTienePresupuesto);
          const abrir = () => {
            if (c.tipo === 'solicitud') onAbrirSolicitud?.(c.id);
            else if (c.tipo === 'visita') navigate(`/visitas/${c.id}`);
            else navigate('/finanzas/presupuestos', { state: { verDocId: c.id, verDocTipo: 'presupuesto' } });
          };
          const descripcion =
            c.tipo === 'solicitud'
              ? `Solicitud de ${c.fila.nombre || c.fila.email || 'sin nombre'} · ${fecha(c.fila.created_at)} · ${ETIQUETA_ESTADO_SOLICITUD[c.fila.estado]}`
              : c.tipo === 'visita'
                ? `Visita de ${[c.fila.nombre, c.fila.apellidos].filter(Boolean).join(' ')} · ${fecha(c.fila.fecha_visita)}`
                : `Presupuesto ${c.fila.numero ?? 'S/N'} · ${c.fila.cliente_nombre || '—'} · ${c.fila.estado}`;
          return (
            <li key={`${c.tipo}:${c.id}`} className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-amber-900">
                <button onClick={abrir} className="text-brand hover:underline font-medium text-left">
                  {descripcion}
                </button>
                <span className="text-amber-700"> · {ETIQUETA_MOTIVO[c.motivo]}</span>
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={unirMutation.isPending || bloqueado}
                title={bloqueado ? 'Esta solicitud ya tiene una vinculada; cámbiala desde Gestión' : undefined}
                onClick={() => unir(c)}
              >
                Unir
              </Button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
