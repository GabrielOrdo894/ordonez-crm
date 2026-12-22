import type { ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';

// Piezas pequeñas compartidas por las pantallas de la app móvil (2026-12-22): estado, fila de ficha,
// botón de acción y desplegable del sistema.

function claseEstado(estado: string | null | undefined): string {
  switch (estado) {
    case 'Aceptado':
    case 'Cobrada':
    case 'Realizada':
      return 'bg-brand-light text-brand';
    case 'Confirmada':
      return 'bg-sky-50 text-sky-800';
    case 'Pendiente':
    case 'Parcial':
      return 'bg-amber-50 text-amber-800';
    case 'Vencida':
      return 'bg-red-50 text-red-700';
    default:
      return 'bg-gray-100 text-gray-600';
  }
}

export function Pastilla({ texto }: { texto: string | null | undefined }) {
  if (!texto) return null;
  return (
    <span
      className={`inline-flex items-center h-[22px] px-2 rounded-full text-[11px] font-medium whitespace-nowrap ${claseEstado(texto)}`}
    >
      {texto}
    </span>
  );
}

/** Fila de una ficha. Con `onTocar` es un botón y lleva flecha: se ve que se puede abrir. */
export function Fila({
  izquierda,
  derecha,
  onTocar,
}: {
  izquierda: ReactNode;
  derecha?: ReactNode;
  onTocar?: () => void;
}) {
  const contenido = (
    <>
      <span className="block min-w-0 flex-1">{izquierda}</span>
      {derecha != null && <span className="block text-right shrink-0">{derecha}</span>}
      {onTocar && (
        <ChevronRight size={16} className="text-gray-400 shrink-0 self-center" aria-hidden="true" />
      )}
    </>
  );
  const clase =
    'w-full flex justify-between gap-2.5 py-2.5 border-b border-gray-100 last:border-b-0 text-[13px] text-left';
  return onTocar ? (
    <button type="button" onClick={onTocar} className={`${clase} min-h-12`}>
      {contenido}
    </button>
  ) : (
    <div className={clase}>{contenido}</div>
  );
}

const CLASE_ACCION =
  'h-16 w-full rounded-[16px] bg-white flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-gray-900 [&>svg]:text-brand disabled:opacity-40';

export function BotonAccion({
  href,
  externo,
  icono,
  texto,
  motivo,
}: {
  href: string | null;
  externo?: boolean;
  icono: ReactNode;
  texto: string;
  /** Por qué está desactivado. */
  motivo?: string;
}) {
  if (!href) {
    return (
      <button type="button" disabled className={CLASE_ACCION} title={motivo}>
        {icono}
        {texto}
      </button>
    );
  }
  return (
    <a
      href={href}
      className={CLASE_ACCION}
      {...(externo ? { target: '_blank', rel: 'noreferrer' } : {})}
    >
      {icono}
      {texto}
    </a>
  );
}

export function BotonPulsar({
  onClick,
  icono,
  texto,
  desactivado,
}: {
  onClick: () => void;
  icono: ReactNode;
  texto: string;
  desactivado?: boolean;
}) {
  return (
    <button type="button" onClick={onClick} disabled={desactivado} className={CLASE_ACCION}>
      {icono}
      {texto}
    </button>
  );
}

/** En el móvil, el desplegable del sistema (ruleta en iOS, lista en Android) en vez del listbox de
 * escritorio, que dentro de la hoja inferior quedaría recortado. */
export function SelectorNativo({
  label,
  value,
  onChange,
  options,
  error,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  error?: string;
}) {
  return (
    <label className="block">
      <span className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
        {label}
      </span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        className={`w-full h-12 border rounded-sm px-2.5 text-base bg-white focus:border-brand focus:outline-none ${error ? 'border-red-400' : 'border-gray-200'}`}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {error && <span className="block text-xs text-red-600 mt-1">{error}</span>}
    </label>
  );
}

/** Botón principal de una pantalla o de una hoja. */
export const CLASE_PRINCIPAL =
  'w-full min-h-[52px] rounded-[16px] bg-brand text-white font-semibold text-[15px] flex items-center justify-center gap-2 disabled:opacity-60';
