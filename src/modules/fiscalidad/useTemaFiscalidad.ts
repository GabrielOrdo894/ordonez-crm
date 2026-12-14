import { useState } from 'react';

export type TemaFiscalidad = 'claro' | 'oscuro';
const CLAVE_TEMA = 'fiscalidad-tema';

// Claro/oscuro SOLO de Fiscalidad (2026-12-14): se recuerda en localStorage; la primera vez sigue
// prefers-color-scheme. No toca el modo del resto del CRM (useTema / data-modo).
function temaInicial(): TemaFiscalidad {
  try {
    const guardado = localStorage.getItem(CLAVE_TEMA);
    if (guardado === 'claro' || guardado === 'oscuro') return guardado;
  } catch {
    // sin localStorage: se sigue la preferencia del sistema
  }
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'oscuro' : 'claro';
}

export function useTemaFiscalidad() {
  const [tema, setTema] = useState<TemaFiscalidad>(temaInicial);
  // Solo se guarda al pulsar el botón: hasta entonces manda la preferencia del sistema.
  const alternar = () => {
    const siguiente: TemaFiscalidad = tema === 'oscuro' ? 'claro' : 'oscuro';
    setTema(siguiente);
    try {
      localStorage.setItem(CLAVE_TEMA, siguiente);
    } catch {
      // ignorado: el tema vale para esta visita
    }
  };
  return { tema, alternar };
}
