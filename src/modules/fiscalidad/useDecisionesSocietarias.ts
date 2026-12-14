import { useQuery } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';

export type DecisionSocietaria = {
  id: string;
  numero: number;
  tipo: string;
  titulo: string;
  anio_ejercicio: number;
  fecha: string;
  documento_url: string | null;
  documento_nombre: string | null;
};

// Misma queryKey, select y orden que el registro de décisions de TabDocumentos.
export function useDecisionesSocietarias() {
  return useQuery({
    queryKey: ['decisiones_societarias'],
    queryFn: async () => {
      const { data, error } = await supabase.from('decisiones_societarias').select('*').order('numero');
      if (error) throw error;
      return data as DecisionSocietaria[];
    },
  });
}
