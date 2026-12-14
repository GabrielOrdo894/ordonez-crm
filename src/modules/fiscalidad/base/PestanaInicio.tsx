import { ChevronRight } from 'lucide-react';
import { formatearPrecioEntero } from '../../finanzas/lineas';
import { DashboardFiscal } from '../DashboardFiscal';
import { useAlertasFiscales } from '../useAlertasFiscales';
import type { ResumenFiscal } from '../useResumenFiscal';
import { AvisoPagoTvaComoGasto } from './AvisoPagoTvaComoGasto';
import { fechaNum } from './fechas';
import { GraficoCien } from './GraficoCien';
import { GraficoUrssaf } from './GraficoUrssaf';
import { Kpis } from './Kpis';
import { Sobres } from './Sobres';
import { Tarjeta } from './Tarjeta';
import { nombreMes } from '../resumenFiscal';

export function PestanaInicio({ r }: { r: ResumenFiscal }) {
  const { alertas } = useAlertasFiscales();
  const tramo = `${r.plan[0]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}–${r.plan[r.plan.length - 1]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}`;
  return (
    <div className="flex flex-col gap-4">
      <Kpis
        items={[
          { etiqueta: `URSSAF por cada ${formatearPrecioEntero(r.sueldoMes)}`, valor: `${formatearPrecioEntero(r.urssafMes.mensual)}/mes`, tono: 'ko' },
          { etiqueta: `Sueldo neto ${tramo}`, valor: formatearPrecioEntero(r.netoAnio) },
          { etiqueta: `URSSAF ${tramo}`, valor: formatearPrecioEntero(r.urssafAnio) },
          { etiqueta: `Resultado ${r.anio}`, valor: formatearPrecioEntero(r.resultado), tono: r.resultado < 0 ? 'ko' : 'ok' },
          { etiqueta: `CA3 de ${nombreMes(r.ca3.mesISO).toLowerCase()}`, valor: formatearPrecioEntero(r.ca3.aPagar), nota: r.ca3.estado === 'declarado' ? 'declarada' : `antes del ${fechaNum(r.ca3.fechaLimite)}` },
          { etiqueta: 'Banco (512)', valor: formatearPrecioEntero(r.banco) },
        ]}
      />
      <AvisoPagoTvaComoGasto />
      <Tarjeta>
        <GraficoUrssaf r={r} />
      </Tarjeta>
      <Tarjeta>
        <GraficoCien r={r} />
      </Tarjeta>
      <Tarjeta>
        <h2 className="text-[17px] sm:text-[22px] font-medium text-gray-900 mb-3">Lo que viene</h2>
        <Sobres r={r} />
      </Tarjeta>
      {alertas.length > 0 && (
        <Tarjeta>
          <h2 className="text-[17px] font-medium text-gray-900 mb-2">Avisos</h2>
          <ul className="flex flex-col gap-2">
            {alertas.map((a) => (
              <li key={a.id} className="text-sm border-l-2 border-amber-300 pl-3">
                <b className="text-gray-900">{a.titulo}</b>
                <p className="text-gray-700">{a.mensaje}</p>
              </li>
            ))}
          </ul>
        </Tarjeta>
      )}
      <details className="group">
        <summary className="cursor-pointer text-sm text-brand font-medium py-2 list-none flex items-center gap-1">
          <ChevronRight size={15} className="fisc-gira group-open:rotate-90" /> Más detalle: evolución del año, IS acumulado y preguntas frecuentes
        </summary>
        <div className="mt-3">
          <DashboardFiscal />
        </div>
      </details>
    </div>
  );
}
