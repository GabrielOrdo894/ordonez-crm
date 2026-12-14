import type { ReactNode } from 'react';

// Cabecera de cada gráfico del diseño «Base»: la pregunta, la cifra grande que la contesta y una línea
// que la explica.
export function Pregunta({ pregunta, cifra, tono, subtitulo }: { pregunta: string; cifra: ReactNode; tono?: 'ok' | 'ko'; subtitulo?: ReactNode }) {
  return (
    <div>
      <h2 className="text-[17px] sm:text-[22px] font-medium text-gray-900 mb-1.5 leading-tight">{pregunta}</h2>
      <div
        className={`text-[30px] sm:text-[44px] font-bold leading-none tracking-tight whitespace-nowrap ${
          tono === 'ok' ? 'text-brand' : tono === 'ko' ? 'text-[rgb(var(--fisc-rojo))]' : 'text-gray-900'
        }`}
      >
        {cifra}
      </div>
      {subtitulo && <div className="text-sm text-gray-600 mt-2">{subtitulo}</div>}
    </div>
  );
}
