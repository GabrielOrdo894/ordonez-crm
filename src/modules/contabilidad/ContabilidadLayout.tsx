import { Suspense } from 'react';
import { NavLink, Outlet, useLocation, useOutletContext } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  BookOpen,
  CalendarClock,
  Lock,
  LockOpen,
  NotebookPen,
  Percent,
  Rows3,
  Scale,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { hoyLocalIso, sumarDiasIso } from '../../lib/fechas';
import '../../styles/animaciones-contabilidad-ajustes-clientes.css';

type Pestana = {
  to: string;
  label: string;
  icon: LucideIcon;
  francia?: boolean;
  contador?: 'gastos' | 'banco';
};

const PESTANAS: Pestana[] = [
  { to: '/contabilidad/ingresos', label: 'Ingresos', icon: BookOpen },
  { to: '/contabilidad/comisiones', label: 'Comisiones', icon: Percent },
  { to: '/contabilidad/gastos', label: 'Gastos', icon: Wallet, contador: 'gastos' },
  { to: '/contabilidad/resultado', label: 'Resultado', icon: TrendingUp },
  { to: '/contabilidad/banco', label: 'Banco', icon: ArrowLeftRight, contador: 'banco' },
  { to: '/contabilidad/diario', label: 'Diario', icon: NotebookPen, francia: true },
  { to: '/contabilidad/mayor', label: 'Mayor', icon: Rows3, francia: true },
  { to: '/contabilidad/operaciones', label: 'Op. diversas', icon: Scale, francia: true },
  { to: '/contabilidad/cierre-mensual', label: 'Cierre', icon: CalendarClock, francia: true },
];

function fechaCabecera(iso: string) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('es', {
    day: '2-digit',
    month: 'short',
    year: '2-digit',
  });
}

// Contabilidad como archivador: pestañas de ficha encima de una hoja blanca (diseño elegido por Gabriel
// el 12/12, propuesta 9 = pestañas de la 1 + documento de la 5 + banco de la 3). Solo presentación:
// cada pestaña sigue siendo su ruta y su página de siempre.
export default function ContabilidadLayout() {
  const { pathname } = useLocation();
  // El contexto de AppLayout (abrir visita/cliente) tiene que seguir llegando a las páginas hijas.
  const contextoApp = useOutletContext();

  // Mismas queryKey y select que CierreMensualPage (bloqueo y movimientos pendientes) y que el badge
  // del Sidebar (gastos pendientes): comparten caché sin pedir nada nuevo.
  const { data: bloqueo } = useQuery({
    queryKey: ['empresa_config', 'fecha_bloqueo_contable'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('empresa_config')
        .select('fecha_bloqueo_contable')
        .eq('id', 1)
        .single();
      if (error) throw error;
      return (data.fecha_bloqueo_contable as string | null) ?? null;
    },
  });
  const { data: movimientosPendientes } = useQuery({
    queryKey: ['movimientos_banco', 'cierre-mensual'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('movimientos_banco')
        .select('fecha')
        .eq('estado', 'Pendiente');
      if (error) throw error;
      return (data ?? []) as { fecha: string }[];
    },
  });
  const { data: gastosPendientes } = useQuery({
    queryKey: ['gastos', 'kilometrico-pendiente'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos')
        .select('id, descripcion')
        .eq('estado_gasto', 'pendiente');
      if (error) throw error;
      return data as { id: string; descripcion: string | null }[];
    },
  });

  const contadores = {
    gastos: gastosPendientes?.length ?? 0,
    banco: movimientosPendientes?.length ?? 0,
  };

  return (
    <div>
      <div className="flex justify-between items-center gap-3 flex-wrap">
        <p className="text-xs text-gray-500">
          Contabilidad /{' '}
          <span className="text-gray-900 font-medium">Ejercicio {hoyLocalIso().slice(0, 4)}</span>
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          {bloqueo ? (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-light text-brand px-2 py-px text-[11px] font-medium">
                <LockOpen size={12} /> Abierto desde {fechaCabecera(sumarDiasIso(bloqueo, 1))}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 text-gray-600 px-2 py-px text-[11px] font-medium">
                <Lock size={12} /> Bloqueado hasta {fechaCabecera(bloqueo)}
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 text-gray-600 px-2 py-px text-[11px] font-medium">
              <LockOpen size={12} /> Sin periodo bloqueado
            </span>
          )}
        </div>
      </div>

      <h1 className="text-[26px] font-semibold tracking-tight text-gray-900 mt-1.5 mb-4">
        Contabilidad
      </h1>

      <nav
        aria-label="Pestañas de contabilidad"
        className="flex items-end gap-[3px] overflow-x-auto px-1 pt-1 [scrollbar-width:none]"
      >
        {PESTANAS.map((p, i) => {
          const Icono = p.icon;
          const n = p.contador ? contadores[p.contador] : 0;
          return (
            <span key={p.to} className="flex items-end">
              {p.francia && !PESTANAS[i - 1]?.francia && (
                <span className="w-3.5 shrink-0" aria-hidden />
              )}
              <NavLink
                to={p.to}
                className={({ isActive }) =>
                  `relative shrink-0 flex items-center gap-1.5 border border-b-0 border-gray-200 rounded-t-sm px-3.5 pt-2 pb-2.5 text-[12.5px] whitespace-nowrap anim-pestana ${
                    isActive
                      ? 'bg-surface text-gray-900 font-medium translate-y-px z-[2] shadow-[inset_0_3px_0_rgb(var(--color-brand))] [&_svg]:text-brand'
                      : 'bg-gray-100 text-gray-600 hover:text-gray-900 translate-y-[3px]'
                  }`
                }
              >
                <Icono size={15} />
                {p.label}
                {n > 0 && (
                  <span className="text-[10.5px] bg-gray-900/[.07] rounded-full px-1.5">{n}</span>
                )}
                {p.francia && (
                  <span className="text-[9.5px] font-semibold text-blue-700 tracking-wide">FR</span>
                )}
              </NavLink>
            </span>
          );
        })}
      </nav>

      <div className="relative bg-surface border border-gray-200 rounded-b rounded-tr p-4 sm:px-8 sm:pt-7 sm:pb-8">
        <div key={pathname} className="anim-panel">
          <Suspense fallback={<div className="h-64 bg-gray-50 rounded-sm animate-pulse" />}>
            <Outlet context={contextoApp} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}
