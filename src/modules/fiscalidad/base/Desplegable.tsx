import { useId, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

// Botón con aria-expanded que abre un panel con una transición suave (apagada con prefers-reduced-motion).
export function Desplegable({ titulo, children }: { titulo: ReactNode; children: ReactNode }) {
  const id = useId();
  const [abierto, setAbierto] = useState(false);
  return (
    <div>
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={id}
        onClick={() => setAbierto((a) => !a)}
        className="inline-flex items-center gap-1 text-xs text-brand hover:underline min-h-[32px] rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <ChevronDown size={14} className={`fisc-gira ${abierto ? 'rotate-180' : ''}`} />
        {titulo}
      </button>
      <div id={id} className="fisc-desplegable" data-abierto={abierto} role="region">
        <div>{abierto && children}</div>
      </div>
    </div>
  );
}
