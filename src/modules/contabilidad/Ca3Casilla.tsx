import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { formatearPrecio, formatearPrecioEntero } from '../finanzas/lineas';
import { BotonCopiar } from '../fiscalidad/base/BotonCopiar';
import type { Fila } from './calculoCa3';

function fechaCorta(fecha: string | null) {
  return fecha ? new Date(`${fecha.slice(0, 10)}T00:00:00`).toLocaleDateString('es', { day: '2-digit', month: 'short' }) : '—';
}

// Una casilla de la CA3 en el paso «Declarar»: código, concepto, importe en euros enteros con su botón
// «Copiar», y un desplegable accesible con los cobros, rectificativas o gastos de los que sale.
export function Ca3Casilla({ fila }: { fila: Fila }) {
  const navigate = useNavigate();
  const idPanel = useId();
  const [abierta, setAbierta] = useState(false);
  const detalle = fila.detalle ?? [];
  const conBase = fila.base != null && fila.taxe != null;
  const importes: { nombre: string; valor: number }[] = conBase
    ? [
        { nombre: 'Base', valor: fila.base ?? 0 },
        { nombre: 'TVA', valor: fila.taxe ?? 0 },
      ]
    : [{ nombre: fila.base != null ? 'Base' : 'Importe', valor: fila.base ?? fila.taxe ?? 0 }];

  return (
    <li className="border-b border-gray-200 py-2.5">
      <div className="grid grid-cols-[48px_minmax(0,1fr)] sm:grid-cols-[60px_minmax(0,1fr)_auto] gap-x-3 gap-y-2 items-center">
        <span className="font-semibold text-brand text-base">{fila.linea}</span>
        <span className="text-sm text-gray-800 leading-snug">{fila.label}</span>
        <div className="col-start-2 sm:col-start-auto flex flex-wrap items-center gap-2 sm:justify-end">
          {importes.map((i) => (
            <span key={i.nombre} className="inline-flex items-center gap-2">
              {conBase && <small className="text-xs text-gray-500">{i.nombre}</small>}
              <b className="text-base font-semibold text-gray-900 whitespace-nowrap min-w-[72px] text-right">{formatearPrecioEntero(i.valor)}</b>
              <BotonCopiar texto={String(i.valor)} descripcion={`casilla ${fila.linea}${conBase ? ` ${i.nombre}` : ''}, ${i.valor} €`} />
            </span>
          ))}
        </div>
      </div>
      {detalle.length > 0 && (
        <div className="pl-[60px] sm:pl-[72px] mt-1.5">
          <button
            type="button"
            aria-expanded={abierta}
            aria-controls={idPanel}
            onClick={() => setAbierta((a) => !a)}
            className="inline-flex items-center gap-1 text-xs text-brand hover:underline min-h-[32px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand rounded-sm"
          >
            <ChevronDown size={14} className={`fisc-gira ${abierta ? 'rotate-180' : ''}`} />
            ¿De dónde sale? {detalle.length} {detalle.length === 1 ? 'documento' : 'documentos'}
          </button>
          <div id={idPanel} className="fisc-desplegable" data-abierto={abierta} role="region" aria-label={`Documentos de la casilla ${fila.linea}`}>
            <div>
              <ul className="mt-1.5 bg-gray-50 border border-gray-200 rounded-sm divide-y divide-gray-200 text-xs">
                {detalle.map((d, n) => (
                  <li key={`${d.clave}-${n}`} className="grid grid-cols-[52px_minmax(0,1fr)_auto] gap-2 px-2.5 py-1.5 items-baseline">
                    <span className="text-gray-500">{fechaCorta(d.fecha)}</span>
                    <span className="min-w-0 truncate">
                      {d.facturaId || d.gastoId ? (
                        <button
                          type="button"
                          tabIndex={abierta ? 0 : -1}
                          onClick={() =>
                            d.facturaId
                              ? navigate('/finanzas/facturas', { state: { verDocId: d.facturaId, verDocTipo: 'factura' } })
                              : navigate('/contabilidad/gastos', { state: { verGastoId: d.gastoId } })
                          }
                          className="text-brand hover:underline"
                        >
                          {d.documento}
                        </button>
                      ) : (
                        d.documento
                      )}
                      <span className="text-gray-500"> · {d.tercero}</span>
                    </span>
                    <span className="text-right whitespace-nowrap text-gray-700">
                      {d.base != null && <span className="text-gray-500">base {formatearPrecio(d.base)}</span>}
                      {d.taxe != null && <span className="ml-2">TVA {formatearPrecio(d.taxe)}</span>}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-gray-500 mt-1">Cada documento con sus céntimos; la casilla va en euros enteros, como la pide el formulario.</p>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}
