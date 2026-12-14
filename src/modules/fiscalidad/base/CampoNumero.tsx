import { useEffect, useId, useState } from 'react';
import { Etiqueta } from './Etiqueta';

function texto(n: number) {
  return String(Math.round(n * 100) / 100).replace('.', ',');
}

function numero(v: string) {
  const x = parseFloat(v.replace(/\s|\u00a0/g, '').replace(',', '.'));
  return Number.isFinite(x) ? x : 0;
}

// Campo numérico de las herramientas de Fiscalidad: acepta coma decimal y avisa al cambiar.
export function CampoNumero({
  etiqueta,
  valor,
  onCambio,
  marca,
  sufijo,
  deshabilitado,
}: {
  etiqueta: string;
  valor: number;
  onCambio: (n: number) => void;
  marca?: 'ejemplo' | 'CRM';
  sufijo?: string;
  deshabilitado?: boolean;
}) {
  const id = useId();
  const [crudo, setCrudo] = useState(texto(valor));
  // Si el valor cambia desde otra pestaña (estado compartido), se refleja aquí salvo mientras se escribe.
  useEffect(() => {
    if (numero(crudo) !== valor) setCrudo(texto(valor));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);
  return (
    <label htmlFor={id} className="flex flex-col gap-1 min-w-0">
      <span className="text-xs text-gray-600">
        {etiqueta}
        {marca && <Etiqueta tipo={marca} />}
      </span>
      <span className="relative">
        <input
          id={id}
          inputMode="decimal"
          disabled={deshabilitado}
          value={crudo}
          onChange={(e) => {
            setCrudo(e.target.value);
            onCambio(numero(e.target.value));
          }}
          className="w-full bg-surface border border-gray-200 rounded-sm px-3 py-2 text-base sm:text-sm min-h-[44px] text-gray-900 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-hover disabled:bg-app disabled:text-gray-400"
        />
        {sufijo && <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">{sufijo}</span>}
      </span>
    </label>
  );
}
