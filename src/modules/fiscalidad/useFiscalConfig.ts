import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../hooks/useToast';
import { resolverConfigFiscal } from './calculos';
import type { FiscalConfig } from './types';

export function useFiscalConfig(anio: number = new Date().getFullYear()) {
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data, isLoading, error } = useQuery({
    queryKey: ['fiscal_config'],
    queryFn: async () => {
      const { data, error } = await supabase.from('fiscal_config').select('*');
      if (error) throw error;
      return data as FiscalConfig[];
    },
  });
  // Si falla, `config(clave, porDefecto)` cae siempre al valor por defecto hardcodeado, sin avisar
  // de que los tipos/umbrales reales de fiscal_config no cargaron (CLAUDE.md: nunca silenciar
  // errores). Tanstack Query v5 quitó `onError` de useQuery, así que se dispara vía efecto.
  useEffect(() => {
    if (error) toast.error(`No se pudo cargar la configuración fiscal: ${error.message}`);
    // toast no es estable entre renders (ver GastoResumen.tsx) — incluirlo repetiría el aviso
    // cada vez que se dispare CUALQUIER toast en la app mientras este error siga activo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [error]);

  // Baremos por año (2026-12-10): `config` resuelve con los del año pedido (por defecto el año en curso)
  // y `anioSinBaremos` avisa si ese año todavía no tiene los suyos cargados — ver resolverConfigFiscal.
  const filas = data ?? [];
  const { config, fuente, anioBaremos, anioSinBaremos } = resolverConfigFiscal(filas, anio);
  const configDe = (otroAnio: number) => resolverConfigFiscal(filas, otroAnio).config;

  const guardarMutation = useMutation({
    // Solo claves de calendario (sin año): ConfiguracionPage. La restricción única es (clave, anio).
    mutationFn: async (valores: { clave: string; valor: number; descripcion?: string }[]) => {
      const { error } = await supabase.from('fiscal_config').upsert(valores, { onConflict: 'clave,anio' });
      if (error) throw error;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['fiscal_config'] }),
    // Garantizado a nivel de hook (no solo confiando en que cada call site pase su propio
    // onError, como pasaba hasta ahora — mismo patrón que useGerantConfig.ts) para que un futuro
    // botón que use `guardar(...)` no pueda fallar en silencio.
    onError: (error) => toast.error(error.message),
  });

  return {
    config,
    configDe,
    fuente,
    anioBaremos,
    anioSinBaremos: isLoading ? null : anioSinBaremos,
    cargando: isLoading,
    filas,
    guardar: guardarMutation.mutate,
    guardando: guardarMutation.isPending,
  };
}
