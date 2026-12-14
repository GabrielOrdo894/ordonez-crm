import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { CLAVE_ESTADO, FiscalidadContext, leerEstadoGuardado, type EstadoFiscalidad } from './estadoFiscalidad';

export function EstadoFiscalidadProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<EstadoFiscalidad>(leerEstadoGuardado);
  const cambiar = useCallback((cambios: Partial<EstadoFiscalidad>) => {
    setEstado((prev) => {
      const siguiente = { ...prev, ...cambios };
      try {
        localStorage.setItem(CLAVE_ESTADO, JSON.stringify(siguiente));
      } catch {
        // Sin localStorage (modo privado estricto) el estado vive solo mientras la pestaña esté abierta.
      }
      return siguiente;
    });
  }, []);
  const valor = useMemo(() => ({ estado, cambiar }), [estado, cambiar]);
  return <FiscalidadContext.Provider value={valor}>{children}</FiscalidadContext.Provider>;
}
