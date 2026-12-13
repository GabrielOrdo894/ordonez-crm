import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { buscarAjustes, rutaDe, type EntradaBusqueda } from './ajustesNav';

// «Buscar en ajustes» (propuesta 9): atajo / o Ctrl+K mientras se está en Configuración. Ctrl+K se adelanta
// al buscador global del CRM (AppLayout) solo en esta pantalla y cuando el foco no está en un campo de texto.
export function BuscadorAjustes({ indice, onElegir }: { indice: EntradaBusqueda[]; onElegir: (e: EntradaBusqueda) => void }) {
  const [consulta, setConsulta] = useState('');
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const resultados = useMemo(() => buscarAjustes(indice, consulta), [indice, consulta]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      const escribiendo = !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
      if (escribiendo) return;
      const atajoK = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k';
      const atajoBarra = e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey;
      if (!atajoK && !atajoBarra) return;
      e.preventDefault();
      e.stopPropagation();
      input.current?.focus();
      input.current?.select();
    };
    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, []);

  const elegir = (e: EntradaBusqueda) => {
    onElegir(e);
    setConsulta('');
    setAbierto(false);
    input.current?.blur();
  };

  const mostrar = abierto && consulta.trim().length > 0;

  return (
    <div className="relative mb-3" role="search">
      <div className="flex items-center gap-2 border border-gray-200 rounded-sm bg-surface pl-2.5 pr-2 text-gray-500 focus-within:border-brand focus-within:ring-[3px] focus-within:ring-brand/10">
        <Search size={15} className="shrink-0" />
        <input
          ref={input}
          type="search"
          value={consulta}
          placeholder="Buscar en ajustes"
          autoComplete="off"
          role="combobox"
          aria-label="Buscar en ajustes"
          aria-expanded={mostrar}
          aria-controls="resultados-ajustes"
          aria-autocomplete="list"
          aria-activedescendant={mostrar && resultados[activo] ? `resultado-ajuste-${activo}` : undefined}
          onChange={(e) => {
            setConsulta(e.target.value);
            setActivo(0);
            setAbierto(true);
          }}
          onFocus={() => setAbierto(true)}
          onBlur={() => window.setTimeout(() => setAbierto(false), 120)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActivo((i) => Math.min(i + 1, resultados.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActivo((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter' && resultados[activo]) {
              e.preventDefault();
              elegir(resultados[activo]);
            } else if (e.key === 'Escape') {
              setConsulta('');
              input.current?.blur();
            }
          }}
          className="flex-1 min-w-0 bg-transparent py-2 text-sm text-gray-900 placeholder:text-gray-500 outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        {!consulta && (
          <kbd title="También Ctrl+K" className="hidden md:inline text-[11px] text-gray-500 border border-gray-200 rounded px-1.5 bg-app font-sans">
            /
          </kbd>
        )}
      </div>
      {mostrar && (
        <div
          id="resultados-ajustes"
          role="listbox"
          aria-label="Resultados"
          className="absolute z-30 left-0 right-0 md:right-auto md:w-80 mt-1 bg-surface border border-gray-200 rounded-sm shadow-sm p-1.5 max-h-[min(420px,60vh)] overflow-auto"
        >
          {resultados.length === 0 ? (
            <p className="px-2.5 py-2 text-sm text-gray-500">Ningún ajuste coincide con «{consulta.trim()}».</p>
          ) : (
            resultados.map((r, i) => (
              <button
                key={`${r.seccion}-${r.ajuste ?? ''}-${r.etiqueta}`}
                id={`resultado-ajuste-${i}`}
                type="button"
                role="option"
                aria-selected={i === activo}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActivo(i)}
                onClick={() => elegir(r)}
                className={`block w-full text-left rounded-sm px-2.5 py-2 ${i === activo ? 'bg-brand-light' : ''}`}
              >
                <b className="block text-[13.5px] font-medium text-gray-900">{r.etiqueta}</b>
                <span className="block text-xs text-gray-500 mt-0.5">{rutaDe(r.seccion)}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
