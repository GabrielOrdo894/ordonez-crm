import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDown, ArrowUp, RefreshCw } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { TOOLTIP_STYLE } from '../../lib/chartStyles';
import { fechaCorta, hoyLocalIso, isoHaceDias } from '../../lib/fechas';
import { iniciarConexionSearchConsole } from '../../lib/googleCalendar';
import { Select } from '../../components/ui/Select';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../hooks/useToast';

// Seguimiento de posiciones por keyword (2026-12-10). Datos diarios de Search Console (Edge Function
// seo-posiciones, cron cada mañana) y la pasada semanal de DataForSEO (posición exacta en una ciudad).
// Los resúmenes se calculan en la base de datos (seo_resumen / seo_evolucion).

type FilaResumen = {
  keyword: string;
  idioma: 'es' | 'fr';
  seguida: boolean;
  pagina: string | null;
  posicion: number | null;
  posicion_anterior: number | null;
  impresiones: number;
  clics: number;
};
type PuntoEvolucion = { fecha: string; fuente: 'gsc' | 'dataforseo'; pagina: string; posicion: number; impresiones: number; clics: number };

const MAX_FILAS = 100;
const MIN_IMPRESIONES_CAMBIO = 10;

function cambio(f: FilaResumen): number | null {
  if (f.posicion == null || f.posicion_anterior == null) return null;
  return Math.round((Number(f.posicion_anterior) - Number(f.posicion)) * 10) / 10;
}

