import { useEffect, useMemo, useState, type CSSProperties, type DragEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Plus, Users } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { notaSistema } from '../../lib/notaSistema';
import { sincronizarGoogleCalendarVisita } from '../../lib/googleCalendar';
import { sumarMinutos } from '../../lib/horas';
import { hoyLocalIso, sumarDiasIso } from '../../lib/fechas';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { Button } from '../../components/ui/Button';
import { IdiomaEtiqueta } from './IdiomaEtiqueta';
import { VisitaTooltip } from './VisitaTooltip';
import {
  ESTADOS_VISIBLES,
  agruparSemana,
  duracionMin,
  estadoVisible,
  franjaDeHora,
  idiomaVisita,
  lunesDe,
  rangoSemana,
  resumenSemana,
  type Franja,
} from './semanaVisitas';
import type { EstadoVisita, Visita } from './types';

const DIAS = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
// Hora que toma una visita arrastrada a la otra franja (horarios por defecto de visita: 12:00 / 18:00).
const HORA_POR_FRANJA: Record<Franja, string> = { manana: '12:00', tarde: '18:00' };

// Colores por estado, con los mismos tokens que el Badge (siguen el modo oscuro).
const ESTILO_ESTADO: Record<EstadoVisita, { clase: string; style?: CSSProperties }> = {
  Pendiente: {
    clase: 'border-amber-500',
    style: { backgroundColor: 'rgb(var(--badge-pendiente-bg))', color: 'rgb(var(--badge-pendiente-text))' },
  },
  Realizada: { clase: 'bg-brand-light text-brand border-brand' },
  Cancelada: { clase: 'bg-gray-50 text-gray-500 border-gray-300 line-through opacity-60' },
};

type Props = {
  visitas: Visita[];
  lunes: string;
  onCambiarSemana: (lunes: string) => void;
  onVer: (v: Visita) => void;
  onNuevaVisita: (fecha: string) => void;
};

