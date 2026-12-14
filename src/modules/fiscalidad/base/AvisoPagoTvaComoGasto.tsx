import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useConfirmar } from '../../../hooks/useConfirm';
import { useToast } from '../../../hooks/useToast';
import { Button } from '../../../components/ui/Button';
import { hoyLocalIso, sumarDiasIso } from '../../../lib/fechas';
import { rectificarAsientos, registrarOperacionDiversa } from '../../../lib/asientosContables';
import {
  cargarMovimientosTvaMes,
  conceptoLiquidacionTva,
  conceptoPagoTva,
  construirLiquidacionTva,
  lineasPagoTva,
  liquidacionTvaRegistrada,
} from '../../../lib/liquidacionTva';
import { formatearPrecio } from '../../finanzas/lineas';
import { nombreMes } from '../resumenFiscal';
import { usePagosTvaComoGasto } from '../usePagosTvaComoGasto';

function finDeMes(mesISO: string) {
  const [a, m] = mesISO.split('-').map(Number);
  return sumarDiasIso(`${m === 12 ? a + 1 : a}-${String(m === 12 ? 1 : m + 1).padStart(2, '0')}-01`, -1);
}

// Detecta un pago de CA3 a la DGFiP registrado como gasto (caso real: «impot octobre», 380 €, cuenta
// 6351, 02/12/2026) y propone corregirlo: pagar la TVA no es un gasto, es saldar la 44551.
// Corrección (con confirmación): (1) si falta, el asiento de liquidación de ese mes con lo declarado;
// (2) rectificar los asientos del gasto, soltar el banco y quitar el gasto (el justificante se queda en
// Storage); (3) el pago como operación diversa 44551 → 512 con la fecha del gasto.
export function AvisoPagoTvaComoGasto() {
  const confirmar = useConfirmar();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [corrigiendo, setCorrigiendo] = useState<string | null>(null);
  const { casos, declaraciones } = usePagosTvaComoGasto();

  const corregir = useMutation({
    mutationFn: async (caso: (typeof casos)[number]) => {
      const { gasto, mesDeclarado, importe } = caso;
      if (!(await liquidacionTvaRegistrada(mesDeclarado))) {
        const datos = declaraciones?.find((d) => d.mes === mesDeclarado)?.datos ?? [];
        const linea = (l: string) => Number(datos.find((x) => x.linea === l)?.taxe ?? 0);
        const propuesta = construirLiquidacionTva(await cargarMovimientosTvaMes(`${mesDeclarado}-01`, finDeMes(mesDeclarado)), {
          linea22: linea('22'),
          linea27: linea('27'),
          linea28: linea('28'),
        });
        if (Math.abs(propuesta.redondeo) > 2) throw new Error(`El libro de ${nombreMes(mesDeclarado)} no cuadra con la CA3 declarada (${formatearPrecio(propuesta.redondeo)}). Revísalo antes.`);
        await registrarOperacionDiversa(propuesta.lineas, conceptoLiquidacionTva(mesDeclarado), hoyLocalIso());
      }
      await rectificarAsientos('gasto', gasto.id, 'creacion');
      const { error: errorBanco } = await supabase.from('movimientos_banco').update({ estado: 'Pendiente', gasto_id: null }).eq('gasto_id', gasto.id);
      if (errorBanco) throw errorBanco;
      const { error: errorEnlaces } = await supabase.from('movimientos_banco_enlaces').delete().eq('gasto_id', gasto.id);
      if (errorEnlaces) throw errorEnlaces;
      const { error } = await supabase.from('gastos').delete().eq('id', gasto.id);
      if (error) throw error;
      await registrarOperacionDiversa(lineasPagoTva(importe), conceptoPagoTva(mesDeclarado), gasto.fecha ?? hoyLocalIso());
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gastos'] });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      queryClient.invalidateQueries({ queryKey: ['movimientos_banco'] });
      toast.success('Pago de la TVA corregido: ya no cuenta como gasto');
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => setCorrigiendo(null),
  });

  if (casos.length === 0) return null;

  const pulsar = async (caso: (typeof casos)[number]) => {
    const ok = await confirmar({
      titulo: `Corregir el pago de la TVA de ${nombreMes(caso.mesDeclarado).toLowerCase()}`,
      mensaje:
        `El gasto «${caso.gasto.descripcion ?? caso.gasto.proveedor ?? 'sin descripción'}» (${formatearPrecio(caso.importe)}) es el pago de la CA3 de ${nombreMes(caso.mesDeclarado).toLowerCase()}, no un gasto. ` +
        'Se hará lo siguiente: (1) si falta, el asiento de liquidación de ese mes con lo declarado; (2) contraasientos del gasto (el libro no se borra), se suelta del banco y se quita de Gastos; el PDF del justificante se queda guardado; ' +
        `(3) el pago como operación diversa 44551 → 512 con fecha ${caso.gasto.fecha ?? 'de hoy'}. El resultado sube en ${formatearPrecio(caso.gasto.importe_base ?? 0)}.`,
      textoConfirmar: 'Corregir',
    });
    if (!ok) return;
    setCorrigiendo(caso.gasto.id);
    corregir.mutate(caso);
  };

  return (
    <div className="flex flex-col gap-2 mb-4">
      {casos.map((c) => (
        <div key={c.gasto.id} className="flex flex-wrap items-center gap-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-sm px-3.5 py-3 text-sm">
          <AlertTriangle size={16} className="shrink-0" />
          <span className="flex-1 min-w-[240px]">
            El pago de la TVA de {nombreMes(c.mesDeclarado).toLowerCase()} ({formatearPrecio(c.importe)}) está registrado como <b>gasto</b> (
            {c.gasto.cuenta_contable}, {c.gasto.fecha}). Pagar la TVA no es un gasto: resta {formatearPrecio(c.gasto.importe_base ?? 0)} del resultado y deduce TVA que no
            existe.
          </span>
          <Button size="sm" onClick={() => pulsar(c)} disabled={corrigiendo !== null}>
            {corrigiendo === c.gasto.id ? 'Corrigiendo…' : 'Corregir'}
          </Button>
        </div>
      ))}
    </div>
  );
}
