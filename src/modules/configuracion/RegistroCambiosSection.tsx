import { useMemo, useState } from 'react';
import { GRUPO_DE_SECCION, GRUPOS_AJUSTES, seccionPorId } from './ajustesNav';
import { useRegistroCambiosConfig } from './useEstadoAjustes';

const fechaHora = (iso: string) =>
  new Date(iso).toLocaleString('es', { day: '2-digit', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit' });

// Sistema › Registro de cambios: fecha, quién, ajuste y antes → después, filtrable por persona y por grupo.
export function RegistroCambiosSection({ onIr }: { onIr: (seccion: string) => void }) {
  const { data, isLoading } = useRegistroCambiosConfig();
  const [persona, setPersona] = useState('Todas');
  const [grupo, setGrupo] = useState('');
  const filas = useMemo(() => data?.filas ?? [], [data]);

  const personas = useMemo(() => ['Todas', ...[...new Set(filas.map((f) => f.autor_nombre))].sort()], [filas]);
  const grupos = GRUPOS_AJUSTES.filter((g) => filas.some((f) => GRUPO_DE_SECCION[f.seccion]?.id === g.id));
  const visibles = filas.filter(
    (f) => (persona === 'Todas' || f.autor_nombre === persona) && (!grupo || GRUPO_DE_SECCION[f.seccion]?.id === grupo),
  );

  if (isLoading) return <div className="h-40 bg-surface border border-gray-200 rounded-sm animate-pulse" />;

  return (
    <section className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar por persona">
          {personas.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={persona === p}
              onClick={() => setPersona(p)}
              className={`rounded-full border px-3 py-0.5 text-[12.5px] ${
                persona === p ? 'bg-brand-dark border-brand-dark text-white' : 'bg-surface border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
            >
              {p}
            </button>
          ))}
        </div>
        <select
          aria-label="Filtrar por grupo"
          value={grupo}
          onChange={(e) => setGrupo(e.target.value)}
          className="border border-gray-200 rounded-sm px-2.5 py-1.5 text-sm bg-surface focus:border-brand focus:outline-none"
        >
          <option value="">Todos los grupos</option>
          {grupos.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </select>
        <span className="sm:ml-auto text-sm text-gray-600">{visibles.length === 1 ? '1 cambio' : `${visibles.length} cambios`}</span>
      </div>

      {visibles.length === 0 ? (
        <p className="border border-gray-200 rounded-sm bg-surface px-4 py-5 text-sm text-gray-500">
          {filas.length === 0 ? 'Todavía no hay cambios registrados. Cada guardado en Configuración se anotará aquí.' : 'Ningún cambio con estos filtros.'}
        </p>
      ) : (
        <div className="border border-gray-200 rounded-sm overflow-x-auto bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-brand text-white text-xs uppercase tracking-wide text-left">
                <th className="px-3 py-2 font-semibold">Fecha y hora</th>
                <th className="px-3 py-2 font-semibold">Quién</th>
                <th className="px-3 py-2 font-semibold">Ajuste</th>
                <th className="px-3 py-2 font-semibold">Antes → después</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((f) => {
                const g = GRUPO_DE_SECCION[f.seccion];
                const s = seccionPorId(f.seccion);
                return (
                  <tr
                    key={f.id}
                    tabIndex={0}
                    title="Ir al ajuste"
                    onClick={() => s && onIr(f.seccion)}
                    onKeyDown={(e) => e.key === 'Enter' && s && onIr(f.seccion)}
                    className="align-top cursor-pointer odd:bg-gray-50 hover:bg-brand-light focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
                  >
                    <td className="px-3 py-2.5 whitespace-nowrap text-gray-600">{fechaHora(f.creado_en)}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-gray-900">{f.autor_nombre}</td>
                    <td className="px-3 py-2.5">
                      <b className="block font-medium text-gray-900">{f.ajuste}</b>
                      {g && s && (
                        <small className="text-xs text-gray-500">
                          {g.label} › {s.label}
                        </small>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-gray-600">
                      {f.valor_antes ?? '(vacío)'}
                      <span className="text-gray-400 mx-1.5">→</span>
                      <b className="font-medium text-gray-900">{f.valor_despues ?? '(vacío)'}</b>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
