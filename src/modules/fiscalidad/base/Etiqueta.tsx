// Marca junto a un campo: «ejemplo» = dato que no está en el CRM (editable, guardado en este navegador);
// «CRM» = dato que viene de la base de datos.
export function Etiqueta({ tipo }: { tipo: 'ejemplo' | 'CRM' }) {
  return tipo === 'ejemplo' ? (
    <span className="inline-block text-[11px] rounded-full px-[7px] ml-1 align-middle bg-[rgb(var(--fisc-ejemplo-bg))] text-[rgb(var(--fisc-ejemplo-text))]">
      ejemplo
    </span>
  ) : (
    <span className="inline-block text-[11px] rounded-full px-[7px] ml-1 align-middle bg-brand-light text-brand">CRM</span>
  );
}
