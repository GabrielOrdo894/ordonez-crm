import { formatearPrecioEntero } from '../../finanzas/lineas';

// Barra horizontal con etiqueta e importe (mockup «hbar»): el ancho es el importe sobre el máximo.
export function BarraH({ etiqueta, valor, max, color, extra, retraso = 0 }: { etiqueta: string; valor: number; max: number; color: string; extra?: string; retraso?: number }) {
  const ancho = max > 0 ? Math.max(1, Math.min(100, (Math.abs(valor) / max) * 100)) : 1;
  return (
    <div className="grid grid-cols-[minmax(90px,170px)_minmax(0,1fr)_auto] gap-2.5 items-center my-1.5 text-sm">
      <span className="text-gray-700 leading-tight">{etiqueta}</span>
      <div className="h-[22px] bg-app rounded-[6px] overflow-hidden">
        <div className="h-full rounded-[6px] fisc-crece" style={{ width: `${ancho}%`, background: color, animationDelay: `${retraso}ms` }} />
      </div>
      <b className="font-semibold whitespace-nowrap text-gray-900">
        {formatearPrecioEntero(valor)}
        {extra && <small className="font-normal text-xs text-gray-600 ml-1">{extra}</small>}
      </b>
    </div>
  );
}
