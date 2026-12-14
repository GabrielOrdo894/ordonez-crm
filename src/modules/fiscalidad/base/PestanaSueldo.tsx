import { formatearPrecio, formatearPrecioEntero } from '../../finanzas/lineas';
import { useEstadoFiscalidad } from '../estadoFiscalidad';
import { fmtPct } from '../format';
import { TabCotisations } from '../TabCotisations';
import { TabSalarioDividendos } from '../TabSalarioDividendos';
import { TabSimulador } from '../TabSimulador';
import type { ResumenFiscal } from '../useResumenFiscal';
import { BarraH } from './BarraH';
import { CampoNumero } from './CampoNumero';
import { CampoSueldo } from './CampoSueldo';
import { COLOR } from './colores';
import { FraseResultado } from './FraseResultado';
import { Kpis } from './Kpis';
import { Pregunta } from './Pregunta';
import { QueHacer } from './QueHacer';
import { SubPestanas } from './SubPestanas';
import { useSubPestana } from './useSubPestana';
import { TablaBase } from './TablaBase';
import { Tarjeta } from './Tarjeta';

const HERRAMIENTAS = [
  { id: 'cotisations', etiqueta: 'Cotisations URSSAF' },
  { id: 'salario', etiqueta: 'Salario o dividendos' },
  { id: 'simulador', etiqueta: 'Simulador completo' },
] as const;

