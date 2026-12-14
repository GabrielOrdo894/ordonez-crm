import { formatearPrecio, formatearPrecioEntero } from '../../finanzas/lineas';
import type { ResumenFiscal } from '../useResumenFiscal';
import { repartoCienEuros } from '../resumenFiscal';
import { COLOR } from './colores';
import { Pregunta } from './Pregunta';
import { FraseResultado } from './FraseResultado';

const euros = (n: number) => formatearPrecio(n);

// «¿En qué se va cada 100 € vendidos?» — barra de 100 € (gráfico secundario de Inicio y de Resultado e IS).
export function GraficoCien({ r }: { r: ResumenFiscal }) {
  const reparto = repartoCienEuros(r.ventas, [
    { clave: 'gastos', etiqueta: 'Obras y gastos de la empresa', importe: r.gastos + r.casa.total },
    { clave: 'sueldo', etiqueta: 'Tu sueldo neto', importe: r.netoAnio },
    { clave: 'urssaf', etiqueta: 'URSSAF de tu sueldo', importe: r.urssafAnio },
  ]);
  const estilo: Record<string, { background: string; color: string }> = {
    gastos: { background: COLOR.gris, color: 'rgb(var(--color-gray-900))' },
    sueldo: { background: COLOR.verde, color: 'rgb(var(--fisc-sobre-verde))' },
    urssaf: { background: COLOR.verdeSuave, color: 'rgb(var(--color-gray-900))' },
  };
  const escala = Math.max(100, reparto.total);
  let acumulado = 0;
  return (
    <div>
      <Pregunta
        pregunta={`¿En qué se va cada 100 € vendidos en ${r.anio}?`}
        cifra={reparto.falta > 0 ? `Faltan ${euros(reparto.falta)}` : `Sobran ${euros(reparto.sobra)}`}
        tono={reparto.falta > 0 ? 'ko' : 'ok'}
        subtitulo={
          <span className={`text-base sm:text-[22px] font-medium ${reparto.falta > 0 ? 'text-[rgb(var(--fisc-rojo))]' : 'text-brand'}`}>
            de cada 100 € vendidos → {formatearPrecioEntero(r.resultado)} {reparto.falta > 0 ? `en ${r.anio}` : 'de beneficio'}
          </span>
        }
      />
      <div className="relative flex h-[58px] mt-6 mb-2" role="img" aria-label={`Reparto de cada 100 € vendidos: ${reparto.partes.map((p) => `${p.etiqueta} ${euros(p.porCien)}`).join(', ')}`}>
        {reparto.partes.map((p, i) => {
          const visible = Math.max(0, Math.min(p.porCien, 100 - acumulado));
          acumulado += p.porCien;
          return (
            <div
              key={p.clave}
              className={`h-full flex items-center justify-center text-sm font-semibold whitespace-nowrap overflow-hidden fisc-crece ${i === 0 ? 'rounded-l-sm' : ''}`}
              style={{ width: `${(visible / escala) * 100}%`, ...estilo[p.clave], animationDelay: `${i * 90}ms` }}
            >
              {p.porCien > 8 ? euros(p.porCien) : ''}
            </div>
          );
        })}
        {reparto.falta > 0 && (
          <div className="h-full rounded-r-sm flex items-center justify-center text-sm font-semibold fisc-crece" style={{ width: `${(reparto.falta / escala) * 100}%`, background: COLOR.rojo, color: 'rgb(var(--fisc-sobre-verde))', animationDelay: '300ms' }}>
            {reparto.falta > 6 ? euros(reparto.falta) : ''}
          </div>
        )}
        <div className="absolute -top-2 -bottom-2 border-l-2 border-dashed border-gray-900" style={{ left: `${(100 / escala) * 100}%` }}>
          <span className="absolute -top-5 right-1 text-[11px] whitespace-nowrap text-gray-600">100 € vendidos</span>
        </div>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 mt-3.5">
        {reparto.partes.map((p) => (
          <div key={p.clave} className="flex flex-col">
            <span className="text-sm text-gray-700">
              <i className="inline-block w-2.5 h-2.5 rounded-[3px] mr-1.5 align-middle" style={{ background: estilo[p.clave].background }} />
              {p.etiqueta}
            </span>
            <b className="text-[15px] font-semibold text-gray-900">{euros(p.porCien)}</b>
            <small className="text-xs text-gray-600">{formatearPrecioEntero(p.importe)} en el año</small>
          </div>
        ))}
        {reparto.falta > 0 && (
          <div className="flex flex-col">
            <span className="text-sm text-gray-700">
              <i className="inline-block w-2.5 h-2.5 rounded-[3px] mr-1.5 align-middle" style={{ background: COLOR.rojo }} />
              Lo que falta
            </span>
            <b className="text-[15px] font-semibold text-[rgb(var(--fisc-rojo))]">{euros(reparto.falta)}</b>
            <small className="text-xs text-gray-600">se pierde</small>
          </div>
        )}
      </div>
      <FraseResultado r={r} />
    </div>
  );
}
