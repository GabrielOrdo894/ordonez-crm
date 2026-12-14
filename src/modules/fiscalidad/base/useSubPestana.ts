import { useSearchParams } from 'react-router-dom';

export type SubPestana<T extends string> = { id: T; etiqueta: string };

// Herramientas de una pestaña (p. ej. Resultado e IS → Inmovilizado): ?ver=<id> en la URL, para que las
// rutas antiguas (/fiscalidad/inmovilizado…) puedan redirigir a la herramienta exacta.
export function useSubPestana<T extends string>(opciones: SubPestana<T>[]): [T, (id: T) => void] {
  const [params, setParams] = useSearchParams();
  const ver = params.get('ver');
  const actual = (opciones.find((o) => o.id === ver)?.id ?? opciones[0].id) as T;
  const elegir = (id: T) => {
    const siguiente = new URLSearchParams(params);
    if (id === opciones[0].id) siguiente.delete('ver');
    else siguiente.set('ver', id);
    setParams(siguiente, { replace: true });
  };
  return [actual, elegir];
}
