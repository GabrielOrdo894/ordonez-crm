import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CalendarDays, ChevronLeft, FileText, Users, type LucideIcon } from 'lucide-react';
import { useFocoAtrapado } from '../../hooks/useFocoAtrapado';

// Piezas de la app móvil (/rapido, propuesta 8 «Una mano», 2026-12-13): hoja inferior, fila que se
// desliza para revelar una acción y barra flotante de secciones. Gestos con Pointer Events, sin
// librerías; las animaciones están en globals.css (clases rp-*) y respetan prefers-reduced-motion.

// ---- Hoja inferior -----------------------------------------------------------------------------

export function HojaInferior({
  titulo,
  onCerrar,
  children,
}: {
  titulo: string;
  onCerrar: () => void;
  children: ReactNode;
}) {
  const [cerrando, setCerrando] = useState(false);
  const [arrastre, setArrastre] = useState(0);
  const y0 = useRef<number | null>(null);

  const cerrar = () => {
    if (cerrando) return;
    const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducido) {
      onCerrar();
      return;
    }
    setCerrando(true);
    setTimeout(onCerrar, 240);
  };
  const ref = useFocoAtrapado(true, cerrar);

  // Sin scroll del fondo mientras la hoja está abierta.
  useEffect(() => {
    const previo = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previo;
    };
  }, []);

  return (
    <div className="fixed inset-0 z-50">
      <div
        className={`absolute inset-0 bg-[rgba(10,25,17,0.38)] ${cerrando ? 'rp-fondo-cierra' : 'rp-fondo'}`}
        onClick={cerrar}
        aria-hidden="true"
      />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        tabIndex={-1}
        className={`absolute inset-x-0 bottom-0 max-h-[88dvh] flex flex-col bg-white rounded-t-[22px] outline-none pb-[calc(env(safe-area-inset-bottom)+16px)] ${
          cerrando ? 'rp-hoja-cierra' : arrastre ? 'rp-hoja' : 'rp-hoja rp-muelle'
        }`}
        style={arrastre && !cerrando ? { transform: `translateY(${arrastre}px)` } : undefined}
      >
        <div
          className="h-7 grid place-items-center shrink-0 touch-none cursor-grab"
          onPointerDown={(e) => {
            y0.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (y0.current !== null) setArrastre(Math.max(0, e.clientY - y0.current));
          }}
          onPointerUp={() => {
            if (arrastre > 90) cerrar();
            setArrastre(0);
            y0.current = null;
          }}
          onPointerCancel={() => {
            setArrastre(0);
            y0.current = null;
          }}
        >
          <span className="w-10 h-[5px] rounded-full bg-gray-300" />
        </div>
        <div className="overflow-y-auto px-[18px] rp-sin-barra">
          <h2 className="text-[17px] font-semibold text-gray-900 mb-3">{titulo}</h2>
          {children}
        </div>
      </div>
    </div>
  );
}

// ---- Fila deslizable ---------------------------------------------------------------------------

export type AccionDeslizar = {
  etiqueta: string;
  icono: LucideIcon;
  color: string;
  accion: () => void;
};

const UMBRAL = 90;

/** Desliza a la derecha o a la izquierda para lanzar una acción; al soltar, la fila vuelve con muelle.
 * Toda acción de deslizar tiene también un botón en otro sitio (los gestos no son accesibles). */
export function FilaDeslizable({
  derecha,
  izquierda,
  onTocar,
  children,
  className = '',
  etiqueta,
}: {
  /** Al deslizar hacia la derecha (se revela por la izquierda). */
  derecha?: AccionDeslizar | null;
  /** Al deslizar hacia la izquierda (se revela por la derecha). */
  izquierda?: AccionDeslizar | null;
  onTocar?: () => void;
  children: ReactNode;
  className?: string;
  etiqueta?: string;
}) {
  const [dx, setDx] = useState(0);
  const [arrastrando, setArrastrando] = useState(false);
  const inicio = useRef<{ x: number; y: number; id: number } | null>(null);
  const movido = useRef(false);

  const limitar = (v: number) => {
    if (v > 0 && !derecha) return 0;
    if (v < 0 && !izquierda) return 0;
    return Math.max(-160, Math.min(160, v));
  };

  const soltar = () => {
    if (!inicio.current) return;
    inicio.current = null;
    setArrastrando(false);
    if (dx > UMBRAL && derecha) derecha.accion();
    else if (dx < -UMBRAL && izquierda) izquierda.accion();
    setDx(0);
  };

  const revelada = dx > 0 ? derecha : dx < 0 ? izquierda : null;
  const Icono = revelada?.icono;

  return (
    <div
      className={`relative overflow-hidden rounded-[16px] ${className}`}
      style={{ background: revelada?.color ?? '#fff' }}
    >
      {revelada && Icono && (
        <div
          className={`absolute inset-0 flex items-center px-[18px] text-white text-[13px] font-semibold ${dx > 0 ? 'justify-start' : 'justify-end'}`}
          aria-hidden="true"
        >
          <span
            className={`flex items-center gap-1.5 transition-transform ${Math.abs(dx) > UMBRAL ? 'scale-110' : ''}`}
          >
            <Icono size={18} />
            {revelada.etiqueta}
          </span>
        </div>
      )}
      <div
        role={onTocar ? 'button' : undefined}
        tabIndex={onTocar ? 0 : undefined}
        aria-label={etiqueta}
        className={`relative bg-white select-none touch-pan-y ${arrastrando ? '' : 'rp-muelle'} ${onTocar ? 'cursor-pointer' : ''}`}
        style={{ transform: dx ? `translateX(${dx}px)` : undefined }}
        onKeyDown={(e) => {
          if (onTocar && (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
            e.preventDefault();
            onTocar();
          }
        }}
        onPointerDown={(e) => {
          if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
          inicio.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
          movido.current = false;
        }}
        onPointerMove={(e) => {
          const i = inicio.current;
          if (!i) return;
          const mx = e.clientX - i.x;
          const my = e.clientY - i.y;
          if (!movido.current) {
            if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) {
              inicio.current = null; // es scroll vertical
              return;
            }
            if (Math.abs(mx) < 8) return;
            movido.current = true;
            setArrastrando(true);
            e.currentTarget.setPointerCapture(i.id);
          }
          setDx(limitar(mx));
        }}
        onPointerUp={soltar}
        onPointerCancel={() => {
          inicio.current = null;
          setArrastrando(false);
          setDx(0);
        }}
        onClick={(e) => {
          if (movido.current) {
            movido.current = false;
            return;
          }
          if ((e.target as HTMLElement).closest('button, a, input, select, textarea')) return;
          onTocar?.();
        }}
      >
        {children}
      </div>
    </div>
  );
}

