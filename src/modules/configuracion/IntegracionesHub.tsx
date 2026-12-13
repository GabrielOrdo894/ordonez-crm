import { useState } from 'react';
import { RefreshCw, ExternalLink } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '../../components/ui/Button';
import { iniciarConexionGmail, iniciarConexionGoogleCalendar } from '../../lib/googleCalendar';
import { useToast } from '../../hooks/useToast';
import { EstadoPill } from './CentroControl';
import { CLASES_ESTADO, ICONO_CONEXION, useEstadoIntegraciones, type IdConexion } from './useEstadoAjustes';

const FILTROS: { label: string; ids: IdConexion[] | null }[] = [
  { label: 'Todas', ids: null },
  { label: 'Google', ids: ['gmail', 'gcal', 'maps'] },
  { label: 'Firma y facturación', ids: ['documenso', 'superpdp'] },
  { label: 'Banco', ids: ['banco'] },
];

// Integraciones como hub (propuesta 9): las 6 conexiones con su estado real y la acción que toca en cada una.
// Conectar/Reconectar Gmail y Calendar sigue siendo el flujo OAuth de siempre (lib/googleCalendar).
export function IntegracionesHub({ onIr }: { onIr: (seccion: string) => void }) {
  const toast = useToast();
  const queryClient = useQueryClient();
  const { conexiones, google } = useEstadoIntegraciones();
  const [filtro, setFiltro] = useState(0);
  const g = google.data;
  const ids = FILTROS[filtro].ids;
  const comprobado = g?.integraciones_comprobadas_en
    ? new Date(g.integraciones_comprobadas_en).toLocaleString('es', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
    : null;

  // Sin query string: google-oauth-callback añade «?gcal=…» a la ruta de vuelta.
  const conectar = (fn: (vuelta: string) => Promise<unknown>) => fn('/configuracion').catch((e: Error) => toast.error(e.message));

  const accion = (id: IdConexion) => {
    switch (id) {
      case 'gmail':
        return g?.refresh_token_gmail ? (
          <Button size="sm" variant="secondary" onClick={() => conectar(iniciarConexionGmail)}>
            Reconectar
          </Button>
        ) : (
          <Button size="sm" onClick={() => conectar(iniciarConexionGmail)}>
            Conectar Gmail
          </Button>
        );
      case 'gcal':
        return g?.refresh_token ? (
          <Button size="sm" variant="secondary" onClick={() => conectar(iniciarConexionGoogleCalendar)} title="Recomendado para pasar al permiso reducido">
            Reconectar
          </Button>
        ) : (
          <Button size="sm" onClick={() => conectar(iniciarConexionGoogleCalendar)}>
            Conectar Google Calendar
          </Button>
        );
      case 'maps':
        return (
          <a
            href="https://console.cloud.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline whitespace-nowrap"
          >
            Consola de Google <ExternalLink size={12} />
          </a>
        );
      case 'documenso':
        return (
          <a
            href="https://firma.ordonezrenov.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline whitespace-nowrap"
          >
            Abrir panel <ExternalLink size={12} />
          </a>
        );
      case 'banco':
        return (
          <Button size="sm" variant="secondary" onClick={() => onIr('bloque-banco')}>
            Configurar
          </Button>
        );
      default:
        return null;
    }
  };

  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-gray-600">
          {comprobado ? `Última comprobación: ${comprobado} · cada 30 min` : 'Aún sin comprobación automática registrada.'}
        </p>
        <Button
          size="md"
          variant="secondary"
          className="sm:ml-auto"
          onClick={() => {
            queryClient.invalidateQueries({ queryKey: ['google_config'] });
            queryClient.invalidateQueries({ queryKey: ['empresa_config', 'estado-firma'] });
            queryClient.invalidateQueries({ queryKey: ['banco_conexiones', 'hay-activa'] });
          }}
        >
          <span className="flex items-center gap-1.5">
            <RefreshCw size={14} /> Actualizar estado
          </span>
        </Button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {FILTROS.map((f, i) => (
          <button
            key={f.label}
            type="button"
            aria-pressed={filtro === i}
            onClick={() => setFiltro(i)}
            className={`rounded-full border px-3 py-0.5 text-[12.5px] ${
              filtro === i ? 'bg-brand-dark border-brand-dark text-white' : 'bg-surface border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="border border-gray-200 rounded-sm bg-surface divide-y divide-gray-100">
        {conexiones
          .filter((c) => !ids || ids.includes(c.id))
          .map((c) => {
            const Icono = ICONO_CONEXION[c.id];
            return (
              <div key={c.id} data-ajuste={c.id} className="flex flex-wrap sm:flex-nowrap items-center gap-3 px-4 py-3">
                <span className={`w-8 h-8 rounded-sm grid place-items-center shrink-0 ${CLASES_ESTADO[c.estado].icono}`}>
                  <Icono size={16} />
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block text-sm font-medium text-gray-900">{c.nombre}</b>
                  <small className={`block text-xs ${c.estado === 'caida' ? 'text-red-700' : 'text-gray-500'}`}>{c.detalle}</small>
                </span>
                <EstadoPill estado={c.estado} />
                <span className="w-full sm:w-auto flex justify-end sm:min-w-[150px]">{accion(c.id)}</span>
              </div>
            );
          })}
      </div>

      <div className="text-xs text-gray-500 grid gap-1.5">
        <p>
          Calendar y Gmail se conectan por separado (desde el 2026-08-05): el navegador nunca recibe un token con permiso de
          Gmail solo por crear un evento. Conexión compartida por todo el equipo, sincroniza en segundo plano.
        </p>
        {g?.refresh_token && !g?.refresh_token_gmail && (
          <p>
            Nada se rompe si no conectas Gmail ahora: Solicitudes y las notificaciones de visita siguen funcionando con la
            conexión antigua. Para cerrar del todo el exceso de permiso, conecta Gmail aquí y después pulsa «Reconectar» en
            Calendar.
          </p>
        )}
        <p>
          Google Maps no se conecta: es una clave de API. Si Google la rechaza (facturación, restricciones, cuota) se avisa
          aquí, en la campana y en el email diario; se arregla en console.cloud.google.com, proyecto ordonez-crm.
        </p>
      </div>
    </section>
  );
}
