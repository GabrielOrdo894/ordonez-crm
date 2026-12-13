import { ArrowRight, Filter } from 'lucide-react';
import type { ConjuntoKpis, Subfiltro, TarjetaKpi } from './listaKpis';

// Tarjetas de KPI de la lista de Presupuestos (franja global y cada país). Las de fase filtran la lista; las de
// estado cambian el filtro de estado.

type Props = {
  kpis: ConjuntoKpis;
  subfiltro: Subfiltro | null;
  onSubfiltro: (s: Subfiltro) => void;
  onEstado: (e: string) => void;
  fondo?: string;
};

export function KpisPresupuestos({
  kpis,
  subfiltro,
  onSubfiltro,
  onEstado,
  fondo = 'bg-surface',
}: Props) {
  const contenido = (k: TarjetaKpi, clicable: boolean) => (
    <>
      <span className="flex items-center gap-1.5 text-xs uppercase tracking-wide text-gray-500">
        {k.color && (
          <span className="w-2 h-2 rounded-[2px] shrink-0" style={{ backgroundColor: k.color }} />
        )}
        <span className="truncate">{k.label}</span>
        {clicable && (
          <span className="ml-auto text-gray-400 opacity-0 group-hover:opacity-100">
            {k.subfiltro ? <Filter size={11} /> : <ArrowRight size={11} />}
          </span>
        )}
      </span>
      <span className="block text-lg font-semibold text-gray-900 tabular-nums truncate mt-0.5">
        {k.valor}
      </span>
      <span className="block text-xs text-gray-500 truncate">{k.detalle}</span>
    </>
  );

  // Al cambiar el juego de tarjetas (filtro de estado) se vuelven a montar y entran escalonadas (P7).
  const clave = kpis.tarjetas.map((t) => t.label).join('|');

  return (
    <div>
      <div
        key={clave}
        className="grid gap-2.5"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))' }}
      >
        {kpis.tarjetas.map((k, i) => {
          const activa = !!k.subfiltro && k.subfiltro === subfiltro;
          const retraso = { animationDelay: `${i * 45}ms` };
          const clase = `anim-kpi-entra group ${fondo} border rounded-sm px-3 py-2.5 text-left min-w-0 ${
            activa ? 'border-brand bg-brand-light ring-1 ring-brand' : 'border-gray-200'
          }`;
          if (k.subfiltro || k.irEstado)
            return (
              <button
                key={k.label}
                type="button"
                aria-pressed={k.subfiltro ? activa : undefined}
                onClick={() => (k.subfiltro ? onSubfiltro(k.subfiltro) : onEstado(k.irEstado!))}
                className={`${clase} hover:border-brand-hover`}
                style={retraso}
              >
                {contenido(k, true)}
              </button>
            );
          return (
            <div key={k.label} className={clase} style={retraso}>
              {contenido(k, false)}
            </div>
          );
        })}
      </div>
      {kpis.barra && (
        <>
          <div key={clave} className="flex h-2 rounded-full overflow-hidden bg-gray-100 mt-3 mb-1.5">
            {kpis.barra.map((b) => (
              <i
                key={b.label}
                className="anim-barra-x h-full block"
                style={{ width: `${b.peso * 100}%`, backgroundColor: b.color }}
              />
            ))}
          </div>
          <div className="flex flex-wrap gap-3 text-xs text-gray-500">
            {kpis.barra.map((b) => (
              <span key={b.label} className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: b.color }} />
                {b.label} <span className="tabular-nums">{b.valor}</span>
              </span>
            ))}
            {kpis.barraTexto && <span className="ml-auto text-gray-600">{kpis.barraTexto}</span>}
          </div>
        </>
      )}
      {kpis.nota && <p className="text-xs text-gray-500 mt-1.5">{kpis.nota}</p>}
    </div>
  );
}
