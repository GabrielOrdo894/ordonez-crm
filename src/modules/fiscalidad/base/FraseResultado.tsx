import { formatearPrecioEntero } from '../../finanzas/lineas';
import type { ResumenFiscal } from '../useResumenFiscal';
import { QueHacer } from './QueHacer';

// «Qué hacer» según el resultado del año con el sueldo elegido.
export function FraseResultado({ r }: { r: ResumenFiscal }) {
  const pendientes = r.plan.filter((m) => !m.pagado).map((m) => m.etiqueta.toLowerCase());
  const meses = pendientes.length === 0 ? '' : pendientes.length === 1 ? pendientes[0] : `${pendientes.slice(0, -1).join(', ')} y ${pendientes[pendientes.length - 1]}`;
  if (r.resultado < 0) {
    return (
      <QueHacer mal>
        <b>Qué hacer:</b>{' '}
        {r.maximo.extra > 0 && r.mesesPendientes > 0 ? (
          <>
            para no perder dinero en {r.anio}, el sueldo de {meses} no debería pasar de <b>{formatearPrecioEntero(r.maximo.porMes)}</b> al mes (ahora{' '}
            {formatearPrecioEntero(r.sueldoMes)}).
          </>
        ) : (
          <>el sueldo ya pagado cubre todo el margen del año.</>
        )}{' '}
        Otra opción: pagarlo igual y asumir la pérdida, que se descuenta del beneficio de los años siguientes (sin IS hasta absorberla).
      </QueHacer>
    );
  }
  return (
    <QueHacer>
      <b>Qué hacer:</b> sobran <b>{formatearPrecioEntero(r.resultado)}</b>. IS estimado: <b>{formatearPrecioEntero(r.is.total)}</b>
      {r.soldeIs ? ` (solde el ${new Date(`${r.soldeIs.fecha_limite}T00:00:00`).toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' })})` : ''}.
      {r.mesesPendientes > 0 && (
        <>
          {' '}
          Aún cabe más sueldo: hasta <b>{formatearPrecioEntero(r.maximo.porMes)}</b> al mes en {meses}.
        </>
      )}
    </QueHacer>
  );
}
