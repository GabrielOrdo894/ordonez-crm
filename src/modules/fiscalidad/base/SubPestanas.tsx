import type { SubPestana } from './useSubPestana';

export function SubPestanas<T extends string>({ opciones, actual, onElegir, titulo }: { opciones: SubPestana<T>[]; actual: T; onElegir: (id: T) => void; titulo: string }) {
  return (
    <div className="mt-6 mb-3">
      <p className="text-xs uppercase tracking-wide text-gray-600 font-semibold mb-2">{titulo}</p>
      <div role="tablist" aria-label={titulo} className="flex gap-1.5 flex-wrap">
        {opciones.map((o) => (
          <button
            key={o.id}
            role="tab"
            type="button"
            aria-selected={o.id === actual}
            onClick={() => onElegir(o.id)}
            className={`px-3 py-1.5 min-h-[36px] rounded-full text-sm border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
              o.id === actual ? 'bg-brand-light text-brand border-brand font-medium' : 'bg-surface text-gray-600 border-gray-200 hover:border-brand'
            }`}
          >
            {o.etiqueta}
          </button>
        ))}
      </div>
    </div>
  );
}
