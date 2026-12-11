import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../hooks/useAuth';
import { useToast } from '../../../hooks/useToast';
import { hoyLocalIso } from '../../../lib/fechas';
import { parsearTextoEnriquecido } from '../../../lib/textoEnriquecido';
import type { DocumentoEvento } from '../../../lib/eventos';
import { Button } from '../../../components/ui/Button';
import { formatearPrecio } from '../lineas';

// Registro del presupuesto (2026-12-11, diseño elegido por Gabriel): sustituye a la «Nota interna».
// Pendientes abiertos arriba, versiones solo si hay más de una, y una línea de tiempo con las entradas
// de presupuesto_registro mezcladas con los eventos automáticos de documento_eventos.

export type TipoRegistro = 'origen' | 'version' | 'firma' | 'pago' | 'acuerdo' | 'email' | 'pendiente' | 'nota';

type CambioVersion = { ref: string; partida: string; antes: string; ahora: string };
export type EntradaRegistro = {
  id: string;
  presupuesto_id: string;
  fecha: string;
  tipo: TipoRegistro;
  titulo: string;
  detalle: string | null;
  autor: string | null;
  datos: { version?: number; total_ttc?: number; cambios?: CambioVersion[] } | null;
  resuelto: boolean;
  created_at: string;
};

const TIPOS: Record<TipoRegistro | 'sistema', { label: string; color: string }> = {
  origen: { label: 'Origen', color: '#475569' },
  version: { label: 'Versión', color: '#1a5c38' },
  firma: { label: 'Firma', color: '#0f3d24' },
  pago: { label: 'Pago', color: '#0f5e59' },
  acuerdo: { label: 'Decisión', color: '#8a4b0f' },
  email: { label: 'Email', color: '#4b5563' },
  pendiente: { label: 'Pendiente', color: '#d97706' },
  nota: { label: 'Nota', color: '#6b7280' },
  sistema: { label: 'Sistema', color: '#9ca3af' },
};
const TIPOS_ANADIBLES: TipoRegistro[] = ['acuerdo', 'pendiente', 'email', 'pago', 'version', 'origen', 'nota'];

const fechaTl = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString('es', { day: 'numeric', month: 'short' });

/** Entradas del registro de un presupuesto (misma queryKey y select en la ficha y en el panel). */
export function useRegistroPresupuesto(presupuestoId: string | undefined) {
  return useQuery({
    queryKey: ['presupuesto_registro', presupuestoId],
    enabled: !!presupuestoId,
    queryFn: async () => {
      const { data, error } = await supabase.from('presupuesto_registro').select('*').eq('presupuesto_id', presupuestoId!);
      if (error) throw error;
      return data as EntradaRegistro[];
    },
  });
}

