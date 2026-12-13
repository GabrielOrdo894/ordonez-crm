import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { ClienteDetalleContenido } from './ClienteDetalleContenido';
import { agruparClientes } from './types';
import type { Visita } from '../visitas/types';

// Ficha de cliente a página completa (desde la tabla de Clientes). El diseño por obra (cliente,
// contacto, obras y secciones a la izquierda) vive entero en ClienteDetalleContenido.tsx; las
// etiquetas y los datos rápidos que antes iban en la columna de esta página están ahora en
// «Datos y etiquetas».
export default function ClienteDetallePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const { data: visitas, isLoading } = useQuery({
    queryKey: ['visitas'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('visitas')
        .select('*')
        .is('eliminado_en', null)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as Visita[];
    },
  });

  const clientes = useMemo(() => agruparClientes(visitas ?? []), [visitas]);
  const cliente = useMemo(
    () => clientes.find((c) => c.id === decodeURIComponent(id ?? '')) ?? null,
    [clientes, id],
  );

  if (isLoading) {
    return <div className="h-96 bg-surface border border-gray-200 rounded-sm animate-pulse" />;
  }

  if (!cliente) {
    return <p className="text-sm text-gray-400">Cliente no encontrado.</p>;
  }

  return (
    <div>
      <button
        onClick={() => navigate('/clientes')}
        className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 mb-4"
      >
        <ArrowLeft size={15} />
        Volver a clientes
      </button>

      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <ClienteDetalleContenido cliente={cliente} onPurgado={() => navigate('/clientes')} />
      </div>
    </div>
  );
}