function Cambio({ valor }: { valor: number | null }) {
  if (valor == null || valor === 0) return <span className="text-gray-400">—</span>;
  const sube = valor > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 font-medium ${sube ? 'text-brand' : 'text-red-600'}`}>
      {sube ? <ArrowUp size={12} /> : <ArrowDown size={12} />}
      {Math.abs(valor).toLocaleString('es')}
    </span>
  );
}

export default function SeoPosicionesPanel() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [dias, setDias] = useState('28');
  const [idioma, setIdioma] = useState('todos');
  const [soloSeguidas, setSoloSeguidas] = useState(true);
  const [busqueda, setBusqueda] = useState('');
  const [pagina, setPagina] = useState('');
  const [seleccionada, setSeleccionada] = useState<string | null>(null);
  const [faltaConexion, setFaltaConexion] = useState(false);

  const hasta = hoyLocalIso();
  const desde = isoHaceDias(Number(dias) - 1);

  const { data: resumen, isLoading } = useQuery({
    queryKey: ['seo-resumen', desde, hasta],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('seo_resumen', { p_desde: desde, p_hasta: hasta });
      if (error) throw error;
      return (data ?? []) as FilaResumen[];
    },
  });

  const { data: ultimaFecha } = useQuery({
    queryKey: ['seo-ultima-fecha'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('seo_posiciones')
        .select('fecha')
        .eq('fuente', 'gsc')
        .order('fecha', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return (data?.fecha as string | undefined) ?? null;
    },
  });

  const { data: evolucion } = useQuery({
    queryKey: ['seo-evolucion', seleccionada, desde, hasta],
    enabled: !!seleccionada,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('seo_evolucion', { p_keyword: seleccionada, p_desde: desde, p_hasta: hasta });
      if (error) throw error;
      return (data ?? []) as PuntoEvolucion[];
    },
  });

  const actualizar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('seo-posiciones');
      if (error) {
        const cuerpo = await (error as { context?: Response }).context?.json?.().catch(() => null);
        const conexion = (error as { context?: Response }).context?.status === 409;
        throw Object.assign(new Error(cuerpo?.error ?? error.message), { conexion });
      }
      return data as { filas: number };
    },
    onSuccess: (data) => {
      setFaltaConexion(false);
      queryClient.invalidateQueries({ queryKey: ['seo-resumen'] });
      queryClient.invalidateQueries({ queryKey: ['seo-ultima-fecha'] });
      queryClient.invalidateQueries({ queryKey: ['seo-evolucion'] });
      toast.success(`Posiciones actualizadas (${data.filas} filas de Search Console)`);
    },
    onError: (error: Error & { conexion?: boolean }) => {
      if (error.conexion) setFaltaConexion(true);
      toast.error(error.message);
    },
  });

  // Vuelta de la pantalla de permisos de Google (google-oauth-callback): primera carga de datos.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('purpose') !== 'searchconsole') return;
    if (params.get('gcal') === 'connected') {
      toast.success('Search Console conectado');
      actualizar.mutate();
    } else {
      toast.error('No se pudo conectar Search Console');
    }
    params.delete('gcal');
    params.delete('purpose');
    window.history.replaceState({}, '', `${window.location.pathname}${params.toString() ? `?${params}` : ''}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const conectar = async () => {
    try {
      await iniciarConexionSearchConsole();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo iniciar la conexión con Google');
    }
  };

  const filtradas = useMemo(() => {
    const b = busqueda.trim().toLowerCase();
    const p = pagina.trim().toLowerCase();
    return (resumen ?? [])
      .filter((f) => (idioma === 'todos' || f.idioma === idioma) && (!soloSeguidas || f.seguida))
      .filter((f) => !b || f.keyword.toLowerCase().includes(b))
      .filter((f) => !p || (f.pagina ?? '').toLowerCase().includes(p))
      .sort((a, c) => c.impresiones - a.impresiones || (a.posicion ?? 999) - (c.posicion ?? 999));
  }, [resumen, idioma, soloSeguidas, busqueda, pagina]);

  const movimientos = useMemo(() => {
    const conCambio = filtradas
      .filter((f) => f.impresiones >= MIN_IMPRESIONES_CAMBIO)
      .map((f) => ({ ...f, delta: cambio(f) }))
      .filter((f): f is FilaResumen & { delta: number } => f.delta != null && f.delta !== 0);
    return {
      suben: [...conCambio].sort((a, c) => c.delta - a.delta).filter((f) => f.delta > 0).slice(0, 5),
      bajan: [...conCambio].sort((a, c) => a.delta - c.delta).filter((f) => f.delta < 0).slice(0, 5),
    };
  }, [filtradas]);

  const datosGrafico = useMemo(() => {
    const porFecha = new Map<string, { fecha: string; gsc?: number; dataforseo?: number; pagina?: string; impresiones?: number }>();
    for (const p of evolucion ?? []) {
      const fila = porFecha.get(p.fecha) ?? { fecha: p.fecha };
      if (p.fuente === 'gsc') {
        fila.gsc = Number(p.posicion);
        fila.pagina = p.pagina;
        fila.impresiones = Number(p.impresiones);
      } else {
        fila.dataforseo = Number(p.posicion);
        fila.pagina ??= p.pagina;
      }
      porFecha.set(p.fecha, fila);
    }
    return [...porFecha.values()].sort((a, c) => a.fecha.localeCompare(c.fecha));
  }, [evolucion]);

  const datosAtrasados = ultimaFecha != null && ultimaFecha < isoHaceDias(5);

  return (
    <div className="bg-surface border border-gray-200 rounded-sm p-4">
      <div className="flex items-center justify-between gap-2 border-b border-gray-200 pb-2 mb-3 flex-wrap">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Posiciones en Google por keyword</p>
        <div className="flex items-center gap-2">
          <span className="text-xs text-gray-400">Últimos datos: {ultimaFecha ? fechaCorta(ultimaFecha) : '—'}</span>
          {faltaConexion && (
            <Button variant="secondary" onClick={conectar}>
              Conectar Search Console
            </Button>
          )}
          <Button variant="secondary" onClick={() => actualizar.mutate()} disabled={actualizar.isPending}>
            <RefreshCw size={14} className="mr-1" />
            {actualizar.isPending ? 'Actualizando…' : 'Actualizar ahora'}
          </Button>
        </div>
      </div>
      <p className="text-xs text-gray-400 -mt-2 mb-3">
        Posición media diaria de Search Console (se actualiza sola cada mañana; Google publica los datos con 2-3 días
        de retraso) y, en gris, la posición exacta de la pasada semanal de DataForSEO. Una posición más baja es mejor.
        {datosAtrasados && <span className="text-amber-700 font-medium"> Los datos llevan más de 5 días sin actualizarse.</span>}
      </p>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-3 items-end">
        <Select
          label="Período"
          value={dias}
          onChange={(e) => setDias(e.target.value)}
          options={[
            { value: '7', label: 'Últimos 7 días' },
            { value: '28', label: 'Últimos 28 días' },
            { value: '90', label: 'Últimos 90 días' },
          ]}
        />
        <Select
          label="Idioma"
          value={idioma}
          onChange={(e) => setIdioma(e.target.value)}
          options={[
            { value: 'todos', label: 'Todos' },
            { value: 'es', label: 'Español' },
            { value: 'fr', label: 'Francés' },
          ]}
        />
        <Input label="Keyword" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar…" />
        <Input label="Página" value={pagina} onChange={(e) => setPagina(e.target.value)} placeholder="/irun/…" />
        <label className="flex items-center gap-2 text-sm text-gray-600 pb-1.5">
          <input type="checkbox" checked={soloSeguidas} onChange={(e) => setSoloSeguidas(e.target.checked)} className="accent-brand" />
          Solo las que seguimos
        </label>
      </div>

      {seleccionada && (
        <div className="border border-gray-200 rounded-sm p-3 mb-3">
          <div className="flex items-center justify-between mb-2">
            <p className="text-sm font-semibold text-gray-900">{seleccionada}</p>
            <button onClick={() => setSeleccionada(null)} className="text-xs text-gray-400 hover:text-gray-600">
              Cerrar gráfico
            </button>
          </div>
          {datosGrafico.length === 0 ? (
            <p className="text-sm text-gray-400 py-8 text-center">Sin posiciones en este período</p>
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={datosGrafico} margin={{ left: 0, right: 10 }}>
                <CartesianGrid stroke="#e5e7eb" vertical={false} />
                <XAxis
                  dataKey="fecha"
                  tickFormatter={(f: string) => f.slice(8, 10) + '/' + f.slice(5, 7)}
                  tick={{ fontSize: 11, fill: '#6b7280' }}
                  axisLine={{ stroke: '#e5e7eb' }}
                  tickLine={false}
                />
                <YAxis reversed domain={[1, 'dataMax']} allowDecimals={false} tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} width={35} />
                <Tooltip
                  contentStyle={TOOLTIP_STYLE}
                  labelFormatter={(f) => {
                    const fila = datosGrafico.find((d) => d.fecha === f);
                    return `${fechaCorta(String(f))}${fila?.pagina ? ` · ${fila.pagina}` : ''}`;
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Line type="monotone" dataKey="gsc" name="Search Console" stroke="#1a5c38" strokeWidth={2} dot={false} connectNulls />
                <Line type="monotone" dataKey="dataforseo" name="DataForSEO (semanal)" stroke="#9ca3af" strokeDasharray="4 3" connectNulls />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-3">
        {(
          [
            { titulo: 'Suben', filas: movimientos.suben },
            { titulo: 'Bajan', filas: movimientos.bajan },
          ] as const
        ).map((bloque) => (
          <div key={bloque.titulo}>
            <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-1">
              {bloque.titulo} frente al período anterior
            </p>
            {bloque.filas.length === 0 ? (
              <p className="text-xs text-gray-400">Ninguna con {MIN_IMPRESIONES_CAMBIO} impresiones o más</p>
            ) : (
              bloque.filas.map((f) => (
                <button
                  key={f.keyword + f.idioma}
                  onClick={() => setSeleccionada(f.keyword)}
                  className="w-full flex justify-between gap-2 text-sm py-0.5 hover:text-brand text-left"
                >
                  <span className="truncate">{f.keyword}</span>
                  <span className="shrink-0 text-gray-500">
                    {Number(f.posicion).toLocaleString('es')} <Cambio valor={f.delta} />
                  </span>
                </button>
              ))
            )}
          </div>
        ))}
      </div>

      {isLoading ? (
        <p className="text-sm text-gray-400 py-8 text-center">Cargando posiciones…</p>
      ) : filtradas.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">Sin keywords con esos filtros</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="bg-brand text-white text-xs uppercase tracking-wide">
                <th className="text-left px-2 py-1.5">Keyword</th>
                <th className="text-left px-2 py-1.5">Página que posiciona</th>
                <th className="text-right px-2 py-1.5">Posición</th>
                <th className="text-right px-2 py-1.5">Cambio</th>
                <th className="text-right px-2 py-1.5">Impresiones</th>
                <th className="text-right px-2 py-1.5">Clics</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.slice(0, MAX_FILAS).map((f) => (
                <tr
                  key={f.keyword + f.idioma}
                  onClick={() => setSeleccionada(f.keyword)}
                  className={`cursor-pointer odd:bg-gray-50 hover:bg-brand-light ${seleccionada === f.keyword ? 'bg-brand-light' : ''}`}
                >
                  <td className="px-2 py-1">
                    {f.keyword}
                    <span className="ml-1 text-xs text-gray-400 uppercase">{f.idioma}</span>
                  </td>
                  <td className="px-2 py-1 text-gray-600 truncate max-w-xs">{f.pagina ?? '—'}</td>
                  <td className="px-2 py-1 text-right">{f.posicion == null ? <span className="text-gray-400">sin datos</span> : Number(f.posicion).toLocaleString('es')}</td>
                  <td className="px-2 py-1 text-right">
                    <Cambio valor={cambio(f)} />
                  </td>
                  <td className="px-2 py-1 text-right">{f.impresiones.toLocaleString('es')}</td>
                  <td className="px-2 py-1 text-right">{f.clics.toLocaleString('es')}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtradas.length > MAX_FILAS && (
            <p className="text-xs text-gray-400 mt-2">
              Se muestran {MAX_FILAS} de {filtradas.length}. Usa los filtros para encontrar el resto.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
