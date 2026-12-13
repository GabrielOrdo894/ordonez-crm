import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { guardarConfigDatos } from '../../lib/empresaConfig';
import { useToast } from '../../hooks/useToast';

// La assurance décennale es una póliza (fecha mutable, no una fórmula calendario como el resto de
// échéances) — no hay forma de calcular su vencimiento, así que se guarda a mano en
// empresa_config.datos en vez de generarse como échéance (auditoría 2026-08-12: no estaba
// trackeada en ningún sitio del CRM, pese a ser obligatoria para operar como constructora en FR).
// En su propio fichero desde 2026-12-10: lo usan la tarjeta del Calendario y la campana (useAlertasFiscales).
export function useAssuranceDecennale() {
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data, isLoading, error } = useQuery({
    queryKey: ['empresa_config', 'assurance_decennale'],
    queryFn: async () => {
      const { data, error } = await supabase.from('empresa_config').select('datos').eq('id', 1).single();
      if (error) throw error;
      return ((data?.datos as { assurance_decennale_vencimiento?: string })?.assurance_decennale_vencimiento) ?? null;
    },
  });
  useEffect(() => {
    if (error) toast.error(`No se pudo cargar la assurance décennale: ${error.message}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  const guardar = useMutation({
    mutationFn: async (vencimiento: string) => guardarConfigDatos({ assurance_decennale_vencimiento: vencimiento || null }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['empresa_config', 'assurance_decennale'] });
      toast.success('Vencimiento guardado');
    },
    onError: (error) => toast.error(error.message),
  });

  return { vencimiento: data ?? null, cargando: isLoading, guardar: guardar.mutate, guardando: guardar.isPending };
}
