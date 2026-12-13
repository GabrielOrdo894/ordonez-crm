import { CalendarCheck, Clock3, Send } from 'lucide-react';
import { Badge, estadoToVariant } from '../../components/ui/Badge';
import { AccionesFila, type AccionRapida } from '../../components/ui/AccionesFila';
import type { AccionMenu } from '../../components/ui/DropdownMenu';
import { formatearTelefonoVisual } from '../clientes/types';
import { IdiomaEtiqueta } from './IdiomaEtiqueta';
import { confirmacionCliente, cuentaAtras, duracionMin, estadoVisible } from './semanaVisitas';
import { textoEnvioProgramado, type Visita } from './types';

const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

type Props = {
  visita: Visita;
  ahora: Date;
  hoy: string;
  seleccionada: boolean;
  onToggle: () => void;
  onAbrir: () => void;
  rapidas: AccionRapida[];
  menu: AccionMenu[];
};

// Fila en tarjeta de la tabla de visitas (propuesta 3): día grande, cliente con idioma, lugar,
// estado con el dato de confirmación al cliente y cuenta atrás.
export function VisitaFilaTarjeta({ visita: v, ahora, hoy, seleccionada, onToggle, onAbrir, rapidas, menu }: Props) {
  const d = new Date(`${v.fecha_visita}T00:00:00`);
  const estado = estadoVisible(v.estado);
  const conf = confirmacionCliente(v);
  const pasada = (v.fecha_visita ?? '') < hoy;
  const hora = v.hora_visita?.slice(0, 5);
  const fin = v.hora_fin_visita?.slice(0, 5);

  return (
    <div
      onClick={onAbrir}
      className={`group grid grid-cols-[18px_64px_1fr_auto] md:grid-cols-[18px_88px_1.15fr_1fr_190px_120px_auto] items-center gap-3 md:gap-4 rounded-sm border bg-surface px-4 py-3 cursor-pointer transition-colors hover:border-brand ${
        seleccionada ? 'border-brand' : 'border-gray-200'
      }`}
    >
      <input
        type="checkbox"
        checked={seleccionada}
        onChange={onToggle}
        onClick={(e) => e.stopPropagation()}
        aria-label={`Seleccionar la visita de ${v.nombre} ${v.apellidos}`}
        className="accent-brand"
      />

      <div className="border-r border-gray-200 pr-3">
        <b className="block text-[22px] font-semibold leading-none tabular-nums text-gray-900">{d.getDate()}</b>
        <span className="text-[11px] uppercase tracking-wide text-gray-400">
          {DIAS[d.getDay()]} · {MESES[d.getMonth()]}
        </span>
      </div>

      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-900">
          <span className="truncate">
            {v.nombre} {v.apellidos}
          </span>
          <IdiomaEtiqueta idioma={v.idioma} />
        </p>
        <p className="mt-0.5 text-xs text-gray-600 tabular-nums">
          {hora ?? '—'}
          {fin ? `–${fin}` : ''} · {formatearTelefonoVisual(v.telefono)}
        </p>
      </div>

      <div className="hidden md:block min-w-0">
        <p className="text-sm font-medium text-gray-900 truncate">
          {v.zona || '—'} {v.pais && <span className="text-xs font-normal text-gray-400">{v.pais}</span>}
        </p>
        <p className="mt-0.5 text-xs text-gray-600 truncate">
          {v.tipo || 'Sin tipo'} · {duracionMin(v)} min{v.empleado ? ` · ${v.empleado}` : ''}
        </p>
      </div>

      <div className="hidden md:block">
        <Badge variant={estadoToVariant(estado)}>{estado}</Badge>
        <p className="mt-1 flex items-center gap-1.5 text-[11.5px] text-gray-400">
          {conf.tipo === 'enviada' && (
            <>
              <Send size={12} className="text-brand" /> Confirmación enviada
            </>
          )}
          {conf.tipo === 'programada' && (
            <>
              <Clock3 size={12} className="text-brand" /> Programada · {textoEnvioProgramado(conf.cuando)}
            </>
          )}
          {conf.tipo === 'sin' && estado === 'Pendiente' && 'Sin confirmación al cliente'}
        </p>
      </div>

      <div className="hidden md:block text-right">
        <b className={`block text-[13px] font-semibold ${pasada ? 'text-gray-400' : 'text-brand'}`}>{cuentaAtras(v, ahora)}</b>
        <small className="inline-flex items-center gap-1 text-gray-400">
          {v.google_event_id ? (
            <>
              <CalendarCheck size={11} /> en Google Calendar
            </>
          ) : (
            'sin evento'
          )}
        </small>
      </div>

      <AccionesFila rapidas={rapidas} menu={menu} />
    </div>
  );
}
