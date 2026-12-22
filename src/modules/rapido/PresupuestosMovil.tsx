import { useMemo } from 'react';
import { formatearPrecio, formatearRangoPrecio } from '../finanzas/lineas';
import type { Presupuesto } from '../finanzas/presupuestos/types';
import { fechaVisitaCorta } from '../../lib/fechas';
import { CampoBusqueda } from './ClientesMovil';
import { textoCopia } from './copiaLocal';
import {
  FILTROS_PRESUPUESTO,
  filtrarPresupuestos,
  resumenImportes,
  type FiltroPresupuesto,
} from './listaPresupuestos';
import { retraso } from './movil';
import { Pastilla } from './piezas';
import { Pila, TituloVista } from './ui';

// Lista de presupuestos del móvil (2026-12-22): todos, también los que no tienen cliente vinculado. Lo
// más reciente queda abajo, junto al pulgar y al buscador, igual que en Clientes.

const MAX_LISTA = 60;

export function ListaPresupuestosMovil({
  presupuestos,
  cargado,
  copiaDe,
  consulta,
  onConsulta,
  filtro,
  onFiltro,
  onAbrir,
}: {
  presupuestos: Presupuesto[];
  cargado: boolean;
  copiaDe: string | null;
  consulta: string;
  onConsulta: (v: string) => void;
  filtro: FiltroPresupuesto;
  onFiltro: (f: FiltroPresupuesto) => void;
  onAbrir: (id: string) => void;
}) {
  const filtrados = useMemo(
    () => filtrarPresupuestos(presupuestos, consulta, filtro),
    [presupuestos, consulta, filtro],
  );
  const visibles = filtrados.slice(0, MAX_LISTA).reverse();
  return (
    <Pila>
      <TituloVista antetitulo={`${presupuestos.length} en total`} titulo="Presupuestos" />
      {copiaDe && <p className="text-xs text-amber-700 px-1.5 mb-2">{textoCopia(copiaDe)}</p>}
      {!cargado && (
        <p className="text-[13px] text-gray-500 text-center py-6">
          {navigator.onLine
            ? 'Cargando…'
            : 'Sin conexión y sin presupuestos guardados en el móvil.'}
        </p>
      )}
      {cargado && filtrados.length === 0 && (
        <p className="text-[13px] text-gray-500 text-center py-6">Ningún presupuesto coincide</p>
      )}
      {filtrados.length > MAX_LISTA && (
        <p className="text-[11px] text-gray-500 text-center mb-2">
          {filtrados.length - MAX_LISTA} más — afina la búsqueda
        </p>
      )}
      {visibles.map((p, i) => {
        const { total, totalMax } = resumenImportes(p);
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onAbrir(p.id)}
            className="mb-2 w-full bg-white rounded-[16px] px-3.5 py-3 min-h-[66px] text-left flex items-center gap-3 rp-entra"
            style={retraso(visibles.length - 1 - i)}
          >
            <span className="flex-1 min-w-0">
              <b className="block text-sm font-semibold text-gray-900 truncate">
                {p.cliente_nombre || 'Sin cliente'}
              </b>
              <span className="block text-xs text-gray-600 truncate">
                {p.titulo || 'Sin título'}
              </span>
              <span className="block text-[11px] text-gray-500 truncate tabular-nums">
                {[
                  p.numero ?? 'Sin número',
                  fechaVisitaCorta(p.fecha_emision),
                  p.tipo === 'orientativo' ? 'orientativo' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
            </span>
            <span className="text-right shrink-0">
              <b className="tabular-nums text-[13px] block mb-1">
                {totalMax !== null ? formatearRangoPrecio(total, totalMax) : formatearPrecio(total)}
              </b>
              <Pastilla texto={p.estado} />
            </span>
          </button>
        );
      })}
      <div
        className="flex gap-1.5 overflow-x-auto shrink-0 -mx-3.5 px-3.5 py-1 rp-sin-barra"
        role="group"
        aria-label="Filtrar por estado"
      >
        {FILTROS_PRESUPUESTO.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filtro === f}
            onClick={() => onFiltro(f)}
            className={`shrink-0 h-10 px-3 rounded-[12px] text-xs font-medium transition-colors ${
              filtro === f ? 'bg-brand-dark text-white' : 'bg-white text-gray-700'
            }`}
          >
            {f}
          </button>
        ))}
      </div>
      <CampoBusqueda
        valor={consulta}
        onCambio={onConsulta}
        placeholder="Número, cliente, calle o teléfono"
      />
    </Pila>
  );
}
