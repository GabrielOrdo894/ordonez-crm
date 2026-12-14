import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useToast } from '../../../hooks/useToast';

// Copia un texto al portapapeles de un clic y lo confirma («Copiado») durante 1,5 s.
export function BotonCopiar({ texto, etiqueta = 'Copiar', descripcion, variante = 'secundario' }: { texto: string; etiqueta?: string; descripcion: string; variante?: 'primario' | 'secundario' }) {
  const toast = useToast();
  const [copiado, setCopiado] = useState(false);
  const temporizador = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(temporizador.current), []);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      window.clearTimeout(temporizador.current);
      temporizador.current = window.setTimeout(() => setCopiado(false), 1500);
    } catch {
      toast.error('El navegador no ha dejado copiar. Selecciona la cifra y cópiala a mano.');
    }
  };
  return (
    <button
      type="button"
      onClick={copiar}
      aria-label={`${etiqueta}: ${descripcion}`}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] rounded-sm text-xs font-medium border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
        variante === 'primario' ? 'bg-brand text-white border-brand hover:bg-brand-dark' : copiado ? 'bg-brand-light text-brand border-brand' : 'bg-surface text-gray-700 border-gray-200 hover:border-brand'
      }`}
    >
      {copiado ? <Check size={14} /> : <Copy size={14} />}
      <span aria-live="polite">{copiado ? 'Copiado' : etiqueta}</span>
    </button>
  );
}
