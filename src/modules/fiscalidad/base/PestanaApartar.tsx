import { formatearPrecio, formatearPrecioEntero } from '../../finanzas/lineas';
import { useEstadoFiscalidad } from '../estadoFiscalidad';
import { fmtPct } from '../format';
import { useDecisionesSocietarias } from '../useDecisionesSocietarias';
import type { ResumenFiscal } from '../useResumenFiscal';
import { BarraH } from './BarraH';
import { CampoNumero } from './CampoNumero';
import { COLOR } from './colores';
import { Documento } from './Documento';
import { Kpis } from './Kpis';
import { Pregunta } from './Pregunta';
import { Sobres } from './Sobres';
import { TablaBase } from './TablaBase';
import { Tarjeta } from './Tarjeta';

export function PestanaApartar({ r }: { r: ResumenFiscal }) {
  const { estado, cambiar } = useEstadoFiscalidad();
  const { data: decisiones } = useDecisionesSocietarias();
  const conventions = (decisiones ?? []).filter((d) => /convention|locaux|mise à disposition/i.test(`${d.tipo} ${d.titulo}`));
  const sobra = r.banco - r.totalApartar;
  const max = Math.max(r.banco, ...r.apartar.map((a) => a.importe), 1);
  const meses = r.plan.length;
  const tramo = `${r.plan[0]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}–${r.plan[r.plan.length - 1]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}`;
  const locaux = r.gerantConfig?.indemnite_locaux_mensual ?? 0;
  const telefono = r.gerantConfig?.reembolso_telefono_mensual ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <Kpis
        items={[
          { etiqueta: 'Total a apartar', valor: formatearPrecioEntero(r.totalApartar) },
          { etiqueta: 'Kilometraje (455)', valor: formatearPrecioEntero(r.km455) },
          { etiqueta: `Casa ${tramo}`, valor: formatearPrecioEntero(r.casa.total), nota: estado.casaMetodo === 'fija' ? 'importe fijo del CRM' : 'reparto por m²' },
          { etiqueta: 'Banco (512)', valor: formatearPrecioEntero(r.banco) },
          { etiqueta: sobra >= 0 ? 'Sobra' : 'Falta', valor: formatearPrecioEntero(Math.abs(sobra)), tono: sobra >= 0 ? 'ok' : 'ko' },
        ]}
      />
      <Tarjeta>
        <Pregunta
          pregunta="¿Llega el dinero del banco para todo lo que hay que pagar?"
          cifra={sobra >= 0 ? `Sí, sobran ${formatearPrecioEntero(sobra)}` : `No, faltan ${formatearPrecioEntero(-sobra)}`}
          tono={sobra >= 0 ? 'ok' : 'ko'}
          subtitulo={`banco ${formatearPrecioEntero(r.banco)} (cuenta 512 del libro) frente a ${formatearPrecioEntero(r.totalApartar)} apartados`}
        />
        <div className="mt-4">
          {r.apartar.map((a, i) => (
            <BarraH key={a.clave} etiqueta={a.concepto} valor={a.importe} max={max} color={COLOR.grisOscuro} retraso={i * 40} />
          ))}
          <BarraH etiqueta="En el banco hoy" valor={r.banco} max={max} color={COLOR.verde} retraso={r.apartar.length * 40} />
        </div>
        {r.anticipos4191 > 0 && (
          <p className="text-xs text-gray-600 mt-2">
            En el banco están también los anticipos de clientes (4191: {formatearPrecioEntero(r.anticipos4191)}), que son obras por hacer, no dinero libre.
          </p>
        )}
      </Tarjeta>
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta>
          <Pregunta
            pregunta="¿Cuánto hay que apartar para devolver al gérant?"
            cifra={formatearPrecioEntero(r.km455 + r.casa.total)}
            subtitulo={`kilometraje ${formatearPrecioEntero(r.km455)} + gastos de casa ${tramo} ${formatearPrecioEntero(r.casa.total)}`}
          />
          <fieldset className="mt-3">
            <legend className="text-xs text-gray-600 mb-1">Cómo se calculan los gastos de casa</legend>
            <div className="flex flex-col gap-1.5">
              {(
                [
                  ['fija', `Importe fijo del CRM (${formatearPrecio(locaux)} locaux + ${formatearPrecio(telefono)} teléfono al mes)`],
                  ['m2', 'Coste real repartido por m²'],
                ] as const
              ).map(([valor, texto]) => (
                <label key={valor} className="flex items-center gap-2 text-sm text-gray-800 min-h-[32px]">
                  <input type="radio" name="casa-metodo" checked={estado.casaMetodo === valor} onChange={() => cambiar({ casaMetodo: valor })} className="accent-[rgb(var(--color-brand))]" />
                  {texto}
                </label>
              ))}
            </div>
          </fieldset>
          {estado.casaMetodo === 'm2' && (
            <>
              <div className="grid grid-cols-2 gap-2.5 mt-3">
                <CampoNumero etiqueta="m² usados por la empresa" valor={estado.m2Empresa} onCambio={(n) => cambiar({ m2Empresa: n })} marca="ejemplo" />
                <CampoNumero etiqueta="m² de la casa" valor={estado.m2Casa} onCambio={(n) => cambiar({ m2Casa: n })} marca="ejemplo" />
                <CampoNumero etiqueta="Taxe foncière al año" valor={estado.taxeAnual} onCambio={(n) => cambiar({ taxeAnual: n })} marca="ejemplo" sufijo="€" />
                <CampoNumero etiqueta="Luz al mes" valor={estado.luzMes} onCambio={(n) => cambiar({ luzMes: n })} marca="ejemplo" sufijo="€" />
                <CampoNumero etiqueta="Internet al mes" valor={estado.internetMes} onCambio={(n) => cambiar({ internetMes: n })} marca="ejemplo" sufijo="€" />
                <CampoNumero etiqueta="% de internet para la empresa" valor={estado.pctInternet} onCambio={(n) => cambiar({ pctInternet: n })} marca="ejemplo" sufijo="%" />
              </div>
              <div className="mt-3">
                <TablaBase
                  cabecera={['Concepto', 'Reparto', tramo]}
                  filas={[
                    { celdas: ['Taxe foncière: parte del despacho', `${estado.m2Empresa} de ${estado.m2Casa} m²`, formatearPrecio(r.casa.desglose.taxe * meses)] },
                    { celdas: ['Luz: parte del despacho', fmtPct(r.casa.ratio), formatearPrecio(r.casa.desglose.luz * meses)] },
                    { celdas: ['Internet: parte profesional', fmtPct(estado.pctInternet / 100), formatearPrecio(r.casa.desglose.internet * meses)] },
                    { celdas: ['Teléfono (CRM)', `${formatearPrecio(telefono)}/mes`, formatearPrecio(r.casa.desglose.telefono * meses)] },
                    { total: true, celdas: ['Total', '', formatearPrecio(r.casa.total)] },
                  ]}
                />
              </div>
            </>
          )}
        </Tarjeta>
        <Tarjeta>
          <h2 className="text-[17px] sm:text-[22px] font-medium text-gray-900 mb-2">Para deducirlo hace falta un papel firmado</h2>
          <p className="text-sm text-gray-700">
            La empresa solo puede pagar una parte de la casa si existe una <b>convention de mise à disposition</b> entre la EURL y el gérant: dice cuántos m² usa, desde cuándo y
            cómo se calcula (importe fijo o reparto de taxe foncière, luz, internet). Sin ella, Hacienda puede rechazar el gasto.
          </p>
          <div className="mt-2">
            {conventions.length === 0 ? (
              <Documento estado="ko" titulo="Convention de mise à disposition" detalle="No está en el registro de décisions (pestaña Documentos)." />
            ) : (
              conventions.map((d) => (
                <Documento
                  key={d.id}
                  estado={d.documento_url ? 'ok' : 'med'}
                  titulo={`${d.titulo} (n.º ${d.numero})`}
                  detalle={d.documento_url ? 'PDF firmado en el CRM' : 'Registrada en el CRM, sin el PDF firmado subido (pestaña Documentos).'}
                />
              ))
            )}
            <Documento estado="ko" titulo="Avis de taxe foncière, facturas de luz e internet" detalle="No están en el CRM: en el reparto por m² los importes son ejemplos." />
            <Documento estado={r.km455 > 0 ? 'ok' : 'med'} titulo="Kilometraje" detalle={`Cada trayecto con su asiento en 6251/455; debido hoy: ${formatearPrecio(r.km455)}.`} />
          </div>
          {estado.casaMetodo === 'm2' && (
            <p className="text-xs text-gray-600 mt-2">
              La taxe foncière y la luz se reparten por m² ({estado.m2Empresa} m² = {fmtPct(r.casa.ratio)}); el teléfono y el internet por uso.
            </p>
          )}
        </Tarjeta>
      </div>
      <Tarjeta>
        <h2 className="text-[17px] sm:text-[22px] font-medium text-gray-900 mb-3">Sobres de pagos pendientes</h2>
        <Sobres r={r} />
      </Tarjeta>
    </div>
  );
}
