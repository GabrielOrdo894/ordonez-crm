import { useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  Lock,
  Sparkles,
  Trash2,
  LayoutTemplate,
  Building2,
  RefreshCw,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import {
  CLASES_ESTADO,
  ETIQUETA_ESTADO,
  ICONO_CONEXION,
  useReconectar,
  useDirectricesActivas,
  useEstadoIntegraciones,
  useRecuentoPapelera,
  useRegistroCambiosConfig,
  useUsoIaMes,
  type EstadoConexion,
} from './useEstadoAjustes';
import '../../styles/animaciones-contabilidad-ajustes-clientes.css';

export function EstadoPill({ estado, etiqueta }: { estado: EstadoConexion; etiqueta?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${CLASES_ESTADO[estado].pill}`}>
      <span className={`w-1.5 h-1.5 rounded-full bg-current ${estado === 'ok' ? 'anim-latido' : ''}`} />
      {etiqueta ?? ETIQUETA_ESTADO[estado]}
    </span>
  );
}

const fechaCambio = (iso: string) => new Date(iso).toLocaleDateString('es', { day: '2-digit', month: 'short' });
const fechaBloqueo = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('es', { day: '2-digit', month: 'short', year: '2-digit' });
const usd = (n: number) => n.toLocaleString('es', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const reducirMovimiento = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

// Cuenta de 0 a `fin` en 600 ms con salida suave (propuesta 9 de Ajustes). Solo cambia lo que se ve.
function useContadorAnimado(fin: number) {
  const [valor, setValor] = useState(0);
  useEffect(() => {
    if (reducirMovimiento()) return;
    const inicio = performance.now();
    let id = 0;
    const paso = (t: number) => {
      const p = Math.min(1, (t - inicio) / 600);
      setValor(fin * (1 - Math.pow(1 - p, 3)));
      if (p < 1) id = requestAnimationFrame(paso);
    };
    id = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(id);
  }, [fin]);
  return reducirMovimiento() ? fin : valor;
}

type Props = {
  fechaBloqueoContable: string | null;
  iaPresupuestoMensual: number;
  datosQueFaltan: number;
  onIr: (seccion: string, ajuste?: string) => void;
};

export function CentroControl({ fechaBloqueoContable, iaPresupuestoMensual, datosQueFaltan, onIr }: Props) {
  const navigate = useNavigate();
  const reconectar = useReconectar();
  const { conexiones, enMarcha } = useEstadoIntegraciones();
  const { data: usoIa } = useUsoIaMes();
  const { data: papelera } = useRecuentoPapelera();
  const { data: directrices } = useDirectricesActivas();
  const { data: registro } = useRegistroCambiosConfig();
  const ultimos = (registro?.filas ?? []).slice(0, 3);
  const usoIaVisible = useContadorAnimado(usoIa ?? 0);
  const pctIa = iaPresupuestoMensual > 0 ? Math.min(100, Math.round(((usoIa ?? 0) / iaPresupuestoMensual) * 100)) : 0;

  return (
    <div className="grid gap-8">
      <section>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 mb-3">
          <h3 className="text-[15px] font-semibold text-gray-900">Conexiones</h3>
          <span className="text-sm text-gray-600">
            <b className="font-semibold text-gray-900">
              {enMarcha} de {conexiones.length}
            </b>{' '}
            en marcha
          </span>
          <button type="button" onClick={() => onIr('bloque-integraciones')} className="ml-auto inline-flex items-center gap-0.5 text-sm font-medium text-brand hover:underline">
            Ver todas <ChevronRight size={13} />
          </button>
        </div>
        <div className="grid grid-cols-2 md:grid-cols-3 2xl:grid-cols-6 gap-2.5">
          {conexiones.map((c) => {
            const Icono = ICONO_CONEXION[c.id];
            const puedeReconectar = c.estado === 'caida' && (c.id === 'gmail' || c.id === 'gcal');
            return (
              <article
                key={c.id}
                className={`relative flex flex-col gap-2.5 min-w-0 rounded-sm border bg-surface p-3.5 transition-colors hover:border-brand ${CLASES_ESTADO[c.estado].tarjeta}`}
              >
                <button
                  type="button"
                  onClick={() => onIr('bloque-integraciones', c.id)}
                  title={`${c.nombre}: ${c.detalle}`}
                  className="flex flex-col gap-2.5 min-w-0 text-left after:absolute after:inset-0 after:rounded-sm focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-brand"
                >
                  <span className="flex items-center gap-2 min-w-0 text-sm font-semibold text-gray-900">
                    <span className={`w-[30px] h-[30px] rounded-sm grid place-items-center shrink-0 ${CLASES_ESTADO[c.estado].icono}`}>
                      <Icono size={16} />
                    </span>
                    <span className="truncate">{c.corto}</span>
                  </span>
                  <EstadoPill estado={c.estado} />
                </button>
                {puedeReconectar && (
                  <button
                    type="button"
                    onClick={() => reconectar(c)}
                    className="relative z-10 self-start inline-flex items-center gap-1.5 rounded-sm bg-red-800 hover:bg-red-900 text-white px-2.5 py-1 text-xs font-medium"
                  >
                    <RefreshCw size={12} /> Reconectar
                  </button>
                )}
              </article>
            );
          })}
        </div>
      </section>

      <section>
        <h3 className="text-[15px] font-semibold text-gray-900 mb-3">Ajustes clave</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          <Tarjeta icono={Lock} titulo="Bloqueo contable" onClick={() => onIr('bloque-fiscal', 'bloqueo')}>
            <Grande>{fechaBloqueoContable ? fechaBloqueo(fechaBloqueoContable) : <span className="text-gray-400">Sin bloquear</span>}</Grande>
          </Tarjeta>
          <Tarjeta icono={Sparkles} titulo="Gasto de IA del mes" onClick={() => onIr('bloque-uso-ia', 'ia-presupuesto')}>
            <Grande>
              {usd(usoIaVisible)} $ <small className="text-sm font-medium text-gray-500">de {usd(iaPresupuestoMensual)} $</small>
            </Grande>
            <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
              <div
                key={pctIa}
                className={`h-full rounded-full anim-barra-x ${pctIa >= 100 ? 'bg-red-700' : 'bg-brand'}`}
                style={{ width: `${pctIa}%` }}
              />
            </div>
          </Tarjeta>
          <Tarjeta icono={Trash2} titulo="Papelera" onClick={() => navigate('/papelera')}>
            <Grande>
              {papelera ?? '—'} <small className="text-sm font-medium text-gray-500">{papelera === 1 ? 'elemento' : 'elementos'}</small>
            </Grande>
          </Tarjeta>
          <Tarjeta icono={LayoutTemplate} titulo="Plantillas" onClick={() => onIr('bloque-plantillas', 'constructores')}>
            <Grande>
              3 <small className="text-sm font-medium text-gray-500">constructores · presupuestos, portada y planning</small>
            </Grande>
          </Tarjeta>
          <Tarjeta icono={Building2} titulo="Datos de empresa" onClick={() => onIr('bloque-datos')}>
            {datosQueFaltan > 0 ? (
              <Grande className="text-amber-800">
                {datosQueFaltan} <small className="text-sm font-medium text-gray-500">{datosQueFaltan > 1 ? 'datos' : 'dato'} por completar</small>
              </Grande>
            ) : (
              <Grande className="text-brand">Completos</Grande>
            )}
          </Tarjeta>
          <Tarjeta icono={Sparkles} titulo="Directrices para la IA" onClick={() => onIr('bloque-directrices')}>
            <Grande>
              {directrices ?? '—'} <small className="text-sm font-medium text-gray-500">{directrices === 1 ? 'activa' : 'activas'}</small>
            </Grande>
          </Tarjeta>
        </div>
      </section>

      <section>
        <div className="flex items-baseline gap-3 mb-3">
          <h3 className="text-[15px] font-semibold text-gray-900">Últimos cambios</h3>
          <button type="button" onClick={() => onIr('bloque-registro')} className="ml-auto inline-flex items-center gap-0.5 text-sm font-medium text-brand hover:underline">
            Ver todo <ChevronRight size={13} />
          </button>
        </div>
        <div className="border border-gray-200 rounded-sm bg-surface divide-y divide-gray-100 overflow-hidden">
          {ultimos.length === 0 ? (
            <p className="px-4 py-3 text-sm text-gray-500">Todavía no hay cambios registrados.</p>
          ) : (
            ultimos.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => onIr(f.seccion)}
                className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm text-gray-900 hover:bg-brand-light"
              >
                <span className="min-w-0 truncate">
                  <b className="font-medium">{f.ajuste}</b>
                  <span className="text-gray-500">
                    {' '}
                    · {f.valor_despues ?? '(vacío)'} · {f.autor_nombre}
                  </span>
                </span>
                <time className="ml-auto text-gray-500 whitespace-nowrap">{fechaCambio(f.creado_en)}</time>
              </button>
            ))
          )}
        </div>
      </section>
    </div>
  );
}

function Tarjeta({ icono: Icono, titulo, onClick, children }: { icono: LucideIcon; titulo: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col gap-3 min-w-0 text-left bg-surface border border-gray-200 rounded-sm px-4 py-4 transition-colors hover:border-brand anim-aparece"
    >
      <span className="flex items-center gap-2 text-[13.5px] font-semibold text-gray-900">
        <Icono size={16} className="text-brand shrink-0" />
        {titulo}
        <ChevronRight size={15} className="ml-auto text-gray-400" />
      </span>
      {children}
    </button>
  );
}

function Grande({ children, className = 'text-gray-900' }: { children: ReactNode; className?: string }) {
  return <span className={`text-2xl font-semibold tracking-tight leading-tight tabular-nums ${className}`}>{children}</span>;
}
