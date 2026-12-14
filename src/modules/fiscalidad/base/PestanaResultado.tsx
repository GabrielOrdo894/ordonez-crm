import { formatearPrecio, formatearPrecioEntero } from '../../finanzas/lineas';
import { calcularIS } from '../calculos';
import { useEstadoFiscalidad } from '../estadoFiscalidad';
import { TabCierreEjercicio } from '../TabCierreEjercicio';
import { TabInmovilizado } from '../TabInmovilizado';
import { TabIS } from '../TabIS';
import { TabLiasseFiscale } from '../TabLiasseFiscale';
import type { ResumenFiscal } from '../useResumenFiscal';
import { AvisoPagoTvaComoGasto } from './AvisoPagoTvaComoGasto';
import { BarraH } from './BarraH';
import { CampoNumero } from './CampoNumero';
import { COLOR } from './colores';
import { FraseResultado } from './FraseResultado';
import { GraficoCien } from './GraficoCien';
import { Kpis } from './Kpis';
import { Pregunta } from './Pregunta';
import { QueHacer } from './QueHacer';
import { SubPestanas } from './SubPestanas';
import { useSubPestana } from './useSubPestana';
import { TablaBase } from './TablaBase';
import { Tarjeta } from './Tarjeta';

const HERRAMIENTAS = [
  { id: 'is', etiqueta: 'Impôt sur les Sociétés' },
  { id: 'inmovilizado', etiqueta: 'Inmovilizado' },
  { id: 'cierre', etiqueta: 'Cierre del ejercicio' },
  { id: 'liasse', etiqueta: 'Liasse fiscale' },
] as const;

