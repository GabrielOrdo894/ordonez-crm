import { hoyLocalIso } from '../../../lib/fechas';
import { formatearPrecioEntero } from '../../finanzas/lineas';
import { TabCalendario } from '../TabCalendario';
import type { ResumenFiscal } from '../useResumenFiscal';
import { BarraH } from './BarraH';
import { COLOR } from './colores';
import { fechaNum } from './fechas';
import { Kpis } from './Kpis';
import { Pregunta } from './Pregunta';
import { QueHacer } from './QueHacer';
import { Tarjeta } from './Tarjeta';

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function PestanaCalendario({ r }: { r: ResumenFiscal }) {
  const limite = `${r.anio + 1}-01-31`;
  // Lo que hay que pagar hasta el 31 de enero: lo que tiene fecha hasta entonces y lo que se paga
  // cuando se decida (sueldo, kilometraje, casa). URSSAF e IS van por avis y en mayo.
  const items = r.apartar.filter((a) => (ISO.test(a.cuando) ? a.cuando <= limite : ['sueldo', 'km', 'casa'].includes(a.clave)));
  const hasta = items.reduce((s, a) => s + a.importe, 0);
  const max = Math.max(1, ...items.map((a) => a.importe));
  const proximo = r.echeances.filter((e) => !e.completada && e.fecha_limite >= hoyLocalIso()).sort((a, b) => a.fecha_limite.localeCompare(b.fecha_limite))[0];
  const llega = hasta <= r.banco;
  return (
    <div className="flex flex-col gap-4">
      <Kpis
        items={[
          { etiqueta: 'Próximo vencimiento', valor: proximo ? fechaNum(proximo.fecha_limite) : '—', nota: proximo?.titulo },
          { etiqueta: 'Importe', valor: proximo?.importe_estimado != null ? formatearPrecioEntero(proximo.importe_estimado) : '—' },
          { etiqueta: `Hasta el 31/01/${r.anio + 1}`, valor: formatearPrecioEntero(hasta) },
          { etiqueta: 'Banco (512)', valor: formatearPrecioEntero(r.banco) },
        ]}
      />
      <Tarjeta>
        <Pregunta pregunta="¿Cuánto hay que pagar hasta el 31 de enero?" cifra={formatearPrecioEntero(hasta)} tono={llega ? 'ok' : 'ko'} />
        <div className="mt-4">
          {items.map((a, i) => (
            <BarraH key={a.clave} etiqueta={`${fechaNum(a.cuando)} · ${a.concepto}`} valor={a.importe} max={max} color={COLOR.grisOscuro} retraso={i * 40} />
          ))}
        </div>
        <QueHacer mal={!llega}>
          <b>Qué hacer:</b> lo primero es la TVA antes del {fechaNum(r.ca3.fechaLimite)}; el sueldo y el kilometraje, cuando se decida el importe. {llega ? 'El banco llega.' : 'El banco no llega.'}
        </QueHacer>
      </Tarjeta>
      <p className="text-xs text-gray-600">Una sola fecha para la CA3: el día {Number(r.ca3.fechaLimite.slice(8, 10))} del mes siguiente, como en fiscal_config.</p>
      <TabCalendario />
    </div>
  );
}
