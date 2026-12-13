import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bookmark, ChevronDown, Trash2 } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useToast } from '../../../hooks/useToast';
import { useConfirmar } from '../../../hooks/useConfirm';
import type { PaisCodigo, Subfiltro } from './listaKpis';

// Vistas guardadas de la lista de Presupuestos, compartidas con todo el equipo (tabla presupuestos_vistas). Si la
// tabla aún no existe en la base de datos, el botón sale desactivado y la lista sigue funcionando.

export type FiltrosLista = {
  modo: 'pais' | 'juntos';
  solo: PaisCodigo | null;
  estado: string;
  tipo: string;
  subfiltro: Subfiltro | null;
  busqueda: string;
  desde: string;
  hasta: string;
};

type Vista = {
  id: string;
  nombre: string;
  filtros: Partial<FiltrosLista>;
  creado_por: string | null;
};

type Props = {
  actuales: FiltrosLista;
  autor: string;
  onAplicar: (f: Partial<FiltrosLista>) => void;
};

export function VistasGuardadas({ actuales, autor, onAplicar }: Props) {
  const toast = useToast();
  const confirmar = useConfirmar();
  const queryClient = useQueryClient();
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  const { data: vistas, error } = useQuery({
    queryKey: ['presupuestos_vistas'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos_vistas')
        .select('id, nombre, filtros, creado_por')
        .order('nombre');
      if (error) throw error;
      return data as Vista[];
    },
    // Sin la migración aplicada la tabla no existe: no avisar con un toast en cada visita.
    meta: { silenciosa: true },
    retry: false,
  });

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setAbierto(false);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setAbierto(false);
    document.addEventListener('mousedown', fuera);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fuera);
      document.removeEventListener('keydown', esc);
    };
  }, [abierto]);

  const guardar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('presupuestos_vistas')
        .insert({ nombre: nombre.trim(), filtros: actuales, creado_por: autor });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['presupuestos_vistas'] });
      toast.success('Vista guardada para todo el equipo');
      setNombre('');
    },
    onError: (e) => toast.error(e.message),
  });

  const borrar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('presupuestos_vistas').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['presupuestos_vistas'] });
      toast.success('Vista borrada');
    },
    onError: (e) => toast.error(e.message),
  });

  const noDisponible = !!error;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        disabled={noDisponible}
        title={
          noDisponible
            ? 'Las vistas guardadas estarán disponibles cuando se aplique la migración presupuestos_vistas'
            : 'Vistas guardadas del equipo'
        }
        onClick={() => setAbierto((a) => !a)}
        className="flex items-center gap-1.5 bg-surface border border-gray-200 text-gray-700 px-3 py-1.5 rounded-sm text-sm hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        <Bookmark size={14} /> Vistas <ChevronDown size={13} />
      </button>
      {abierto && (
        <div className="absolute right-0 z-30 mt-1 w-72 bg-surface border border-gray-200 rounded-sm shadow-sm p-1.5">
          <p className="text-xs uppercase tracking-wide text-gray-400 px-2 pt-1 pb-1.5">
            Vistas del equipo
          </p>
          {(vistas ?? []).length === 0 && (
            <p className="text-sm text-gray-400 px-2 py-1.5">Todavía no hay vistas</p>
          )}
          {(vistas ?? []).map((v) => (
            <div key={v.id} className="group flex items-center rounded-sm hover:bg-brand-light">
              <button
                type="button"
                className="flex-1 text-left px-2 py-1.5 text-sm text-gray-700 truncate"
                title={v.creado_por ? `Guardada por ${v.creado_por}` : undefined}
                onClick={() => {
                  onAplicar(v.filtros);
                  setAbierto(false);
                }}
              >
                {v.nombre}
              </button>
              <button
                type="button"
                aria-label={`Borrar la vista ${v.nombre}`}
                className="p-1.5 text-gray-400 hover:text-red-600 opacity-0 group-hover:opacity-100 focus:opacity-100"
                onClick={async () => {
                  if (
                    await confirmar(
                      `¿Borrar la vista «${v.nombre}»? Desaparece para todo el equipo.`,
                    )
                  )
                    borrar.mutate(v.id);
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))}
          <form
            className="flex gap-1.5 border-t border-gray-100 mt-1.5 pt-2 px-1"
            onSubmit={(e) => {
              e.preventDefault();
              if (nombre.trim()) guardar.mutate();
            }}
          >
            <input
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              placeholder="Nombre de la vista actual"
              className="flex-1 min-w-0 border border-gray-200 rounded-sm px-2 py-1 text-sm focus:border-brand focus:outline-none"
            />
            <button
              type="submit"
              disabled={!nombre.trim() || guardar.isPending}
              className="bg-brand text-white px-2.5 py-1 rounded-sm text-sm disabled:opacity-60"
            >
              Guardar
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
