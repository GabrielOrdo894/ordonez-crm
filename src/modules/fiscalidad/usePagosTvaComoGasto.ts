import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useDeclaracionesIva } from '../contabilidad/useCa3Mes';
import { pagosTvaRegistradosComoGasto, type GastoPosiblePagoTva } from './resumenFiscal';

// Pagos de CA3 a la DGFiP registrados por error como gasto (ver AvisoPagoTvaComoGasto).
export function usePagosTvaComoGasto() {
  const { data: declaraciones } = useDeclaracionesIva();
  const { data: gastos } = useQuery({
    queryKey: ['gastos', 'posible-pago-tva'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos')
        .select('id, fecha, descripcion, proveedor, cuenta_contable, importe_base, importe_iva, adjunto_url')
        .eq('pais', 'Francia')
        .eq('estado_gasto', 'pagado')
        .or('cuenta_contable.like.63%,cuenta_contable.like.44%');
      if (error) throw error;
      return data as GastoPosiblePagoTva[];
    },
  });
  return { casos: pagosTvaRegistradosComoGasto(gastos ?? [], declaraciones ?? []), declaraciones };
}