export function RegistroPresupuesto({ presupuestoId, eventos }: { presupuestoId: string; eventos: DocumentoEvento[] }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const autor = (user?.user_metadata?.nombre as string) || user?.email || 'Equipo';
  const [anadiendo, setAnadiendo] = useState(false);
  const [nueva, setNueva] = useState<{ tipo: TipoRegistro; titulo: string; detalle: string }>({ tipo: 'acuerdo', titulo: '', detalle: '' });

  const { data: entradas } = useRegistroPresupuesto(presupuestoId);

  const invalidar = () => queryClient.invalidateQueries({ queryKey: ['presupuesto_registro', presupuestoId] });

  const anadirMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from('presupuesto_registro').insert({
        presupuesto_id: presupuestoId,
        fecha: hoyLocalIso(),
        tipo: nueva.tipo,
        titulo: nueva.titulo.trim(),
        detalle: nueva.detalle.trim() || null,
        autor,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      invalidar();
      setNueva({ tipo: 'acuerdo', titulo: '', detalle: '' });
      setAnadiendo(false);
      toast.success('Añadido al registro');
    },
    onError: (error) => toast.error(error.message),
  });

  const resolverMutation = useMutation({
    mutationFn: async (e: EntradaRegistro) => {
      const { error } = await supabase.from('presupuesto_registro').update({ resuelto: !e.resuelto }).eq('id', e.id);
      if (error) throw error;
    },
    onSuccess: invalidar,
    onError: (error) => toast.error(error.message),
  });

  const pendientes = (entradas ?? []).filter((e) => e.tipo === 'pendiente' && !e.resuelto);
  const versiones = (entradas ?? [])
    .filter((e) => e.tipo === 'version' && e.datos?.total_ttc != null)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.created_at.localeCompare(b.created_at));
  const ultimaConCambios = [...versiones].reverse().find((v) => (v.datos?.cambios ?? []).length > 0);
  const maxTotal = Math.max(...versiones.map((v) => v.datos?.total_ttc ?? 0), 1);

  const linea = useMemo(() => {
    const propias = (entradas ?? [])
      .filter((e) => !(e.tipo === 'pendiente' && !e.resuelto))
      .map((e) => ({ clave: e.id, fecha: e.fecha, orden: e.created_at, tipo: e.tipo as TipoRegistro | 'sistema', titulo: e.titulo, detalle: e.detalle, autor: e.autor, entrada: e }));
    const sistema = eventos.map((e) => ({ clave: `ev-${e.id}`, fecha: e.created_at.slice(0, 10), orden: e.created_at, tipo: 'sistema' as const, titulo: e.evento, detalle: null, autor: null, entrada: null }));
    return [...propias, ...sistema].sort((a, b) => b.fecha.localeCompare(a.fecha) || b.orden.localeCompare(a.orden));
  }, [entradas, eventos]);

  return (
    <section className="bg-surface border border-gray-200 rounded-sm">
      {pendientes.length > 0 && (
        <div className="p-4 border-b border-gray-100">
          <p className="text-xs uppercase tracking-wide text-gray-500 mb-2">Pendiente</p>
          <ul className="flex flex-col gap-1.5">
            {pendientes.map((p) => (
              <li key={p.id} className="flex items-start gap-2 text-sm text-gray-800">
                <input
                  type="checkbox"
                  className="mt-1 accent-brand"
                  title="Marcar como resuelto"
                  onChange={() => resolverMutation.mutate(p)}
                />
                <span>
                  {p.titulo}
                  {p.detalle && <span className="block text-xs text-gray-500">{p.detalle}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {versiones.length > 1 && (
        <div className="p-4 border-b border-gray-100">
          <div className="flex items-center justify-between mb-2">
            <p className="text-xs uppercase tracking-wide text-gray-500">Versiones ({versiones.length})</p>
          </div>
          <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(versiones.length, 4)}, minmax(0, 1fr))` }}>
            {versiones.slice(-4).map((v, i, arr) => {
              const ultima = i === arr.length - 1;
              return (
                <div key={v.id} className={`border rounded-sm px-2 py-1.5 text-xs ${ultima ? 'border-brand ring-1 ring-brand' : 'border-gray-200'}`}>
                  <span className="text-gray-500">V{v.datos?.version ?? i + 1} · {fechaTl(v.fecha)}</span>
                  <span className="block font-semibold text-gray-900 tabular-nums">{formatearPrecio(v.datos?.total_ttc ?? 0)}</span>
                  <span className={`block h-1 rounded-full mt-1 ${ultima ? 'bg-brand' : 'bg-brand-hover'}`} style={{ width: `${((v.datos?.total_ttc ?? 0) / maxTotal) * 100}%` }} />
                </div>
              );
            })}
          </div>
          {ultimaConCambios && (
            <table className="w-full text-xs mt-2">
              <tbody>
                {(ultimaConCambios.datos?.cambios ?? []).map((c) => (
                  <tr key={c.ref + c.partida} className="border-b border-gray-100 last:border-0">
                    <td className="py-1 pr-2 text-gray-400 font-mono">{c.ref}</td>
                    <td className="py-1 pr-2 text-gray-700">{c.partida}</td>
                    <td className="py-1 text-right whitespace-nowrap">
                      <s className="text-gray-400">{c.antes}</s> → {c.ahora}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <div className="p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs uppercase tracking-wide text-gray-500">Historial</p>
          <button
            onClick={() => setAnadiendo((v) => !v)}
            className="bg-white border border-gray-200 text-gray-700 px-2 py-1 rounded-sm text-xs flex items-center gap-1 hover:bg-brand-light"
          >
            <Plus size={12} /> Añadir
          </button>
        </div>

        {anadiendo && (
          <div className="border border-gray-200 rounded-sm p-3 mb-3 flex flex-col gap-2">
            <select
              value={nueva.tipo}
              onChange={(e) => setNueva({ ...nueva, tipo: e.target.value as TipoRegistro })}
              className="border border-gray-200 rounded-sm focus:border-brand focus:outline-none text-sm px-2 py-1.5"
            >
              {TIPOS_ANADIBLES.map((t) => (
                <option key={t} value={t}>
                  {TIPOS[t].label}
                </option>
              ))}
            </select>
            <input
              value={nueva.titulo}
              onChange={(e) => setNueva({ ...nueva, titulo: e.target.value })}
              placeholder="Qué ha pasado o qué falta"
              className="border border-gray-200 rounded-sm focus:border-brand focus:outline-none text-sm px-2 py-1.5"
            />
            <textarea
              value={nueva.detalle}
              onChange={(e) => setNueva({ ...nueva, detalle: e.target.value })}
              placeholder="Detalle (opcional)"
              rows={2}
              className="border border-gray-200 rounded-sm focus:border-brand focus:outline-none text-sm px-2 py-1.5"
            />
            <div className="flex gap-2">
              <Button size="sm" onClick={() => anadirMutation.mutate()} disabled={!nueva.titulo.trim() || anadirMutation.isPending}>
                Guardar
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setAnadiendo(false)}>
                Cancelar
              </Button>
            </div>
          </div>
        )}

        {linea.length === 0 ? (
          <p className="text-sm text-gray-400">Sin entradas todavía.</p>
        ) : (
          <ol>
            {linea.map((e, i) => {
              const sistema = e.tipo === 'sistema';
              return (
                <li key={e.clave} className="grid grid-cols-[44px_12px_minmax(0,1fr)] gap-2 pb-3">
                  <span className="text-[11px] text-gray-500 text-right pt-px tabular-nums">{fechaTl(e.fecha)}</span>
                  <span className="flex flex-col items-center">
                    <span
                      className={`rounded-full shrink-0 ${sistema ? 'w-1.5 h-1.5 mt-1.5' : 'w-2.5 h-2.5 mt-1'}`}
                      style={{ background: TIPOS[e.tipo].color }}
                    />
                    {i < linea.length - 1 && <span className="flex-1 w-px bg-gray-200 mt-1" />}
                  </span>
                  <div>
                    <p className={sistema ? 'text-xs text-gray-500' : 'text-sm font-medium text-gray-900'}>
                      {e.titulo}
                      {e.entrada?.tipo === 'pendiente' && (
                        <button onClick={() => resolverMutation.mutate(e.entrada!)} className="ml-1.5 text-[11px] text-brand">
                          (resuelto · reabrir)
                        </button>
                      )}
                    </p>
                    {e.detalle && (
                      <div className="text-xs text-gray-600 mt-0.5">
                        {e.tipo === 'nota'
                          ? parsearTextoEnriquecido(e.detalle).map((b, k) => (
                              <p key={k} className={`whitespace-pre-wrap ${b.negrita ? 'font-semibold' : ''} ${b.cursiva ? 'italic' : ''}`}>
                                {b.texto}
                              </p>
                            ))
                          : e.detalle}
                      </div>
                    )}
                    {!sistema && (
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {TIPOS[e.tipo].label}
                        {e.autor ? ` · ${e.autor}` : ''}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </section>
  );
}