// ---- Barra flotante ----------------------------------------------------------------------------

export type SeccionMovil = 'hoy' | 'clientes' | 'presupuestos' | 'crear' | 'visita';

// «crear» (presupuesto) y «visita» se abren con «+» y no tienen pestaña (2026-12-22).
const SECCIONES_MOVIL: { id: SeccionMovil; etiqueta: string; icono: LucideIcon }[] = [
  { id: 'hoy', etiqueta: 'Hoy', icono: CalendarDays },
  { id: 'clientes', etiqueta: 'Clientes', icono: Users },
  { id: 'presupuestos', etiqueta: 'Presupuestos', icono: FileText },
];

export function BarraFlotante({
  seccion,
  onSeccion,
  puedeVolver,
  onVolver,
  botonDerecho,
}: {
  seccion: SeccionMovil;
  onSeccion: (s: SeccionMovil) => void;
  puedeVolver: boolean;
  onVolver: () => void;
  /** «+» (nueva visita o presupuesto) o, en los creadores, «Siguiente». Sin él, la pestaña ocupa el hueco. */
  botonDerecho: { etiqueta: string; icono: LucideIcon; onClick: () => void } | null;
}) {
  const indice = SECCIONES_MOVIL.findIndex((s) => s.id === seccion);
  const x0 = useRef<number | null>(null);
  return (
    <nav
      aria-label="Secciones"
      className="fixed left-2.5 right-2.5 mx-auto max-w-[460px] z-40 bg-white rounded-[24px] p-2 flex items-center gap-1.5 shadow-[0_10px_30px_-14px_rgba(15,61,36,0.4)]"
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + 14px)' }}
    >
      <button
        type="button"
        onClick={onVolver}
        disabled={!puedeVolver}
        aria-label="Atrás"
        className="w-12 h-12 rounded-[16px] grid place-items-center bg-[#f4f4f2] text-gray-900 shrink-0 disabled:opacity-35"
      >
        <ChevronLeft size={22} />
      </button>
      <div
        className="relative flex-1 min-w-0 flex bg-[#f4f4f2] rounded-[16px] p-[3px] touch-pan-y"
        onPointerDown={(e) => {
          x0.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (x0.current === null || indice < 0) return;
          const d = e.clientX - x0.current;
          x0.current = null;
          if (Math.abs(d) < 40) return;
          const siguiente = SECCIONES_MOVIL[indice + (d < 0 ? 1 : -1)];
          if (siguiente) onSeccion(siguiente.id);
        }}
      >
        {indice >= 0 && (
          <i
            aria-hidden="true"
            className="absolute top-[3px] bottom-[3px] left-[3px] rounded-[13px] bg-brand-dark rp-indicador"
            style={{
              width: 'calc((100% - 6px) / 3)',
              transform: `translateX(${indice * 100}%)`,
            }}
          />
        )}
        {SECCIONES_MOVIL.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onSeccion(s.id)}
            aria-current={seccion === s.id ? 'page' : undefined}
            className={`relative z-[1] flex-1 min-w-0 h-12 rounded-[13px] flex flex-col items-center justify-center gap-0.5 text-[10px] leading-none font-medium transition-colors ${
              seccion === s.id ? 'text-white' : 'text-gray-600'
            }`}
          >
            <s.icono size={18} aria-hidden="true" />
            {s.etiqueta}
          </button>
        ))}
      </div>
      {botonDerecho && (
        <button
          type="button"
          onClick={botonDerecho.onClick}
          aria-label={botonDerecho.etiqueta}
          className="w-12 h-12 rounded-[16px] grid place-items-center shrink-0 bg-brand text-white"
        >
          <botonDerecho.icono size={22} />
        </button>
      )}
    </nav>
  );
}

/** Contenedor de cada vista: el contenido se apila desde abajo, al alcance del pulgar. */
export function Pila({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full w-full max-w-[480px] mx-auto flex flex-col px-3.5 pb-32">
      <div className="flex-1 min-h-3" />
      {children}
    </div>
  );
}

export function TituloVista({ antetitulo, titulo }: { antetitulo?: string; titulo: string }) {
  return (
    <div className="px-1.5 pt-2 pb-3 rp-entra">
      {antetitulo && <p className="text-xs text-gray-600">{antetitulo}</p>}
      <h1 className="mt-0.5 text-[32px] leading-[1.05] font-semibold tracking-[-0.02em] text-gray-900">
        {titulo}
      </h1>
    </div>
  );
}
