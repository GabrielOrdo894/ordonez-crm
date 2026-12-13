import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, AlertTriangle, Paperclip } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { Button } from '../../../components/ui/Button';
import { fechaCorta, hoyLocalIso } from '../../../lib/fechas';
import type { Proveedor } from './types';
import { formatearPrecio } from '../lineas';
import { cuentaLabel } from '../gastos/categorias';
import { datosQueFaltan, inicialesProveedor } from './directorio';

type ProveedorPreviewProps = {
  proveedor: Proveedor;
  onVolver: () => void;
  onEditar: () => void;
};

type GastoFicha = {
  id: string;
  fecha: string | null;
  descripcion: string | null;
  importe_base: number | null;
  importe_iva: number | null;
  num_factura_proveedor: string | null;
  adjunto_url: string | null;
};

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// Ficha del proveedor (diseño «Proveedores», 2026-12-12): cifras del año, gasto por mes, datos
// fiscales y últimos gastos. Solo gastos pagados: los pendientes no cuentan hasta confirmarse.
export function ProveedorPreview({ proveedor, onVolver, onEditar }: ProveedorPreviewProps) {
  const { data: gastos } = useQuery({
    queryKey: ['gastos', 'por-proveedor', proveedor.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos')
        .select('id, fecha, descripcion, importe_base, importe_iva, num_factura_proveedor, adjunto_url')
        .eq('proveedor_id', proveedor.id)
        .eq('estado_gasto', 'pagado')
        .order('fecha', { ascending: false });
      if (error) throw error;
      return data as GastoFicha[];
    },
  });

  const anio = hoyLocalIso().slice(0, 4);
  const cifras = useMemo(() => {
    const delAnio = (gastos ?? []).filter((g) => g.fecha?.startsWith(anio));
    const totalDe = (g: GastoFicha) => (g.importe_base ?? 0) + (g.importe_iva ?? 0);
    const porMes = MESES.map((_, i) =>
      delAnio.filter((g) => Number(g.fecha!.slice(5, 7)) === i + 1).reduce((s, g) => s + totalDe(g), 0),
    );
    const total = delAnio.reduce((s, g) => s + totalDe(g), 0);
    return {
      total,
      cantidad: delAnio.length,
      medio: delAnio.length ? total / delAnio.length : 0,
      ultimo: gastos?.[0]?.fecha ?? null,
      porMes,
      maxMes: Math.max(...porMes, 1),
    };
  }, [gastos, anio]);

  const esFr = proveedor.pais === 'Francia';
  const falta = datosQueFaltan(proveedor);
  const datos: [string, string | null][] = [
    [esFr ? 'SIRET' : 'CIF', proveedor.identificador],
    ...(esFr ? ([['TVA', proveedor.identificador_extra]] as [string, string | null][]) : []),
    ['Cuenta habitual', proveedor.cuenta_contable_habitual ? cuentaLabel(proveedor.cuenta_contable_habitual) : null],
    ['Dirección', proveedor.direccion],
    ['Teléfono', proveedor.telefono],
    ['Email', proveedor.email],
  ];

  return (
    <div className="max-w-5xl mx-auto animate-[scale-in_180ms_ease-out]">
      <button onClick={onVolver} className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 mb-3">
        <ArrowLeft size={15} />
        Volver a proveedores
      </button>

      <div className="flex items-center gap-3.5 flex-wrap mb-4">
        <div className="w-[52px] h-[52px] rounded bg-brand-light text-brand grid place-items-center font-bold text-[17px]">
          {inicialesProveedor(proveedor.razon_social)}
        </div>
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-gray-900">{proveedor.razon_social || 'Sin nombre'}</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {[proveedor.pais, proveedor.cuenta_contable_habitual ? `cuenta ${proveedor.cuenta_contable_habitual}` : null]
              .filter(Boolean)
              .join(' · ') || 'Ficha del proveedor'}
          </p>
        </div>
        <div className="ml-auto">
          <Button onClick={onEditar}>Editar</Button>
        </div>
      </div>

      {falta.length > 0 && (
        <div
          className="flex items-center gap-2 rounded-sm px-3.5 py-2.5 mb-4 text-sm"
          style={{ backgroundColor: 'rgb(var(--badge-pendiente-bg))', color: 'rgb(var(--badge-pendiente-text))' }}
        >
          <AlertTriangle size={15} />
          Faltan datos: {falta.join(', ')}.
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
        {[
          [`Gasto ${anio}`, formatearPrecio(cifras.total)],
          ['Facturas / tickets', String(cifras.cantidad)],
          ['Ticket medio', formatearPrecio(cifras.medio)],
          ['Último gasto', fechaCorta(cifras.ultimo)],
        ].map(([label, valor]) => (
          <div key={label} className="bg-surface border border-gray-200 rounded-sm px-4 py-3.5">
            <p className="text-xs uppercase tracking-wide text-gray-400">{label}</p>
            <p className="text-xl font-semibold text-gray-900 tabular-nums mt-1">{valor}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-3 mb-3">
        <section className="bg-surface border border-gray-200 rounded-sm p-4">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Gasto por mes · {anio}</h3>
          <div className="flex items-end gap-1.5 h-[170px]">
            {cifras.porMes.map((v, i) => (
              <div key={i} className="flex-1 h-full flex flex-col justify-end items-center gap-1.5">
                <div
                  className="w-full max-w-[28px] bg-brand rounded-t-sm"
                  style={{ height: `${Math.max(2, (v / cifras.maxMes) * 100)}%`, opacity: v ? 1 : 0.15 }}
                  title={`${MESES[i]}: ${formatearPrecio(v)}`}
                />
                <span className="text-[10.5px] text-gray-400">{MESES[i]}</span>
              </div>
            ))}
          </div>
        </section>
        <section className="bg-surface border border-gray-200 rounded-sm p-4">
          <h3 className="text-sm font-semibold text-gray-900 mb-3">Datos fiscales y contacto</h3>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
            {datos.map(([label, valor]) => (
              <div key={label} className="contents">
                <dt className="text-xs text-gray-400 pt-0.5">{label}</dt>
                <dd className="text-gray-900 break-words">{valor || <span className="text-gray-400">Sin rellenar</span>}</dd>
              </div>
            ))}
          </dl>
        </section>
      </div>

      <section className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <h3 className="text-sm font-semibold text-gray-900 px-4 pt-3.5 pb-3">Últimos gastos vinculados</h3>
        {gastos && gastos.length === 0 && (
          <p className="text-sm text-gray-400 px-4 pb-4">Sin gastos registrados con este proveedor todavía.</p>
        )}
        {gastos && gastos.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse min-w-[600px] text-sm">
              <thead>
                <tr className="bg-brand text-white text-xs uppercase tracking-wide">
                  <th className="text-left px-3 py-2 font-medium">Fecha</th>
                  <th className="text-left px-3 py-2 font-medium">Concepto</th>
                  <th className="text-left px-3 py-2 font-medium">Nº factura</th>
                  <th className="text-right px-3 py-2 font-medium">Base</th>
                  <th className="text-right px-3 py-2 font-medium">Total</th>
                  <th className="text-left px-3 py-2 font-medium">Justificante</th>
                </tr>
              </thead>
              <tbody>
                {gastos.slice(0, 10).map((g) => (
                  <tr key={g.id} className="odd:bg-gray-50">
                    <td className="px-3 py-2 whitespace-nowrap tabular-nums">{fechaCorta(g.fecha)}</td>
                    <td className="px-3 py-2">{g.descripcion || 'Sin descripción'}</td>
                    <td className="px-3 py-2 text-gray-500 tabular-nums">{g.num_factura_proveedor || '—'}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{formatearPrecio(g.importe_base ?? 0)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {formatearPrecio((g.importe_base ?? 0) + (g.importe_iva ?? 0))}
                    </td>
                    <td className="px-3 py-2">
                      {g.adjunto_url ? (
                        <span className="inline-flex items-center gap-1 text-brand text-xs">
                          <Paperclip size={13} /> Adjunto
                        </span>
                      ) : (
                        <span className="text-xs font-medium" style={{ color: 'rgb(var(--badge-pendiente-text))' }}>
                          Falta
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