export function PestanaResultado({ r, anio, onAnio }: { r: ResumenFiscal; anio: number; onAnio: (a: number) => void }) {
  const { estado, cambiar } = useEstadoFiscalidad();
  const [ver, setVer] = useSubPestana([...HERRAMIENTAS]);
  const perdida = Math.max(0, -r.resultado);
  const is27 = calcularIS(estado.beneficio2027, 12, r.config);
  const is27ConPerdida = calcularIS(Math.max(0, estado.beneficio2027 - perdida), 12, r.config);
  const max = Math.max(r.ventas, r.gastos + r.casa.total, r.netoAnio + r.urssafAnio, 1);
  const tramo = `${r.plan[0]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}–${r.plan[r.plan.length - 1]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}`;
  return (
    <div className="flex flex-col gap-4">
      <Kpis
        items={[
          { etiqueta: `Resultado ${r.anio}`, valor: formatearPrecioEntero(r.resultado), tono: r.resultado < 0 ? 'ko' : 'ok' },
          { etiqueta: `IS ${r.anio}`, valor: formatearPrecioEntero(r.is.total) },
          { etiqueta: 'Pérdida a compensar', valor: formatearPrecioEntero(perdida) },
          { etiqueta: `IS ${r.anio + 1} (ejemplo)`, valor: formatearPrecioEntero(is27ConPerdida.total), nota: `beneficio ${formatearPrecioEntero(estado.beneficio2027)}` },
        ]}
      />
      <AvisoPagoTvaComoGasto />
      <Tarjeta>
        <Pregunta pregunta={`¿Gana o pierde dinero la empresa en ${r.anio}?`} cifra={formatearPrecioEntero(r.resultado)} tono={r.resultado < 0 ? 'ko' : 'ok'} />
        <div className="mt-4">
          <BarraH etiqueta="Entra (ventas)" valor={r.ventas} max={max} color={COLOR.verde} />
          <BarraH etiqueta="Sale para obras y empresa" valor={r.gastos + r.casa.total} max={max} color={COLOR.grisOscuro} retraso={60} />
          <BarraH etiqueta="Sale para el gérant y URSSAF" valor={r.netoAnio + r.urssafAnio} max={max} color={COLOR.rojo} retraso={120} />
        </div>
        <FraseResultado r={r} />
      </Tarjeta>
      <Tarjeta>
        <GraficoCien r={r} />
      </Tarjeta>
      <div className="grid gap-4 lg:grid-cols-2">
        <Tarjeta>
          <Pregunta
            pregunta={`¿Cuánto impuesto de sociedades paga ${r.anio}?`}
            cifra={formatearPrecioEntero(r.is.total)}
            tono="ok"
            subtitulo={r.resultado < 0 ? `resultado ${formatearPrecioEntero(r.resultado)}: sin beneficio no hay IS. La pérdida se guarda y se resta del beneficio de ${r.anio + 1}.` : `resultado ${formatearPrecioEntero(r.resultado)}`}
          />
          <div className="mt-3">
            <TablaBase
              cabecera={['Paso', 'Importe']}
              filas={[
                { celdas: ['Ventas (706)', formatearPrecio(r.ventasLibro)] },
                ...(r.ventas !== r.ventasLibro ? [{ celdas: ['+ Ventas que aún entren (ejemplo)', formatearPrecio(r.ventas - r.ventasLibro)] }] : []),
                { celdas: ['− Gastos del libro (clase 6, sin el sueldo)', formatearPrecio(-r.gastos)] },
                { celdas: [`− Gastos de casa ${tramo}`, formatearPrecio(-r.casa.total)] },
                { celdas: [`− Sueldo neto ${tramo}`, formatearPrecio(-r.netoAnio)] },
                { celdas: ['− URSSAF del gérant', formatearPrecio(-r.urssafAnio)] },
                { total: true, celdas: [`Resultado ${r.anio}`, formatearPrecio(r.resultado)] },
                ...(r.deficitImputado > 0 ? [{ celdas: ['− Déficit de años anteriores', formatearPrecio(-r.deficitImputado)] }] : []),
                { celdas: ['IS (15 % hasta el tope, 25 % después)', formatearPrecio(r.is.total)] },
              ]}
            />
          </div>
          <p className="text-xs text-gray-600 mt-2">
            El pago de la TVA no está en la lista: no es un gasto.
            {r.pagoTvaExcluido > 0 && ` Se ha quitado ${formatearPrecio(r.pagoTvaExcluido)} de un pago de CA3 registrado como gasto (pendiente de corregir arriba).`} Los gastos de
            casa son los de la convention (gerant_config) o el reparto por m² de la pestaña Apartar. La herramienta «Impôt sur les Sociétés» de abajo usa la rémunération de la
            décision prorrateada.
          </p>
        </Tarjeta>
        <Tarjeta>
          <h2 className="text-[17px] sm:text-[22px] font-medium text-gray-900 mb-2">Prueba con {r.anio + 1}: ¿cuánto IS con este beneficio?</h2>
          <div className="max-w-[300px]">
            <CampoNumero etiqueta={`Beneficio ${r.anio + 1} antes de IS`} valor={estado.beneficio2027} onCambio={(n) => cambiar({ beneficio2027: n })} marca="ejemplo" sufijo="€" />
          </div>
          <div className="mt-4">
            <BarraH etiqueta="Al tipo reducido (15 %)" valor={is27.isReducido} max={Math.max(is27.total, 1)} color={COLOR.verde} />
            <BarraH etiqueta="Al tipo normal (25 %)" valor={is27.isNormal} max={Math.max(is27.total, 1)} color={COLOR.rojo} retraso={60} />
          </div>
          <QueHacer>
            IS {r.anio + 1}: <b>{formatearPrecioEntero(is27.total)}</b>
            {perdida > 0 && (
              <>
                , o <b>{formatearPrecioEntero(is27ConPerdida.total)}</b> si se resta la pérdida de {r.anio} ({formatearPrecioEntero(perdida)})
              </>
            )}
            . El tipo reducido exige ventas bajo 10 M€ y capital pagado por personas físicas.
          </QueHacer>
        </Tarjeta>
      </div>
      <SubPestanas titulo="Herramientas" opciones={[...HERRAMIENTAS]} actual={ver} onElegir={setVer} />
      <div key={ver} className="fisc-sube">
        {ver === 'is' && <TabIS anio={anio} onAnioChange={onAnio} />}
        {ver === 'inmovilizado' && <TabInmovilizado anio={anio} onAnioChange={onAnio} />}
        {ver === 'cierre' && <TabCierreEjercicio />}
        {ver === 'liasse' && <TabLiasseFiscale anio={anio} onAnioChange={onAnio} />}
      </div>
    </div>
  );
}
