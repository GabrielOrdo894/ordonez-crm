import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, ExternalLink, Lock } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { useConfirmar } from '../../hooks/useConfirm';
import { useToast } from '../../hooks/useToast';
import { hoyLocalIso } from '../../lib/fechas';
import { registrarOperacionDiversa } from '../../lib/asientosContables';
import { conceptoPagoTva, lineasPagoTva, pagoTvaRegistrado } from '../../lib/liquidacionTva';
import { formatearPrecio, formatearPrecioEntero } from '../finanzas/lineas';
import type { useCa3Mes } from './useCa3Mes';

type Ca3 = ReturnType<typeof useCa3Mes>;

const fechaLarga = (f: string) => new Date(`${f}T00:00:00`).toLocaleDateString('es', { day: '2-digit', month: '2-digit', year: 'numeric' });

// Paso 3 del asistente: cuánto se paga y hasta cuándo, registrar el pago (44551 → 512, nunca un gasto)
// y marcar la CA3 como declarada, que cierra el periodo contable hasta el fin de ese mes.
export function Ca3PasoPagar({ ca3, onDeclarar, ocupado }: { ca3: Ca3; onDeclarar: () => void; ocupado: boolean }) {
  const confirmar = useConfirmar();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [registrando, setRegistrando] = useState(false);
  const { data: pagado } = useQuery({
    queryKey: ['asientos_contables', 'pago-tva', ca3.mesISO],
    queryFn: () => pagoTvaRegistrado(ca3.mesISO),
    enabled: ca3.estado === 'declarado' && ca3.aPagar > 0,
  });

  const registrarPago = async () => {
    const ok = await confirmar({
      titulo: 'Registrar el pago de la TVA',
      mensaje: `Se registra hoy una operación diversa «${conceptoPagoTva(ca3.mesISO)}»: ${formatearPrecio(ca3.aPagar)} en el debe de 44551 (TVA à décaisser) y en el haber de 512 (banco). No es un gasto: no toca el resultado. Hazlo cuando el pago haya salido del banco.`,
      textoConfirmar: 'Registrar el pago',
    });
    if (!ok) return;
    setRegistrando(true);
    try {
      await registrarOperacionDiversa(lineasPagoTva(ca3.aPagar), conceptoPagoTva(ca3.mesISO), hoyLocalIso());
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      toast.success('Pago de la TVA registrado en el libro');
    } catch (error) {
      toast.error(`No se ha registrado el pago: ${(error as Error).message}`);
    } finally {
      setRegistrando(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-gray-600">{ca3.creditoAReportar > 0 ? 'Crédito a reportar' : 'A pagar'}</span>
          <b className="text-[30px] sm:text-[40px] font-bold leading-none text-brand whitespace-nowrap">
            {formatearPrecioEntero(ca3.creditoAReportar > 0 ? ca3.creditoAReportar : ca3.aPagar)}
          </b>
          <small className="text-xs text-gray-600">{ca3.creditoAReportar > 0 ? 'se arrastra a la línea 22 del mes siguiente' : 'línea 28, en euros enteros'}</small>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-gray-600">Fecha límite</span>
          <b className="text-xl font-semibold text-gray-900">{fechaLarga(ca3.fechaLimite)}</b>
          <small className="text-xs text-gray-600">la del calendario fiscal (fiscal_config, día {Number(ca3.fechaLimite.slice(8, 10))} del mes siguiente)</small>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-xs text-gray-600">Cómo</span>
          <a href="https://www.impots.gouv.fr" target="_blank" rel="noreferrer" className="text-xl font-semibold text-brand hover:underline inline-flex items-center gap-1">
            impots.gouv.fr <ExternalLink size={15} />
          </a>
          <small className="text-xs text-gray-600">espace professionnel → CA3 → télérèglement</small>
        </div>
      </div>

      <p className="text-xs text-gray-600">
        Al pagar, el libro hace <b>44551 contra 512</b>: es dinero que la empresa guardaba para Hacienda, <b>no es un gasto</b> y no toca el resultado. No lo
        registres en Gastos.
      </p>

      {ca3.estado === 'declarado' && ca3.aPagar > 0 && (
        <div className="flex flex-wrap items-center gap-3 border border-gray-200 rounded-sm px-3.5 py-3">
          {pagado ? (
            <span className="flex items-center gap-2 text-sm text-brand">
              <CheckCircle2 size={16} /> Pago registrado en el libro (44551 → 512).
            </span>
          ) : (
            <>
              <span className="text-sm text-gray-700 flex-1 min-w-[220px]">¿Ya ha salido el pago del banco? Regístralo aquí, como operación diversa.</span>
              <Button variant="secondary" onClick={registrarPago} disabled={registrando}>
                {registrando ? 'Registrando…' : 'Registrar el pago en el libro'}
              </Button>
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 bg-brand-light rounded-sm px-3.5 py-3">
        <Lock size={16} className="text-brand shrink-0" />
        {ca3.estado === 'en_curso' ? (
          <span className="text-sm text-gray-800">El mes todavía no ha terminado: se podrá declarar a partir del día 1.</span>
        ) : ca3.estado === 'declarado' ? (
          <>
            <span className="text-sm text-gray-800 flex-1 min-w-[220px]">
              <b>Declarada{ca3.declaracionMes?.fecha_declaracion ? ` el ${fechaLarga(ca3.declaracionMes.fecha_declaracion)}` : ''} y bloqueada.</b> Nadie puede crear, cambiar ni
              anular nada con fecha hasta el {fechaLarga(ca3.finMes)}. Para corregir algo, factura rectificativa u operación diversa en un mes abierto.
            </span>
            <Button variant="secondary" onClick={onDeclarar} disabled={ocupado}>
              Desmarcar como declarada
            </Button>
          </>
        ) : (
          <>
            <span className="text-sm text-gray-800 flex-1 min-w-[220px]">Al marcarla declarada, el CRM cierra el periodo contable hasta el {fechaLarga(ca3.finMes)}.</span>
            <Button onClick={onDeclarar} disabled={ocupado || ca3.cargando || ca3.errorCarga}>
              Marcar como declarada y bloquear
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
