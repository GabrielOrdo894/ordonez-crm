import { useEstadoFiscalidad } from '../estadoFiscalidad';
import { formatearPrecio } from '../../finanzas/lineas';
import { CampoNumero } from './CampoNumero';

// El sueldo neto mensual que se prueba: compartido por todas las pestañas de Fiscalidad. Por defecto el
// de gerant_config (remuneracion_anual / 12).
export function CampoSueldo({ configurado, etiqueta = 'Sueldo neto al mes' }: { configurado: number; etiqueta?: string }) {
  const { estado, cambiar } = useEstadoFiscalidad();
  const valor = estado.sueldoMes ?? configurado;
  return (
    <div className="max-w-[360px] my-3">
      <CampoNumero etiqueta={etiqueta} valor={valor} onCambio={(n) => cambiar({ sueldoMes: n })} marca={estado.sueldoMes == null ? 'CRM' : undefined} sufijo="€" />
      {estado.sueldoMes != null && Math.abs(estado.sueldoMes - configurado) > 0.005 && (
        <button type="button" onClick={() => cambiar({ sueldoMes: null })} className="text-xs text-brand hover:underline mt-1">
          Volver al de la décision ({formatearPrecio(configurado)} al mes)
        </button>
      )}
    </div>
  );
}
