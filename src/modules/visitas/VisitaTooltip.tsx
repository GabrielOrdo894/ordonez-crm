import { CalendarCheck, Clock3, MapPin, Phone, Send } from 'lucide-react';
import { Badge, estadoToVariant } from '../../components/ui/Badge';
import { fechaVisitaLarga } from '../../lib/fechas';
import { formatearTelefonoVisual } from '../clientes/types';
import { IdiomaEtiqueta } from './IdiomaEtiqueta';
import { confirmacionCliente, estadoVisible } from './semanaVisitas';
import { textoEnvioProgramado, type Visita } from './types';

const ANCHO = 300;

// Detalle completo de una visita al pasar el ratón por su bloque del calendario. Posición fija
// (fuera del contenedor con scroll horizontal, que lo recortaría).
export function VisitaTooltip({ visita: v, rect }: { visita: Visita; rect: DOMRect }) {
  const estado = estadoVisible(v.estado);
  const conf = confirmacionCliente(v);
  const left = Math.max(8, Math.min(rect.left, window.innerWidth - ANCHO - 8));
  const abajo = rect.bottom + 260 < window.innerHeight;
  const posicion = abajo ? { top: rect.bottom + 6 } : { bottom: window.innerHeight - rect.top + 6 };

  return (
    <div
      role="tooltip"
      className="pointer-events-none fixed z-50 rounded border border-gray-200 bg-surface p-3 text-xs text-gray-600 shadow-sm"
      style={{ left, width: ANCHO, ...posicion }}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-semibold text-gray-900">
          {v.nombre} {v.apellidos}
        </p>
        <Badge variant={estadoToVariant(estado)}>{estado}</Badge>
      </div>
      <p className="mt-0.5 first-letter:uppercase">
        {fechaVisitaLarga(v.fecha_visita, v.hora_visita)}
        {v.hora_fin_visita ? ` – ${v.hora_fin_visita.slice(0, 5)}` : ''}
      </p>
      <div className="mt-2 flex items-center gap-2">
        <IdiomaEtiqueta idioma={v.idioma} />
        <span>
          {v.tipo || 'Sin tipo'}
          {v.empleado ? ` · ${v.empleado}` : ''}
        </span>
      </div>
      <ul className="mt-2 grid gap-1">
        {(v.direccion || v.zona) && (
          <li className="flex gap-1.5">
            <MapPin size={12} className="mt-0.5 shrink-0 text-brand" />
            <span>
              {v.direccion || v.zona}
              {v.pais ? ` · ${v.pais}` : ''}
            </span>
          </li>
        )}
        <li className="flex gap-1.5">
          <Phone size={12} className="mt-0.5 shrink-0 text-brand" />
          {formatearTelefonoVisual(v.telefono)}
        </li>
        <li className="flex gap-1.5">
          {conf.tipo === 'programada' ? (
            <>
              <Clock3 size={12} className="mt-0.5 shrink-0 text-brand" /> Confirmación programada · {textoEnvioProgramado(conf.cuando)}
            </>
          ) : (
            <>
              <Send size={12} className="mt-0.5 shrink-0 text-brand" />
              {conf.tipo === 'enviada' ? 'Confirmación al cliente enviada' : 'Sin confirmación al cliente'}
            </>
          )}
        </li>
        <li className="flex gap-1.5">
          <CalendarCheck size={12} className="mt-0.5 shrink-0 text-brand" />
          {v.google_event_id ? 'Evento en Google Calendar' : 'Sin evento en Google Calendar'}
        </li>
      </ul>
      {v.descripcion && <p className="mt-2 line-clamp-3 border-t border-gray-100 pt-2 text-gray-500">{v.descripcion}</p>}
    </div>
  );
}
