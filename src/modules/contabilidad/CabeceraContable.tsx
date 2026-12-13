import type { ReactNode } from 'react';
import { InfoTooltip } from '../../components/ui/InfoTooltip';

type CabeceraContableProps = {
  titulo: string;
  descripcion?: ReactNode;
  ayuda?: ReactNode;
  acciones?: ReactNode;
};

// Cabecera de cada pestaña de Contabilidad: título de documento, una línea de descripción y las
// acciones a la derecha, con filete inferior (diseño elegido por Gabriel el 12/12, propuesta 9).
export function CabeceraContable({ titulo, descripcion, ayuda, acciones }: CabeceraContableProps) {
  return (
    <header className="flex justify-between items-end gap-4 flex-wrap border-b border-gray-200 pb-3.5 mb-5">
      <div className="min-w-0">
        <h2 className="text-[28px] leading-tight font-bold tracking-tight text-gray-900 flex items-center gap-2">
          {titulo}
          {ayuda && <InfoTooltip>{ayuda}</InfoTooltip>}
        </h2>
        {descripcion && <p className="text-sm text-gray-500 max-w-[74ch] mt-0.5">{descripcion}</p>}
      </div>
      {acciones && <div className="flex items-center gap-2 flex-wrap">{acciones}</div>}
    </header>
  );
}
