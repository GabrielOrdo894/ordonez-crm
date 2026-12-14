import { useTema } from '../../hooks/useTema';

export type TemaFiscalidad = 'claro' | 'oscuro';

// Fiscalidad sigue el modo claro/oscuro del resto del CRM (Gabriel, 2026-12-14): su sol/luna cambia
// el modo de todo el CRM, igual que el de la barra superior.
export function useTemaFiscalidad() {
  const { modoEfectivo, alternarModo } = useTema();
  return { tema: modoEfectivo as TemaFiscalidad, alternar: alternarModo };
}
