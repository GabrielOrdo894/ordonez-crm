import { formatearPrecioEntero } from '../../finanzas/lineas';
import type { ResumenFiscal } from '../useResumenFiscal';
import { fechaNum } from './fechas';

// «Sobres» de pagos pendientes: cada importe que hay que tener apartado, con su fecha.
export function Sobres({ r }: { r: ResumenFiscal }) {
  if (r.apartar.length === 0) return <p className="text-sm text-gray-600">No hay pagos pendientes.</p>;
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      {r.apartar.map((a, i) => (
        <div key={a.clave} className="border border-gray-200 rounded-sm px-3.5 py-3 bg-surface fisc-sube" style={{ animationDelay: `${i * 50}ms` }}>
          <small className="text-xs text-gray-600">{fechaNum(a.cuando)}</small>
          <div className="text-[22px] font-semibold text-gray-900 mt-3 whitespace-nowrap">{formatearPrecioEntero(a.importe)}</div>
          <div className="text-sm text-gray-700">
            {a.concepto}
            {a.estimado && <span className="text-xs text-gray-500"> · estimado</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
