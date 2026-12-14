import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { formatearPrecio } from '../finanzas/lineas';
import { porcentajeIva } from '../finanzas/iva';
import { CampoNumero } from '../fiscalidad/base/CampoNumero';
import { Desplegable } from '../fiscalidad/base/Desplegable';
import { TablaBase } from '../fiscalidad/base/TablaBase';
import { baseSinIvaDePago, type GastoFr, type PagoFr } from './calculoCa3';
import type { useCa3Mes } from './useCa3Mes';

type Ca3 = ReturnType<typeof useCa3Mes>;

const fecha = (f: string | null) => (f ? new Date(`${f.slice(0, 10)}T00:00:00`).toLocaleDateString('es', { day: '2-digit', month: 'short' }) : '—');

function ListaCobros({ pagos }: { pagos: PagoFr[] }) {
  const navigate = useNavigate();
  return (
    <ul className="mt-1.5 bg-gray-50 border border-gray-200 rounded-sm divide-y divide-gray-200 text-xs">
      {[...pagos]
        .sort((a, b) => a.fecha.localeCompare(b.fecha))
        .map((p, i) => (
          <li key={`${p.facturas.id}-${p.fecha}-${i}`} className="grid grid-cols-[52px_minmax(0,1fr)_auto] gap-2 px-2.5 py-1.5">
            <span className="text-gray-500">{fecha(p.fecha)}</span>
            <span className="truncate">
              <button type="button" onClick={() => navigate('/finanzas/facturas', { state: { verDocId: p.facturas.id, verDocTipo: 'factura' } })} className="text-brand hover:underline">
                {p.facturas.numero ?? 'Factura'}
              </button>
              <span className="text-gray-500"> · {p.facturas.cliente_nombre ?? '—'}</span>
            </span>
            <span className="text-right whitespace-nowrap">
              {formatearPrecio(p.monto)} <span className="text-gray-500">(base {formatearPrecio(baseSinIvaDePago(p))})</span>
            </span>
          </li>
        ))}
    </ul>
  );
}

function ListaGastos({ gastos }: { gastos: GastoFr[] }) {
  const navigate = useNavigate();
  return (
    <ul className="mt-1.5 bg-gray-50 border border-gray-200 rounded-sm divide-y divide-gray-200 text-xs">
      {[...gastos]
        .sort((a, b) => (a.fecha ?? '').localeCompare(b.fecha ?? ''))
        .map((g) => (
          <li key={g.id} className="grid grid-cols-[52px_minmax(0,1fr)_auto] gap-2 px-2.5 py-1.5">
            <span className="text-gray-500">{fecha(g.fecha)}</span>
            <span className="truncate">
              <button type="button" onClick={() => navigate('/contabilidad/gastos', { state: { verGastoId: g.id } })} className="text-brand hover:underline">
                {g.proveedor ?? g.descripcion ?? 'Gasto'}
              </button>
              {g.cuenta_contable && <span className="text-gray-500"> · {g.cuenta_contable}</span>}
            </span>
            <span className="text-right whitespace-nowrap">
              base {formatearPrecio(g.importe_base ?? 0)}
              {(g.importe_iva ?? 0) !== 0 && <span className="text-gray-500"> · TVA {formatearPrecio(g.importe_iva ?? 0)}</span>}
            </span>
          </li>
        ))}
    </ul>
  );
}