export function PestanaSueldo({ r, anio, onAnio }: { r: ResumenFiscal; anio: number; onAnio: (a: number) => void }) {
  const { estado, cambiar } = useEstadoFiscalidad();
  const [ver, setVer] = useSubPestana([...HERRAMIENTAS]);
  const m = r.sueldoMes;
  const u = r.urssafMes.mensual;
  const pendientes = r.plan.filter((p) => !p.pagado);
  const pagados = r.plan.filter((p) => p.pagado);
  const nombres = (ms: typeof r.plan) => ms.map((p) => p.etiqueta.slice(0, 3).toLowerCase()).join(' y ');
  const pasa = r.mesesPendientes > 0 && r.maximo.porMes < m;
  const maxBarra = Math.max(r.sueldoPagado, r.sueldoPendiente, r.maximo.extra, 1);
  const tramo = `${r.plan[0]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}–${r.plan[r.plan.length - 1]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}`;
  let acNeto = 0;
  let acUrssaf = 0;
  return (
    <div className="flex flex-col gap-4">
      <Kpis
        items={[
          { etiqueta: 'URSSAF al mes', valor: formatearPrecioEntero(u), tono: 'ko', nota: `por ${formatearPrecioEntero(m)} netos` },
          { etiqueta: 'Coste al mes', valor: formatearPrecioEntero(m + u) },
          { etiqueta: `Neto ${tramo}`, valor: formatearPrecioEntero(r.netoAnio) },
          { etiqueta: `URSSAF ${tramo}`, valor: formatearPrecioEntero(r.urssafAnio) },
          ...(r.mesesPendientes > 0
            ? [{ etiqueta: `Máximo ${nombres(pendientes)}`, valor: `${formatearPrecioEntero(r.maximo.porMes)}/mes`, tono: pasa ? ('ko' as const) : ('ok' as const), nota: `sin pérdidas en ${r.anio}` }]
            : []),
        ]}
      />
      {r.mesesPendientes > 0 && (
        <Tarjeta>
          <Pregunta
            pregunta={`¿Cuánto te puedes pagar en ${pendientes.map((p) => p.etiqueta.toLowerCase()).join(' y ')} sin que la empresa pierda dinero?`}
            cifra={`${formatearPrecioEntero(r.maximo.porMes)} al mes`}
            tono={pasa ? 'ko' : 'ok'}
          />
          <div className="mt-4">
            <BarraH etiqueta={`Ya pagado (${nombres(pagados) || '—'})`} valor={r.sueldoPagado} max={maxBarra} color={COLOR.verde} />
            <BarraH etiqueta={`Previsto ${nombres(pendientes)}`} valor={r.sueldoPendiente} max={maxBarra} color={pasa ? COLOR.rojo : COLOR.verde} retraso={60} />
            <BarraH etiqueta={`Máximo ${nombres(pendientes)}`} valor={r.maximo.extra} max={maxBarra} color={COLOR.grisOscuro} retraso={120} />
          </div>
          <FraseResultado r={r} />
        </Tarjeta>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta>
          <Pregunta
            pregunta={`Por cada ${formatearPrecioEntero(m)} netos al mes, ¿cuánto va a la URSSAF?`}
            cifra={formatearPrecioEntero(u)}
            subtitulo={
              <>
                al mes, encima del neto ({fmtPct(m > 0 ? u / m : 0)}). La empresa gasta <b>{formatearPrecioEntero(m + u)}</b> al mes.
              </>
            }
          />
          <CampoSueldo configurado={r.mensualConfigurado} etiqueta="Sueldo neto al mes a simular" />
          <TablaBase
            cabecera={['Concepto', 'Al mes', '% del neto']}
            filas={[
              ...r.urssafMes.conceptos.map((c) => ({ clave: c.clave, celdas: [c.etiqueta, formatearPrecio(c.mensual), fmtPct(m > 0 ? c.mensual / m : 0)] })),
              { total: true, celdas: ['Total URSSAF', formatearPrecio(u), fmtPct(m > 0 ? u / m : 0)] },
            ]}
          />
          <p className="text-xs text-gray-600 mt-2">Baremo URSSAF de fiscal_config para gérant mayoritario (TNS), sobre un año entero a ese sueldo.</p>
        </Tarjeta>
        <Tarjeta>
          <h2 className="text-[17px] sm:text-[22px] font-medium text-gray-900 mb-3">{r.anio} acumulado: sueldo y cotizaciones</h2>
          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col">
              <span className="text-xs text-gray-600">Neto del año</span>
              <b className="text-lg font-semibold text-gray-900">{formatearPrecioEntero(r.netoAnio)}</b>
            </div>
            <div className="flex flex-col">
              <span className="text-xs text-gray-600">URSSAF del año</span>
              <b className="text-lg font-semibold text-gray-900">{formatearPrecioEntero(r.urssafAnio)}</b>
              <small className="text-xs text-gray-600">{fmtPct(r.netoAnio > 0 ? r.urssafAnio / r.netoAnio : 0)} del neto: pesan los mínimos</small>
            </div>
            <div className="flex flex-col">
              <span className="text-xs text-gray-600">Coste total</span>
              <b className="text-lg font-semibold text-gray-900">{formatearPrecioEntero(r.netoAnio + r.urssafAnio)}</b>
            </div>
          </div>
          <div className="max-w-[320px] mt-3">
            <CampoNumero etiqueta="Ventas que aún entren este año (sin TVA)" valor={estado.ventasPrevistas} onCambio={(n) => cambiar({ ventasPrevistas: n })} marca="ejemplo" sufijo="€" />
          </div>
          <QueHacer mal={pasa}>
            Con lo vendido{estado.ventasPrevistas ? ' y lo previsto' : ''} se pueden pagar como máximo <b>{formatearPrecioEntero(r.maximo.netoMaxAnual)}</b> netos en el año sin
            pérdidas{r.mesesPendientes > 0 && (
              <>
                : <b>{formatearPrecioEntero(r.maximo.extra)}</b> entre {nombres(pendientes)} (<b>{formatearPrecioEntero(r.maximo.porMes)}</b> al mes)
              </>
            )}
            .
          </QueHacer>
        </Tarjeta>
      </div>
      <Tarjeta>
        <h2 className="text-[17px] font-medium text-gray-900 mb-3">Plan mes a mes hasta diciembre</h2>
        <TablaBase
          cabecera={['Mes', 'Neto', 'URSSAF', 'Coste', 'Neto acumulado', 'URSSAF acumulada', 'Estado']}
          filas={r.plan.map((p) => {
            const co = r.netoAnio > 0 ? (r.urssafAnio * p.neto) / r.netoAnio : 0;
            acNeto += p.neto;
            acUrssaf += co;
            return {
              clave: p.mesISO,
              celdas: [p.etiqueta, formatearPrecio(p.neto), formatearPrecio(co), formatearPrecio(p.neto + co), formatearPrecio(acNeto), formatearPrecio(acUrssaf), p.pagado ? 'Pagado (641)' : 'Pendiente'],
            };
          })}
        />
        <p className="text-xs text-gray-600 mt-2">
          El sueldo empieza en {r.plan[0]?.etiqueta.toLowerCase() ?? '—'} de {r.anio} (gerant_config.remuneracion_desde). Los meses pagados salen de la cuenta 641 del libro.
        </p>
      </Tarjeta>
      <SubPestanas titulo="Herramientas" opciones={[...HERRAMIENTAS]} actual={ver} onElegir={setVer} />
      <div key={ver} className="fisc-sube">
        {ver === 'cotisations' && <TabCotisations anio={anio} onAnioChange={onAnio} />}
        {ver === 'salario' && <TabSalarioDividendos anio={anio} onAnioChange={onAnio} />}
        {ver === 'simulador' && <TabSimulador />}
      </div>
    </div>
  );
}
