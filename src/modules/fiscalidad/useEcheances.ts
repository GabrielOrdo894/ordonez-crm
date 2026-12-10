import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../hooks/useToast';
import type { EcheanceFiscal, NuevaEcheance } from './types';

export function useEcheances() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data, isLoading } = useQuery({
    queryKey: ['echeances_fiscales'],
    queryFn: async () => {
      const { data, error } = await supabase.from('echeances_fiscales').select('*').order('fecha_limite');
      if (error) throw error;
      return data as EcheanceFiscal[];
    },
  });

  // Idempotente (2026-12-10): la restricción única (tipo, fecha_limite) hace que generar dos veces el
  // mismo año —a mano y a la vez la generación automática, o desde dos pestañas— no duplique nada.
  const generar = useMutation({
    mutationFn: async ({ nuevas }: { nuevas: NuevaEcheance[]; silencioso?: boolean }) => {
      const { error } = await supabase
        .from('echeances_fiscales')
        .upsert(nuevas, { onConflict: 'tipo,fecha_limite', ignoreDuplicates: true });
      if (error) throw error;
    },
    onSuccess: (_, { silencioso }) => {
      queryClient.invalidateQueries({ queryKey: ['echeances_fiscales'] });
      if (!silencioso) toast.success('Calendario fiscal generado');
    },
    onError: (error) => toast.error(`No se pudo generar el calendario fiscal: ${error.message}`),
  });

  // Refresca importe_estimado de las échéances pendientes (lo lee también el email de avisos-fiscales).
  const actualizarImportes = useMutation({
    mutationFn: async (cambios: { id: string; importe_estimado: number }[]) => {
      for (const c of cambios) {
        const { error } = await supabase.from('echeances_fiscales').update({ importe_estimado: c.importe_estimado }).eq('id', c.id);
        if (error) throw error;
      }
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['echeances_fiscales'] }),
    onError: (error) => toast.error(`No se pudieron actualizar los importes estimados: ${error.message}`),
  });

  const marcarCompletada = useMutation({
    mutationFn: async ({ id, completada }: { id: string; completada: boolean }) => {
      const { error } = await supabase
        .from('echeances_fiscales')
        .update({ completada, completada_at: completada ? new Date().toISOString() : null })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['echeances_fiscales'] }),
    onError: (error) => toast.error(error.message),
  });

  return {
    echeances: data ?? [],
    cargando: isLoading,
    generar: (nuevas: NuevaEcheance[], silencioso = false) => generar.mutate({ nuevas, silencioso }),
    generando: generar.isPending,
    actualizarImportes: actualizarImportes.mutate,
    actualizando: actualizarImportes.isPending,
    marcarCompletada: marcarCompletada.mutate,
  };
}
