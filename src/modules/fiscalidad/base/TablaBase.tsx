import type { ReactNode } from 'react';

export type FilaTabla = { celdas: ReactNode[]; total?: boolean; clave?: string };

// Tabla del diseño «Base»: cabecera verde, filas alternas, primera columna a la izquierda y el resto a
// la derecha con cifras de ancho fijo.
export function TablaBase({ cabecera, filas }: { cabecera: string[]; filas: FilaTabla[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr>
            {cabecera.map((c, i) => (
              <th key={c} className={`bg-brand text-white text-[11px] uppercase tracking-wide font-medium px-2.5 py-2 whitespace-nowrap ${i ? 'text-right' : 'text-left'}`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, n) => (
            <tr key={f.clave ?? n} className={f.total ? 'bg-brand-light font-semibold' : 'odd:bg-gray-50 hover:bg-brand-light'}>
              {f.celdas.map((c, i) => (
                <td key={i} className={`px-2.5 py-2 border-b border-gray-200 align-top ${i ? 'text-right whitespace-nowrap' : 'text-left'}`}>
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
