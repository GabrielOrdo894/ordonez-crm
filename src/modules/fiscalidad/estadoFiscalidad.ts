import { createContext, useContext } from 'react';

// Estado compartido entre las pestañas de Fiscalidad (rediseño «Base», 2026-12-14): el sueldo que se
// prueba es el mismo en Inicio, Sueldo y URSSAF, Apartar, Resultado e IS y Renta del hogar. Lo que no
// está en la base de datos (taxe foncière, luz, internet, m², sueldo de la pareja, previsiones) son
// valores de ejemplo editables, guardados solo en este navegador (localStorage).
export type EstadoFiscalidad = {
  // null = el de gerant_config (remuneracion_anual / 12).
  sueldoMes: number | null;
  // null = gerant_config.ingresos_conyuge_anual (sin confirmar: se marca «ejemplo»).
  parejaAnual: number | null;
  casaMetodo: 'fija' | 'm2';
  m2Empresa: number;
  m2Casa: number;
  taxeAnual: number;
  luzMes: number;
  internetMes: number;
  pctInternet: number;
  ventasPrevistas: number;
  beneficio2027: number;
  sueldo2027: number | null;
};

export const ESTADO_INICIAL: EstadoFiscalidad = {
  sueldoMes: null,
  parejaAnual: null,
  casaMetodo: 'fija',
  m2Empresa: 5,
  m2Casa: 120,
  taxeAnual: 1200,
  luzMes: 90,
  internetMes: 35,
  pctInternet: 50,
  ventasPrevistas: 0,
  beneficio2027: 30000,
  sueldo2027: null,
};

export const CLAVE_ESTADO = 'fiscalidad-estado-v1';

export type ContextoFiscalidad = {
  estado: EstadoFiscalidad;
  cambiar: (cambios: Partial<EstadoFiscalidad>) => void;
};

export const FiscalidadContext = createContext<ContextoFiscalidad | null>(null);

export function useEstadoFiscalidad() {
  const ctx = useContext(FiscalidadContext);
  if (!ctx) throw new Error('useEstadoFiscalidad fuera de EstadoFiscalidadProvider');
  return ctx;
}

export function leerEstadoGuardado(): EstadoFiscalidad {
  try {
    const guardado = JSON.parse(localStorage.getItem(CLAVE_ESTADO) ?? 'null') as Partial<EstadoFiscalidad> | null;
    return { ...ESTADO_INICIAL, ...(guardado ?? {}) };
  } catch {
    return ESTADO_INICIAL;
  }
}
