import { Moon, Sun } from 'lucide-react';
import type { TemaFiscalidad } from '../useTemaFiscalidad';

// Sol/luna de la cabecera de Fiscalidad: el modo claro/oscuro solo afecta a esta sección.
export function BotonTema({ tema, onAlternar }: { tema: TemaFiscalidad; onAlternar: () => void }) {
  const oscuro = tema === 'oscuro';
  return (
    <button
      type="button"
      onClick={onAlternar}
      aria-pressed={oscuro}
      aria-label={oscuro ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
      title={oscuro ? 'Modo claro' : 'Modo oscuro'}
      className="inline-flex items-center justify-center w-11 h-11 rounded-full border border-gray-200 bg-surface text-gray-700 hover:border-brand hover:text-brand transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
    >
      {oscuro ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );
}
