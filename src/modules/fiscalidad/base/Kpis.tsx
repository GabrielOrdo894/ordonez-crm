import type { ReactNode } from 'react';

export type Kpi = { etiqueta: string; valor: ReactNode; tono?: 'ok' | 'ko'; nota?: ReactNode };

export function Kpis({ items }: { items: Kpi[] }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2.5 mb-4">
      {items.map((k) => (
        <div key={k.etiqueta} className="bg-surface border border-gray-200 rounded-sm px-3.5 py-3 flex flex-col gap-0.5 min-w-0">
          <span className="text-xs text-gray-600">{k.etiqueta}</span>
          <b
            className={`text-[17px] sm:text-xl font-semibold whitespace-nowrap ${
              k.tono === 'ok' ? 'text-brand' : k.tono === 'ko' ? 'text-[rgb(var(--fisc-rojo))]' : 'text-gray-900'
            }`}
          >
            {k.valor}
          </b>
          {k.nota && <small className="text-xs text-gray-600">{k.nota}</small>}
        </div>
      ))}
    </div>
  );
}
