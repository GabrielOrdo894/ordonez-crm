import { formatearPrecio, formatearPrecioEntero } from '../../finanzas/lineas';
import { useEstadoFiscalidad } from '../estadoFiscalidad';
import { fmtPct } from '../format';
import { TabDeclaracionRenta } from '../TabDeclaracionRenta';
import type { ResumenFiscal } from '../useResumenFiscal';
import { BarraH } from './BarraH';
import { CampoNumero } from './CampoNumero';
import { COLOR } from './colores';
import { Etiqueta } from './Etiqueta';
import { fechaNum } from './fechas';
import { Kpis } from './Kpis';
import { Pregunta } from './Pregunta';
import { QueHacer } from './QueHacer';
import { TablaBase } from './TablaBase';
import { Tarjeta } from './Tarjeta';

const HIJOS = [0, 1, 2, 3];

export function PestanaRenta({ r }: { r: ResumenFiscal }) {
  const { estado, cambiar } = useEstadoFiscalidad();
  const ir = r.renta;
  const tipoMedio = ir.revenuNetImposable > 0 ? ir.impotFinal / ir.revenuNetImposable : 0;
  const porHijos = HIJOS.map((h) => ({ h, imp: r.rentaDe(r.netoAnio, h, r.pareja).impotFinal }));
  const maxHijos = Math.max(1, ...porHijos.map((x) => x.imp));
  const parejas = [0, r.pareja, r.pareja + 12000];
  const sueldo2027 = estado.sueldo2027 ?? r.mensualConfigurado * 12;
  const fechaRenta = r.declaracionIr?.fecha_limite;
  const devoluciones = r.km455 + r.casa.total;
  const queda = r.netoAnio + devoluciones + r.pareja - ir.impotFinal;
  return (
    <div className="flex flex-col gap-4">
      <Kpis
        items={[
          { etiqueta: `Impuesto del hogar ${r.anio}`, valor: formatearPrecioEntero(ir.impotFinal), tono: ir.impotFinal > 0 ? undefined : 'ok' },
          { etiqueta: 'Partes', valor: String(ir.parts).replace('.', ',') },
          { etiqueta: 'Tipo medio', valor: fmtPct(tipoMedio) },
          { etiqueta: 'Base de los dos', valor: formatearPrecioEntero(ir.revenuNetImposable) },
          { etiqueta: 'Pareja', valor: <>{formatearPrecioEntero(r.pareja)}<Etiqueta tipo="ejemplo" /></> },
        ]}
      />
      <Tarjeta>
        <Pregunta
          pregunta="¿Cuánto paga el hogar según el número de hijos?"
          cifra={formatearPrecioEntero(ir.impotFinal)}
          subtitulo={`con ${r.hijos} hijo${r.hijos === 1 ? '' : 's'}, sueldo del gérant ${formatearPrecioEntero(r.netoAnio)} y pareja ${formatearPrecioEntero(r.pareja)} (ejemplo)`}
        />
        <div className="mt-4">
          {porHijos.map((x, i) => (
            <BarraH key={x.h} etiqueta={`${x.h} hijo${x.h === 1 ? '' : 's'}`} valor={x.imp} max={maxHijos} color={x.h === r.hijos ? COLOR.verde : COLOR.grisOscuro} retraso={i * 40} />
          ))}
        </div>
        <QueHacer>
          <b>Qué hacer:</b> confirma el salario real de la pareja y la renta del año anterior; con esos datos la cifra deja de ser un ejemplo. Se declara en primavera de {r.anio + 1}
          {fechaRenta ? ` (fecha del calendario del CRM: ${fechaNum(fechaRenta)})` : ''}.
        </QueHacer>
      </Tarjeta>
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta>
          <Pregunta
            pregunta={`¿Cuánto pagaría el hogar de impuesto sobre la renta por ${r.anio}?`}
            cifra={formatearPrecioEntero(ir.impotFinal)}
            tono={ir.impotFinal > 0 ? undefined : 'ok'}
            subtitulo={`${String(ir.parts).replace('.', ',')} partes · tipo medio ${fmtPct(tipoMedio)} · ${r.casado ? 'casados o PACS' : 'soltero'} y ${r.hijos} hijo${r.hijos === 1 ? '' : 's'} (gerant_config)`}
          />
          <div className="max-w-[320px] my-3">
            <CampoNumero etiqueta="Salario neto anual de la pareja" valor={r.pareja} onCambio={(n) => cambiar({ parejaAnual: n })} marca="ejemplo" sufijo="€" />
          </div>
          <TablaBase
            cabecera={['Paso', 'Importe']}
            filas={[
              { celdas: [`Sueldo neto del gérant ${r.anio}`, formatearPrecio(r.netoAnio)] },
              { celdas: ['+ CSG no deducible (casilla 1GB)', formatearPrecio(ir.montante1GB - r.netoAnio)] },
              { celdas: ['Base de los dos tras el 10 %', formatearPrecio(ir.revenuNetImposable)] },
              { celdas: ['Impuesto antes de décote', formatearPrecio(ir.impotBruto)] },
              { celdas: ['− Décote', formatearPrecio(-ir.decote)] },
              { total: true, celdas: ['Impuesto del hogar', formatearPrecio(ir.impotFinal)] },
            ]}
          />
        </Tarjeta>
        <Tarjeta>
          <h2 className="text-[17px] sm:text-[22px] font-medium text-gray-900 mb-1">Escenarios: hijos × salario de la pareja</h2>
          <p className="text-sm text-gray-600 mb-2">Sueldo del gérant {r.anio}: {formatearPrecioEntero(r.netoAnio)}</p>
          <TablaBase
            cabecera={['Hijos', ...parejas.map((p) => `Pareja ${formatearPrecioEntero(p)}`)]}
            filas={HIJOS.map((h) => ({ clave: String(h), celdas: [`${h} hijo${h === 1 ? '' : 's'}`, ...parejas.map((p) => formatearPrecioEntero(r.rentaDe(r.netoAnio, h, p).impotFinal))] }))}
          />
          <div className="max-w-[320px] mt-4 mb-2">
            <CampoNumero etiqueta={`Sueldo neto del gérant en ${r.anio + 1}`} valor={sueldo2027} onCambio={(n) => cambiar({ sueldo2027: n })} marca="ejemplo" sufijo="€" />
          </div>
          <TablaBase
            cabecera={[`Hijos (${r.anio + 1})`, ...parejas.map((p) => `Pareja ${formatearPrecioEntero(p)}`)]}
            filas={HIJOS.map((h) => ({ clave: String(h), celdas: [`${h} hijo${h === 1 ? '' : 's'}`, ...parejas.map((p) => formatearPrecioEntero(r.rentaDe(sueldo2027, h, p).impotFinal))] }))}
          />
          <p className="text-xs text-gray-600 mt-2">
            El salario de la pareja no está confirmado: {formatearPrecioEntero(r.gerantConfig?.ingresos_conyuge_anual ?? 0)} es el valor guardado en gerant_config. Barème de fiscal_config,
            quotient familial con plafonnement y décote.
          </p>
        </Tarjeta>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta>
          <h2 className="text-[17px] font-medium text-gray-900 mb-2">La EURL paga</h2>
          <TablaBase
            cabecera={['Concepto', String(r.anio)]}
            filas={[
              { celdas: [`TVA (CA3 pendiente)`, formatearPrecioEntero(r.ca3Pendiente ? r.ca3.aPagar : 0)] },
              { celdas: ['Sueldo neto', formatearPrecioEntero(r.netoAnio)] },
              { celdas: ['URSSAF del gérant', formatearPrecioEntero(r.urssafAnio)] },
              { celdas: ['Gastos de casa', formatearPrecioEntero(r.casa.total)] },
              { celdas: ['Kilometraje debido', formatearPrecioEntero(r.km455)] },
              { celdas: ['IS', formatearPrecioEntero(r.is.total)] },
              { total: true, celdas: ['Resultado', formatearPrecioEntero(r.resultado)] },
            ]}
          />
        </Tarjeta>
        <Tarjeta>
          <h2 className="text-[17px] font-medium text-gray-900 mb-2">Llega a casa</h2>
          <TablaBase
            cabecera={['Concepto', String(r.anio)]}
            filas={[
              { celdas: ['Sueldo neto', formatearPrecioEntero(r.netoAnio)] },
              { celdas: ['Devolución de km y casa', formatearPrecioEntero(devoluciones)] },
              { celdas: ['Pareja (ejemplo)', formatearPrecioEntero(r.pareja)] },
              { celdas: ['− Renta del hogar', formatearPrecioEntero(-ir.impotFinal)] },
              { total: true, celdas: ['Queda', formatearPrecioEntero(queda)] },
            ]}
          />
        </Tarjeta>
      </div>
      <div>
        <p className="text-xs uppercase tracking-wide text-gray-600 font-semibold mt-2 mb-2">Declaración de la renta del gérant</p>
        <TabDeclaracionRenta />
      </div>
    </div>
  );
}
