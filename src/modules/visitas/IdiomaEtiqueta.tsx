import { idiomaVisita } from './semanaVisitas';

// Etiqueta del idioma de la visita: FR en verde oscuro, ES en blanco con borde verde (diseño del
// 12/12). `compacta` = solo el código, para los bloques del calendario.
export function IdiomaEtiqueta({ idioma, compacta = false }: { idioma: string | null | undefined; compacta?: boolean }) {
  const codigo = idiomaVisita(idioma);
  if (!codigo) return null;
  const fr = codigo === 'FR';
  const titulo = fr ? 'Visita en francés' : 'Visita en español';
  if (compacta) {
    return (
      <span
        title={titulo}
        className={`inline-block shrink-0 rounded px-1 text-[9px] font-bold leading-[14px] tracking-wide ${
          fr ? 'bg-brand-dark text-white' : 'bg-surface text-brand ring-1 ring-inset ring-brand'
        }`}
      >
        {codigo}
      </span>
    );
  }
  return (
    <span
      title={titulo}
      className={`inline-flex items-center gap-1.5 rounded-full py-px pl-0.5 pr-2 text-[11px] font-medium leading-[18px] whitespace-nowrap ${
        fr ? 'bg-brand-dark text-white' : 'bg-surface text-brand ring-1 ring-inset ring-brand'
      }`}
    >
      <b className={`rounded-full px-1.5 text-[10px] font-bold tracking-wide ${fr ? 'bg-white text-brand-dark' : 'bg-brand text-white'}`}>
        {codigo}
      </b>
      {fr ? 'Français' : 'Español'}
    </span>
  );
}