// Calendario semanal de la propuesta 9: lunes a sábado, cada día partido en mañana y tarde, un único
// carril «Equipo» (da igual quién vaya). Arrastrar una visita pendiente a otro día o franja la
// reprograma (como hacía la vista semanal anterior).
export function SemanaEquipo({ visitas, lunes, onCambiarSemana, onVer, onNuevaVisita }: Props) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';
  const hoy = hoyLocalIso();

  const [filtroEstado, setFiltroEstado] = useState<'Todos' | EstadoVisita>('Todos');
  const [filtroIdioma, setFiltroIdioma] = useState<'Todos' | 'FR' | 'ES'>('Todos');
  const [hover, setHover] = useState<{ visita: Visita; rect: DOMRect } | null>(null);
  // Propuesta 9: los bloques crecen desde la izquierda solo al entrar en el calendario, no al cambiar de
  // semana ni de filtro (como en la maqueta).
  const [entrando, setEntrando] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setEntrando(false), 2000);
    return () => window.clearTimeout(t);
  }, []);
  let ordenBloque = 0;

  const filtradas = useMemo(
    () =>
      visitas.filter(
        (v) =>
          (filtroEstado === 'Todos' || estadoVisible(v.estado) === filtroEstado) &&
          (filtroIdioma === 'Todos' || idiomaVisita(v.idioma) === filtroIdioma),
      ),
    [visitas, filtroEstado, filtroIdioma],
  );
  const { dias, domingo } = useMemo(() => agruparSemana(filtradas, lunes), [filtradas, lunes]);
  const resumen = useMemo(() => resumenSemana(filtradas, lunes), [filtradas, lunes]);
  const horas = useMemo(
    () =>
      dias
        .flatMap((d) => [...d.manana, ...d.tarde])
        .filter((v) => estadoVisible(v.estado) !== 'Cancelada')
        .reduce((total, v) => total + duracionMin(v), 0) / 60,
    [dias],
  );

  // Misma vía que la vista semanal anterior y que Reprogramar: fecha/hora nuevas manteniendo la
  // duración, Calendar sincronizado con aviso de reprogramación y nota de sistema.
  const reprogramarMutation = useMutation({
    mutationFn: async ({ visita, fecha, hora }: { visita: Visita; fecha: string; hora: string }) => {
      if (estadoVisible(visita.estado) !== 'Pendiente') throw new Error('Solo se pueden mover visitas pendientes.');
      const horaFin = sumarMinutos(hora, duracionMin(visita));
      if (horaFin <= hora) throw new Error('La visita no puede terminar después de medianoche.');
      const { error } = await supabase
        .from('visitas')
        .update({ fecha_visita: fecha, hora_visita: hora, hora_fin_visita: horaFin })
        .eq('id', visita.id);
      if (error) throw error;
      return { fecha, hora, horaFin };
    },
    onSuccess: async ({ fecha, hora, horaFin }, { visita }) => {
      const avisos = await sincronizarGoogleCalendarVisita({
        visitaId: visita.id,
        googleEventId: visita.google_event_id,
        visita: { ...visita, fecha_visita: fecha, hora_visita: hora, hora_fin_visita: horaFin },
        notificar: true,
        motivoNotificacion: 'reprogramacion',
      });
      avisos.forEach((aviso) => toast.warning(`Visita movida, pero ${aviso.charAt(0).toLowerCase()}${aviso.slice(1)}`));
      try {
        await notaSistema(visita.id, `Visita reprogramada a ${fecha} ${hora} (arrastrada en el calendario) por ${nombreUsuarioActual}`);
      } catch (e) {
        toast.warning(`No se pudo anotar el cambio en el historial: ${(e as Error).message}`);
      }
      queryClient.invalidateQueries({ queryKey: ['visitas'] });
      toast.success('Visita reprogramada');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const soltar = (e: DragEvent<HTMLDivElement>, fecha: string, franja: Franja) => {
    e.preventDefault();
    const visita = visitas.find((v) => v.id === e.dataTransfer.getData('text/plain'));
    if (!visita) return;
    const horaActual = visita.hora_visita?.slice(0, 5);
    const hora = horaActual && franjaDeHora(horaActual) === franja ? horaActual : HORA_POR_FRANJA[franja];
    if (visita.fecha_visita === fecha && horaActual === hora) return;
    reprogramarMutation.mutate({ visita, fecha, hora });
  };

  const chip = (activo: boolean) =>
    `inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
      activo ? 'border-brand-dark bg-brand-dark text-white' : 'border-gray-200 bg-surface text-gray-600 hover:border-brand-hover'
    }`;

  const bloque = (v: Visita) => {
    const estado = estadoVisible(v.estado);
    const est = ESTILO_ESTADO[estado];
    const movible = estado === 'Pendiente';
    const orden = ordenBloque++;
    return (
      <div
        key={v.id}
        draggable={movible}
        onDragStart={(e) => {
          setHover(null);
          e.dataTransfer.setData('text/plain', v.id);
        }}
        onClick={() => onVer(v)}
        onMouseEnter={(e) => setHover({ visita: v, rect: e.currentTarget.getBoundingClientRect() })}
        onMouseLeave={() => setHover(null)}
        className={`${entrando ? 'anim-bloque-semana ' : ''}rounded-sm border px-1.5 py-1 text-[11px] leading-tight cursor-pointer overflow-hidden hover:shadow-sm ${est.clase} ${
          movible ? 'active:cursor-grabbing' : ''
        }`}
        style={entrando ? { ...est.style, animationDelay: `${orden * 35}ms` } : est.style}
      >
        <p className="flex items-center gap-1 font-semibold tabular-nums whitespace-nowrap">
          <IdiomaEtiqueta idioma={v.idioma} compacta />
          {v.hora_visita?.slice(0, 5) ?? '—'}
        </p>
        <p className="truncate opacity-80">
          {(v.apellidos || v.nombre).split(' ')[0]}
          {v.zona ? ` · ${v.zona}` : ''}
        </p>
      </div>
    );
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-label="Semana anterior"
          onClick={() => onCambiarSemana(sumarDiasIso(lunes, -7))}
          className="grid h-8 w-8 place-items-center rounded-sm border border-gray-200 bg-surface text-gray-600 hover:text-gray-900"
        >
          <ChevronLeft size={15} />
        </button>
        <button
          type="button"
          aria-label="Semana siguiente"
          onClick={() => onCambiarSemana(sumarDiasIso(lunes, 7))}
          className="grid h-8 w-8 place-items-center rounded-sm border border-gray-200 bg-surface text-gray-600 hover:text-gray-900"
        >
          <ChevronRight size={15} />
        </button>
        <h3 className="mx-1.5 text-[15px] font-semibold text-gray-900">{rangoSemana(lunes)}</h3>
        <Button variant="secondary" onClick={() => onCambiarSemana(lunesDe(hoy))}>
          Hoy
        </Button>
        <span className="flex-1" />
        {(['Todos', ...ESTADOS_VISIBLES] as const).map((e) => (
          <button key={e} type="button" aria-pressed={filtroEstado === e} onClick={() => setFiltroEstado(e)} className={chip(filtroEstado === e)}>
            {e}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-gray-200" />
        {(
          [
            ['Todos', 'Todos'],
            ['FR', 'FR · Français'],
            ['ES', 'ES · Español'],
          ] as const
        ).map(([valor, texto]) => (
          <button
            key={valor}
            type="button"
            aria-pressed={filtroIdioma === valor}
            onClick={() => setFiltroIdioma(valor)}
            className={chip(filtroIdioma === valor)}
          >
            {texto}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-sm border border-gray-200 bg-surface">
        <div className="min-w-[1000px]">
          <div className="grid grid-cols-[170px_repeat(6,1fr)]">
            <div className="px-3 py-2 text-[11.5px] text-gray-400">Equipo</div>
            {dias.map((d, i) => {
              const esHoy = d.fecha === hoy;
              return (
                <div key={d.fecha} className={`group/dia border-l border-gray-200 px-2.5 py-2 text-[11.5px] ${esHoy ? 'bg-brand-light' : ''}`}>
                  <div className="flex items-center justify-between">
                    <b className={`text-[13px] font-semibold ${esHoy ? 'text-brand' : 'text-gray-900'}`}>
                      {DIAS[i]} {Number(d.fecha.slice(8))}
                    </b>
                    {d.fecha >= hoy && (
                      <button
                        type="button"
                        title="Nueva visita este día"
                        aria-label={`Nueva visita el ${DIAS[i]} ${Number(d.fecha.slice(8))}`}
                        onClick={() => onNuevaVisita(d.fecha)}
                        className="invisible text-gray-400 hover:text-brand group-hover/dia:visible focus:visible"
                      >
                        <Plus size={14} />
                      </button>
                    )}
                  </div>
                  <div className="mt-0.5 grid grid-cols-2 text-[9.5px] text-gray-400">
                    <span>Mañana</span>
                    <span>Tarde</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid min-h-[96px] grid-cols-[170px_repeat(6,1fr)] border-t border-gray-200">
            <div className="flex items-start gap-2.5 p-3">
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand text-white">
                <Users size={14} />
              </span>
              <div className="text-xs">
                <b className="block text-sm font-semibold text-gray-900">Equipo</b>
                <span className="block text-gray-400">
                  {resumen.total} visitas · {horas.toLocaleString('es', { maximumFractionDigits: 1 })} h
                </span>
                <span className="block text-gray-400">
                  {resumen.fr} FR · {resumen.es} ES
                </span>
              </div>
            </div>
            {dias.map((d) => (
              <div key={d.fecha} className={`grid grid-cols-2 border-l border-gray-200 ${d.fecha === hoy ? 'bg-brand-light/40' : ''}`}>
                {(['manana', 'tarde'] as const).map((franja) => (
                  <div
                    key={franja}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => soltar(e, d.fecha, franja)}
                    className={`flex flex-col gap-1.5 p-1.5 ${franja === 'tarde' ? 'border-l border-gray-100' : ''}`}
                  >
                    {d[franja].map(bloque)}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-3.5 text-xs text-gray-600">
        {ESTADOS_VISIBLES.map((e) => (
          <span key={e} className="flex items-center gap-1.5">
            <i className={`inline-block h-2.5 w-2.5 rounded-[3px] border ${ESTILO_ESTADO[e].clase}`} style={ESTILO_ESTADO[e].style} />
            {e}
          </span>
        ))}
        <span className="flex items-center gap-1.5">
          <IdiomaEtiqueta idioma="Français" compacta /> francés
          <IdiomaEtiqueta idioma="Español" compacta /> español
        </span>
        <span className="ml-auto text-gray-400">
          {domingo.length > 0
            ? `${domingo.length} visita${domingo.length > 1 ? 's' : ''} el domingo (no se muestra${domingo.length > 1 ? 'n' : ''} en la rejilla)`
            : 'Mañana hasta las 15:00 · arrastra una visita pendiente para reprogramarla'}
        </span>
      </div>

      {hover && <VisitaTooltip visita={hover.visita} rect={hover.rect} />}
    </div>
  );
}