// Paso 1 del asistente: lo que entra en la CA3 (cobros y gastos del mes) y lo que falta revisar.
export function Ca3PasoRevisar({ ca3, onCredito }: { ca3: Ca3; onCredito: (n: number) => void }) {
  const { data: pendientes } = useQuery({
    queryKey: ['gastos', 'iva-fr-pendientes', ca3.mesISO],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos')
        .select('id')
        .eq('pais', 'Francia')
        .eq('estado_gasto', 'pendiente')
        .gte('fecha', ca3.inicioMes)
        .lte('fecha', ca3.finMes);
      if (error) throw error;
      return data as { id: string }[];
    },
  });

  const porTipo = (tipo: string) => ca3.pagos.filter((p) => p.facturas.tipo_iva === tipo);
  const filaCobros = (tipo: string, etiqueta: string) => {
    const ps = porTipo(tipo);
    const base = ps.reduce((s, p) => s + baseSinIvaDePago(p), 0);
    const tva = (base * porcentajeIva(tipo)) / 100;
    return { ps, base, tva, etiqueta };
  };
  const cobros = [filaCobros('TVA_10', 'Obras al 10 % (vivienda de más de 2 años)'), filaCobros('TVA_20', 'Trabajos al 20 %'), filaCobros('EXENTO', 'Sin TVA (E2)')].filter(
    (c) => c.ps.length > 0,
  );
  const otrosTipos = ca3.pagos.filter((p) => !['TVA_10', 'TVA_20', 'EXENTO'].includes(p.facturas.tipo_iva ?? ''));

  const autoliquidados = ca3.gastos.filter((g) => g.tipo_iva === 'INTRACOM' || g.tipo_iva === 'IMPORTACION');
  const conTva = ca3.gastos.filter((g) => !autoliquidados.includes(g) && (g.importe_iva ?? 0) !== 0);
  const sinTva = ca3.gastos.filter((g) => !autoliquidados.includes(g) && (g.importe_iva ?? 0) === 0);
  const tvaSinImporte = sinTva.filter((g) => g.tipo_iva === 'TVA_20' || g.tipo_iva === 'TVA_10');
  const sinCuenta = ca3.gastos.filter((g) => !g.cuenta_contable);
  const suma = (gs: GastoFr[], campo: 'importe_base' | 'importe_iva') => gs.reduce((s, g) => s + (g[campo] ?? 0), 0);

  const avisos: string[] = [];
  if (ca3.estado === 'en_curso') avisos.push('El mes todavía no ha terminado: podrás declararla en cuanto acabe. Las cifras pueden cambiar.');
  if (ca3.anteriorSinDeclarar) avisos.push('El mes anterior no está marcado como declarado: su crédito de TVA no se arrastra. Revisa la línea 22 a mano.');
  if ((pendientes?.length ?? 0) > 0)
    avisos.push(`${pendientes!.length} gasto(s) de este mes siguen pendientes de revisar en Gastos: no deducen TVA hasta registrarlos como pagados.`);
  if (tvaSinImporte.length > 0) avisos.push(`${tvaSinImporte.length} gasto(s) con tipo de TVA francés pero sin importe de TVA: ¿falta la factura a nombre de la EURL?`);
  if (sinCuenta.length > 0) avisos.push(`${sinCuenta.length} gasto(s) sin cuenta contable.`);
  if (otrosTipos.length > 0) avisos.push(`${otrosTipos.length} cobro(s) con un tipo de IVA que no es francés: no van en la CA3 francesa tal cual, confírmalo con el contable.`);
  if (ca3.estado === 'declarado' && ca3.lineasCambiadas.length > 0)
    avisos.push(
      `Desde que se declaró han cambiado las líneas ${ca3.lineasCambiadas.join(', ')}. No se rectifica esta CA3: la diferencia va en la línea 21 (a favor) o 15 (a reingresar) de la próxima.`,
    );

  return (
    <div className="flex flex-col gap-5">
      <section>
        <h3 className="text-base font-semibold text-gray-900 mb-1">Ventas cobradas</h3>
        <p className="text-sm text-gray-700 mb-2">
          Con <b>TVA sur encaissements</b> la TVA de las obras se declara el mes en que se <b>cobra</b>, no cuando se factura. Este mes entraron {ca3.pagos.length}{' '}
          cobro(s) de Francia.
        </p>
        {cobros.length > 0 ? (
          <TablaBase
            cabecera={['Tipo', 'Base sin TVA', 'TVA']}
            filas={[
              ...cobros.map((c) => ({ clave: c.etiqueta, celdas: [`${c.etiqueta} · ${c.ps.length}`, formatearPrecio(c.base), formatearPrecio(c.tva)] })),
              { total: true, celdas: ['TVA cobrada', formatearPrecio(cobros.reduce((s, c) => s + c.base, 0)), formatearPrecio(cobros.reduce((s, c) => s + c.tva, 0))] },
            ]}
          />
        ) : (
          <p className="text-sm text-gray-500">Ningún cobro este mes.</p>
        )}
        {ca3.pagos.length > 0 && (
          <div className="mt-1">
            <Desplegable titulo={`Ver los ${ca3.pagos.length} cobros`}>
              <ListaCobros pagos={ca3.pagos} />
            </Desplegable>
          </div>
        )}
        {ca3.rectificativas.length > 0 && (
          <p className="text-xs text-gray-600 mt-2">
            {ca3.rectificativas.length} factura(s) rectificativa(s) emitida(s) este mes: van en B5 y en la línea 21 (por fecha de emisión).
          </p>
        )}
      </section>

      <section>
        <h3 className="text-base font-semibold text-gray-900 mb-1">Gastos del mes</h3>
        <p className="text-sm text-gray-700 mb-2">La TVA de las compras con factura a nombre de la EURL se resta. Las compras a proveedores de otro país de la UE se autoliquidan: suman cero, pero hay que declararlas.</p>
        <TablaBase
          cabecera={['Gastos', 'Base', 'TVA']}
          filas={[
            { clave: 'con', celdas: [`Con TVA francesa deducible · ${conTva.length}`, formatearPrecio(suma(conTva, 'importe_base')), formatearPrecio(suma(conTva, 'importe_iva'))] },
            { clave: 'ue', celdas: [`Intra-UE o importación, autoliquidados · ${autoliquidados.length}`, formatearPrecio(suma(autoliquidados, 'importe_base')), 'suma 0'] },
            { clave: 'sin', celdas: [`Sin TVA deducible (exentos, IVA español…) · ${sinTva.length}`, formatearPrecio(suma(sinTva, 'importe_base')), formatearPrecio(0)] },
          ]}
        />
        <div className="flex flex-col mt-1">
          {conTva.length > 0 && (
            <Desplegable titulo={`Ver los ${conTva.length} gastos con TVA`}>
              <ListaGastos gastos={conTva} />
            </Desplegable>
          )}
          {autoliquidados.length > 0 && (
            <Desplegable titulo={`Ver los ${autoliquidados.length} autoliquidados`}>
              <ListaGastos gastos={autoliquidados} />
            </Desplegable>
          )}
          {sinTva.length > 0 && (
            <Desplegable titulo={`Ver los ${sinTva.length} sin TVA`}>
              <ListaGastos gastos={sinTva} />
            </Desplegable>
          )}
        </div>
      </section>

      <section>
        <h3 className="text-base font-semibold text-gray-900 mb-2">Avisos</h3>
        {avisos.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-brand">
            <CheckCircle2 size={16} /> Nada pendiente de revisar en este mes.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {avisos.map((a) => (
              <li key={a} className="flex items-start gap-2 text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-sm px-3 py-2">
                <AlertTriangle size={15} className="shrink-0 mt-0.5" />
                {a}
              </li>
            ))}
          </ul>
        )}
        <div className="max-w-[280px] mt-3">
          <CampoNumero etiqueta="Crédito del mes anterior (línea 22)" valor={ca3.creditoAnterior} onCambio={onCredito} deshabilitado={ca3.estado === 'declarado'} sufijo="€" />
        </div>
      </section>
    </div>
  );
}
