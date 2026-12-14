import { formatearPrecioEntero } from '../../finanzas/lineas';
import type { ResumenFiscal } from '../useResumenFiscal';
import { fmtPct } from '../format';
import { BarraH } from './BarraH';
import { CampoSueldo } from './CampoSueldo';
import { COLOR } from './colores';
import { Pregunta } from './Pregunta';
import { QueHacer } from './QueHacer';
import { TablaBase } from './TablaBase';

// «¿Cuánto se lleva la URSSAF de tu sueldo?» — gráfico principal de Inicio (elegido por Gabriel).
export function GraficoUrssaf({ r }: { r: ResumenFiscal }) {
  const m = r.sueldoMes;
  const u = r.urssafMes.mensual;
  const total = m + u;
  const pct = (x: number) => (total > 0 ? (x / total) * 100 : 0);
  const max = r.urssafMes.conceptos[0]?.mensual ?? 1;
  const primero = r.plan[0]?.etiqueta.toLowerCase() ?? '';
  return (
    <div>
      <Pregunta
        pregunta="¿Cuánto se lleva la URSSAF de tu sueldo?"
        cifra={`${formatearPrecioEntero(u)} al mes`}
        tono="ko"
        subtitulo={<span className="text-base sm:text-[22px] font-medium text-gray-900">por cada {formatearPrecioEntero(m)} netos que cobras</span>}
      />
      <CampoSueldo configurado={r.mensualConfigurado} />
      <div className="mt-3 flex h-[58px] rounded-sm overflow-hidden" role="img" aria-label={`Tu sueldo ${formatearPrecioEntero(m)}, URSSAF ${formatearPrecioEntero(u)}`}>
        <div className="h-full flex items-center justify-center text-sm font-semibold whitespace-nowrap overflow-hidden fisc-crece bg-brand" style={{ width: `${pct(m)}%`, color: 'rgb(var(--fisc-sobre-verde))' }}>
          {pct(m) > 18 && `Tu sueldo · ${formatearPrecioEntero(m)}`}
        </div>
        <div
          className="h-full flex items-center justify-center text-sm font-semibold whitespace-nowrap overflow-hidden fisc-crece"
          style={{ width: `${pct(u)}%`, background: COLOR.grisOscuro, color: 'rgb(var(--fisc-sobre-verde))', animationDelay: '120ms' }}
        >
          {pct(u) > 18 && `URSSAF · ${formatearPrecioEntero(u)}`}
        </div>
      </div>
      <div className="mt-4">
        <p className="text-xs text-gray-600 mb-1">En qué se va la URSSAF cada mes</p>
        {r.urssafMes.conceptos.map((c, i) => (
          <BarraH key={c.clave} etiqueta={c.etiqueta} valor={c.mensual} max={max} color={COLOR.grisOscuro} extra={m > 0 ? fmtPct(c.mensual / m) : undefined} retraso={i * 40} />
        ))}
      </div>
      <QueHacer>
        A la empresa cada mes de sueldo le cuesta <b>{formatearPrecioEntero(total)}</b>: {formatearPrecioEntero(m)} para ti y {formatearPrecioEntero(u)} para la
        URSSAF. <b>Qué hacer:</b> cuenta siempre con ese extra al decidir cuánto te pagas.
      </QueHacer>
      <div className="mt-4">
        <p className="text-xs text-gray-600 mb-1">
          Acumulado de {r.anio} (el sueldo empezó en {primero})
        </p>
        <TablaBase
          cabecera={['Mes', 'Sueldo neto', 'URSSAF', 'Estado']}
          filas={[
            ...r.plan.map((mes) => ({
              clave: mes.mesISO,
              celdas: [mes.etiqueta, formatearPrecioEntero(mes.neto), formatearPrecioEntero(r.netoAnio > 0 ? (r.urssafAnio * mes.neto) / r.netoAnio : 0), mes.pagado ? 'Pagado (641)' : 'Pendiente'],
            })),
            { total: true, celdas: [`${r.plan[0]?.etiqueta.slice(0, 3) ?? ''}–${r.plan[r.plan.length - 1]?.etiqueta.slice(0, 3).toLowerCase() ?? ''}`, formatearPrecioEntero(r.netoAnio), formatearPrecioEntero(r.urssafAnio), ''] },
          ]}
        />
        <p className="text-xs text-gray-600 mt-2">
          La URSSAF del año sale de {formatearPrecioEntero(r.netoAnio)} netos en {r.plan.length} meses ({fmtPct(r.netoAnio > 0 ? r.urssafAnio / r.netoAnio : 0)}), frente al {fmtPct(m > 0 ? u / m : 0)} de un año entero a ese
          sueldo: los mínimos y los tramos se aplican sobre lo cobrado de verdad en el año. Baremo URSSAF de fiscal_config (cotisacionesSobreAssiette).
        </p>
      </div>
    </div>
  );
}
