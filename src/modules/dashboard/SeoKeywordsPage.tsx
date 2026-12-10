import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  LineChart,
  ReferenceArea,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowDown, ArrowUp, RefreshCw, Search, Star, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { TOOLTIP_STYLE } from '../../lib/chartStyles';
import { fechaCorta, hoyLocalIso, isoHaceDias, sumarDiasIso } from '../../lib/fechas';
import { iniciarConexionSearchConsole } from '../../lib/googleCalendar';
import { Button } from '../../components/ui/Button';
import { useToast } from '../../hooks/useToast';

// Dashboard de seguimiento de keywords (2026-12-10, rediseño elegido por Gabriel: panel de mando arriba,
// tabla densa con tendencia por fila y detalle lateral al pulsar una keyword). Datos diarios de Search
// Console (Edge Function seo-posiciones, cron cada mañana) y la pasada semanal de DataForSEO.
// Resúmenes en la base de datos: seo_resumen, seo_series, seo_diario y seo_evolucion.

type Idioma = 'es' | 'fr';
type FilaResumen = {
  keyword: string;
  idioma: Idioma;
  seguida: boolean;
  pagina: string | null;
  posicion: number | null;
  posicion_anterior: number | null;
  impresiones: number;
  clics: number;
};
type FilaSerie = { keyword: string; idioma: Idioma; serie: number[]; ultima: number; mejor: number };
type PuntoDiario = { fecha: string; posicion: number | null; impresiones: number; clics: number };
type PuntoEvolucion = { fecha: string; fuente: 'gsc' | 'dataforseo'; pagina: string; posicion: number; impresiones: number; clics: number };
type Fila = FilaResumen & { delta: number | null; serie: number[]; hoy: number | null; mejor: number | null };
type Segmento = 'todas' | 'seguidas' | 'top10' | 'oportunidades' | 'suben' | 'caen';

const PASO_FILAS = 100;
const TRAMOS = [
  { etiqueta: 'Top 3', hasta: 3, color: 'bg-brand-dark' },
  { etiqueta: '4-10', hasta: 10, color: 'bg-brand' },
  { etiqueta: '11-20', hasta: 20, color: 'bg-brand-hover' },
  { etiqueta: '21-50', hasta: 50, color: 'bg-gray-300' },
  { etiqueta: '51+', hasta: Infinity, color: 'bg-gray-200' },
] as const;

// Supabase devuelve como mucho 1 000 filas por petición y hay ~1 500 keywords: se piden por páginas.
async function rpcCompleto<T>(fn: 'seo_resumen' | 'seo_series', args: Record<string, string>): Promise<T[]> {
  const PAGINA = 1000;
  const todas: T[] = [];
  for (let desdeFila = 0; ; desdeFila += PAGINA) {
    const { data, error } = await supabase
      .rpc(fn, args)
      .order('keyword')
      .order('idioma')
      .range(desdeFila, desdeFila + PAGINA - 1);
    if (error) throw error;
    todas.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGINA) return todas;
  }
}

const num = (v: number, d = 1) => v.toLocaleString('es', { maximumFractionDigits: d });

function mediaPonderada(puntos: PuntoDiario[]): number | null {
  let suma = 0;
  let imp = 0;
  for (const p of puntos) {
    if (p.posicion == null) continue;
    suma += Number(p.posicion) * Number(p.impresiones);
    imp += Number(p.impresiones);
  }
  return imp > 0 ? Math.round((suma / imp) * 10) / 10 : null;
}

function Tendencia({ serie, ancho = 88, alto = 24 }: { serie: number[]; ancho?: number; alto?: number }) {
  if (serie.length < 2) return <span className="text-gray-300 text-xs">—</span>;
  const lo = Math.min(...serie);
  const hi = Math.max(...serie);
  const r = hi - lo || 1;
  // eje invertido: una posición más baja (mejor) se dibuja más arriba
  const puntos = serie.map((v, i) => `${((i * ancho) / (serie.length - 1)).toFixed(1)},${(2 + ((v - lo) / r) * (alto - 4)).toFixed(1)}`).join(' ');
  const mejora = serie[serie.length - 1] <= serie[0];
  return (
    <svg width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} className="block" aria-hidden>
      <polyline points={puntos} fill="none" stroke={mejora ? '#1a5c38' : '#b42318'} strokeWidth={1.5} />
    </svg>
  );
}

function ChipPosicion({ valor }: { valor: number | null }) {
  if (valor == null) return <span className="text-gray-400 text-xs">sin datos</span>;
  const v = Number(valor);
  const clase =
    v <= 3 ? 'bg-brand-dark text-white' : v <= 10 ? 'bg-brand text-white' : v <= 20 ? 'bg-brand-hover text-brand-dark' : 'bg-gray-100 text-gray-700';
  return <span className={`inline-block min-w-[2.25rem] text-center rounded-md px-1.5 py-0.5 text-xs font-semibold tabular-nums ${clase}`}>{num(Math.round(v), 0)}</span>;
}

function Cambio({ valor }: { valor: number | null }) {
  if (valor == null || valor === 0) return <span className="text-gray-400">=</span>;
  const sube = valor > 0;
  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
        sube ? 'bg-brand-light text-brand' : 'bg-red-50 text-red-700'
      }`}
    >
      {sube ? <ArrowUp size={11} /> : <ArrowDown size={11} />}
      {num(Math.abs(valor))}
    </span>
  );
}

function ChipIdioma({ idioma }: { idioma: Idioma }) {
  return (
    <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${idioma === 'fr' ? 'bg-blue-50 text-blue-800' : 'bg-gray-100 text-gray-600'}`}>
      {idioma}
    </span>
  );
}

function Segmentos<T extends string>({ valor, opciones, onChange }: { valor: T; opciones: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-sm border border-gray-200 bg-surface p-0.5">
      {opciones.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`px-3 py-1 rounded-[8px] text-xs font-medium transition-colors ${valor === o.value ? 'bg-brand text-white' : 'text-gray-600 hover:text-gray-900'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Kpi({ titulo, children, pie }: { titulo: string; children: React.ReactNode; pie?: React.ReactNode }) {
  return (
    <div className="bg-surface border border-gray-200 rounded-sm p-4 flex flex-col gap-2 min-w-0">
      <p className="text-xs uppercase tracking-wide text-gray-500">{titulo}</p>
      {children}
      {pie && <div className="text-xs text-gray-500">{pie}</div>}
    </div>
  );
}

export default function SeoKeywordsPage() {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [dias, setDias] = useState<'7' | '28' | '90'>('28');
  const [idioma, setIdioma] = useState<'todos' | Idioma>('todos');
  const [segmento, setSegmento] = useState<Segmento>('todas');
  const [busqueda, setBusqueda] = useState('');
  const [visibles, setVisibles] = useState(PASO_FILAS);
  const [seleccionada, setSeleccionada] = useState<Fila | null>(null);
  const [faltaConexion, setFaltaConexion] = useState(false);

  const n = Number(dias);
  const hasta = hoyLocalIso();
  const desde = isoHaceDias(n - 1);
  const desdeAnterior = sumarDiasIso(desde, -n);

  const { data: resumen, isLoading } = useQuery({
    queryKey: ['seo-resumen', desde, hasta],
    queryFn: () => rpcCompleto<FilaResumen>('seo_resumen', { p_desde: desde, p_hasta: hasta }),
  });

  const { data: series } = useQuery({
    queryKey: ['seo-series', desde, hasta],
    queryFn: () => rpcCompleto<FilaSerie>('seo_series', { p_desde: desde, p_hasta: hasta }),
  });

  const { data: diario } = useQuery({
    queryKey: ['seo-diario', desdeAnterior, hasta, idioma],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('seo_diario', {
        p_desde: desdeAnterior,
        p_hasta: hasta,
        p_idioma: idioma === 'todos' ? null : idioma,
      });
      if (error) throw error;
      return (data ?? []) as PuntoDiario[];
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
    queryKey: ['seo-evolucion', seleccionada?.keyword, desde, hasta],
    enabled: !!seleccionada,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('seo_evolucion', { p_keyword: seleccionada!.keyword, p_desde: desde, p_hasta: hasta });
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
      for (const k of ['seo-resumen', 'seo-series', 'seo-diario', 'seo-ultima-fecha', 'seo-evolucion']) {
        queryClient.invalidateQueries({ queryKey: [k] });
      }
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

  // Todas las keywords del idioma elegido, con su tendencia diaria.
  const filas = useMemo<Fila[]>(() => {
    const porClave = new Map((series ?? []).map((s) => [`${s.keyword}|${s.idioma}`, s]));
    return (resumen ?? [])
      .filter((f) => idioma === 'todos' || f.idioma === idioma)
      .map((f) => {
        const s = porClave.get(`${f.keyword}|${f.idioma}`);
        const delta =
          f.posicion == null || f.posicion_anterior == null ? null : Math.round((Number(f.posicion_anterior) - Number(f.posicion)) * 10) / 10;
        return { ...f, delta, serie: (s?.serie ?? []).map(Number), hoy: s ? Number(s.ultima) : null, mejor: s ? Number(s.mejor) : null };
      });
  }, [resumen, series, idioma]);

  const kpis = useMemo(() => {
    const conPos = filas.filter((f) => f.posicion != null);
    const tramos = TRAMOS.map((t, i) => ({
      ...t,
      n: conPos.filter((f) => Number(f.posicion) <= t.hasta && (i === 0 || Number(f.posicion) > TRAMOS[i - 1].hasta)).length,
    }));
    const actual = (diario ?? []).filter((p) => p.fecha >= desde);
    const anterior = (diario ?? []).filter((p) => p.fecha < desde);
    const media = mediaPonderada(actual);
    const mediaAnt = mediaPonderada(anterior);
    const impresiones = actual.reduce((s, p) => s + Number(p.impresiones), 0);
    const clics = actual.reduce((s, p) => s + Number(p.clics), 0);
    return {
      total: conPos.length,
      tramos,
      top3: tramos[0].n,
      top10: tramos[0].n + tramos[1].n,
      oportunidades: tramos[2].n,
      suben: filas.filter((f) => (f.delta ?? 0) > 0).length,
      caen: filas.filter((f) => (f.delta ?? 0) < 0).length,
      media,
      deltaMedia: media != null && mediaAnt != null ? Math.round((mediaAnt - media) * 10) / 10 : null,
      serieMedia: actual.filter((p) => p.posicion != null).map((p) => Number(p.posicion)),
      impresiones,
      clics,
      grafico: actual.map((p) => ({ fecha: p.fecha, posicion: p.posicion == null ? null : Number(p.posicion), impresiones: Number(p.impresiones) })),
    };
  }, [filas, diario, desde]);

  const filtradas = useMemo(() => {
    const b = busqueda.trim().toLowerCase();
    const enSegmento = (f: Fila) => {
      const p = f.posicion == null ? null : Number(f.posicion);
      switch (segmento) {
        case 'seguidas':
          return f.seguida;
        case 'top10':
          return p != null && p <= 10;
        case 'oportunidades':
          return p != null && p > 10 && p <= 20;
        case 'suben':
          return (f.delta ?? 0) > 0;
        case 'caen':
          return (f.delta ?? 0) < 0;
        default:
          return true;
      }
    };
    return filas
      .filter(enSegmento)
      .filter((f) => !b || f.keyword.toLowerCase().includes(b) || (f.pagina ?? '').toLowerCase().includes(b))
      .sort((a, c) => {
        if (segmento === 'suben') return (c.delta ?? 0) - (a.delta ?? 0);
        if (segmento === 'caen') return (a.delta ?? 0) - (c.delta ?? 0);
        return Number(c.seguida) - Number(a.seguida) || c.impresiones - a.impresiones || (a.posicion ?? 999) - (c.posicion ?? 999);
      });
  }, [filas, segmento, busqueda]);

  useEffect(() => setVisibles(PASO_FILAS), [segmento, busqueda, idioma, dias]);

  const detalle = useMemo(() => {
    const porFecha = new Map<string, { fecha: string; gsc?: number; dataforseo?: number; pagina?: string }>();
    const paginas = new Map<string, number>();
    for (const p of evolucion ?? []) {
      const fila = porFecha.get(p.fecha) ?? { fecha: p.fecha };
      if (p.fuente === 'gsc') {
        fila.gsc = Number(p.posicion);
        fila.pagina = p.pagina;
        paginas.set(p.pagina, (paginas.get(p.pagina) ?? 0) + 1);
      } else {
        fila.dataforseo = Number(p.posicion);
        fila.pagina ??= p.pagina;
      }
      porFecha.set(p.fecha, fila);
    }
    return {
      grafico: [...porFecha.values()].sort((a, c) => a.fecha.localeCompare(c.fecha)),
      paginas: [...paginas.entries()].sort((a, c) => c[1] - a[1]),
    };
  }, [evolucion]);

  const datosAtrasados = ultimaFecha != null && ultimaFecha < isoHaceDias(5);
  const segmentos: { value: Segmento; label: string; n: number }[] = [
    { value: 'todas', label: 'Todas', n: filas.length },
    { value: 'seguidas', label: 'Seguidas', n: filas.filter((f) => f.seguida).length },
    { value: 'top10', label: 'Top 10', n: kpis.top10 },
    { value: 'oportunidades', label: 'Oportunidades 11-20', n: kpis.oportunidades },
    { value: 'suben', label: 'Suben', n: kpis.suben },
    { value: 'caen', label: 'Caen', n: kpis.caen },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-gray-900">Seguimiento de keywords</h1>
          <p className="text-xs text-gray-500">
            Posiciones en Google · último dato {ultimaFecha ? fechaCorta(ultimaFecha) : '—'} · se actualiza cada mañana (Google publica con 2-3 días
            de retraso)
            {datosAtrasados && <span className="text-amber-700 font-medium"> · los datos llevan más de 5 días sin actualizarse</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Segmentos
            valor={dias}
            onChange={setDias}
            opciones={[
              { value: '7', label: '7 días' },
              { value: '28', label: '28 días' },
              { value: '90', label: '90 días' },
            ]}
          />
          <Segmentos
            valor={idioma}
            onChange={setIdioma}
            opciones={[
              { value: 'todos', label: 'ES + FR' },
              { value: 'es', label: 'ES' },
              { value: 'fr', label: 'FR' },
            ]}
          />
          {faltaConexion && (
            <Button variant="secondary" onClick={conectar}>
              Conectar Search Console
            </Button>
          )}
          <Button onClick={() => actualizar.mutate()} disabled={actualizar.isPending}>
            <RefreshCw size={14} className={`mr-1 inline ${actualizar.isPending ? 'animate-spin' : ''}`} />
            {actualizar.isPending ? 'Actualizando…' : 'Actualizar ahora'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Kpi titulo="Posición media" pie="Media diaria ponderada · más bajo es mejor">
          <div className="flex items-end justify-between gap-2">
            <span className="text-3xl font-semibold text-gray-900 tabular-nums">{kpis.media == null ? '—' : num(kpis.media)}</span>
            <Tendencia serie={kpis.serieMedia} ancho={110} alto={34} />
          </div>
          <div>
            <Cambio valor={kpis.deltaMedia} /> <span className="text-xs text-gray-500">frente a los {n} días anteriores</span>
          </div>
        </Kpi>
        <Kpi titulo="En el top 10" pie={`${num(kpis.top3, 0)} en el top 3`}>
          <span className="text-3xl font-semibold text-gray-900 tabular-nums">
            {num(kpis.top10, 0)} <span className="text-sm font-normal text-gray-500">de {num(kpis.total, 0)}</span>
          </span>
        </Kpi>
        <Kpi titulo="Movimientos" pie="Frente al período anterior">
          <div className="flex items-baseline gap-4">
            <span className="text-3xl font-semibold text-brand tabular-nums">
              <ArrowUp size={18} className="inline -mt-1" />
              {num(kpis.suben, 0)}
            </span>
            <span className="text-3xl font-semibold text-red-700 tabular-nums">
              <ArrowDown size={18} className="inline -mt-1" />
              {num(kpis.caen, 0)}
            </span>
          </div>
        </Kpi>
        <Kpi titulo="Clics" pie={`${num(kpis.impresiones, 0)} impresiones · CTR ${kpis.impresiones ? num((kpis.clics / kpis.impresiones) * 100, 2) : '0'} %`}>
          <span className="text-3xl font-semibold text-gray-900 tabular-nums">{num(kpis.clics, 0)}</span>
        </Kpi>
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <p className="text-xs uppercase tracking-wide text-gray-500">Reparto de posiciones</p>
          <div className="flex flex-wrap gap-3 text-xs text-gray-600">
            {kpis.tramos.map((t) => (
              <span key={t.etiqueta} className="inline-flex items-center gap-1.5">
                <span className={`w-2.5 h-2.5 rounded-sm ${t.color}`} />
                {t.etiqueta} <b className="text-gray-900 tabular-nums">{num(t.n, 0)}</b>
              </span>
            ))}
          </div>
        </div>
        <div className="flex h-2.5 rounded-full overflow-hidden bg-gray-100">
          {kpis.tramos.map((t) => (
            <div key={t.etiqueta} className={t.color} style={{ width: `${kpis.total ? (t.n / kpis.total) * 100 : 0}%` }} title={`${t.etiqueta}: ${t.n}`} />
          ))}
        </div>

        <p className="text-xs uppercase tracking-wide text-gray-500 mt-5 mb-2">Posición media e impresiones por día</p>
        {kpis.grafico.length === 0 ? (
          <p className="text-sm text-gray-400 py-10 text-center">Sin datos en este período</p>
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={kpis.grafico} margin={{ left: 0, right: 0, top: 5 }}>
              <CartesianGrid stroke="#eef0ee" vertical={false} />
              <XAxis
                dataKey="fecha"
                tickFormatter={(f: string) => f.slice(8, 10) + '/' + f.slice(5, 7)}
                tick={{ fontSize: 11, fill: '#6b7280' }}
                axisLine={{ stroke: '#e5e7eb' }}
                tickLine={false}
                minTickGap={20}
              />
              <YAxis yAxisId="pos" reversed domain={['dataMin - 2', 'dataMax + 2']} allowDecimals={false} tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} width={32} />
              <YAxis yAxisId="imp" orientation="right" tick={{ fontSize: 11, fill: '#9ca3af' }} axisLine={false} tickLine={false} width={40} />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                labelFormatter={(f) => fechaCorta(String(f))}
                formatter={(v, nombre) => [num(Number(v)), nombre === 'posicion' ? 'Posición media' : 'Impresiones']}
              />
              <Bar yAxisId="imp" dataKey="impresiones" fill="#e5e7eb" radius={[3, 3, 0, 0]} />
              <Line yAxisId="pos" type="monotone" dataKey="posicion" stroke="#1a5c38" strokeWidth={2.5} dot={false} connectNulls />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className={`grid gap-4 ${seleccionada ? 'xl:grid-cols-[minmax(0,1fr)_400px]' : 'grid-cols-1'}`}>
        <div className="bg-surface border border-gray-200 rounded-sm min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 px-3">
            <div className="flex flex-wrap">
              {segmentos.map((s) => (
                <button
                  key={s.value}
                  onClick={() => setSegmento(s.value)}
                  className={`px-3 py-2.5 text-sm transition-colors ${
                    segmento === s.value ? 'text-brand-dark font-semibold shadow-[inset_0_-2px_0_rgb(var(--color-brand))]' : 'text-gray-600 hover:text-gray-900'
                  }`}
                >
                  {s.label} <span className="text-gray-400 font-normal tabular-nums">{num(s.n, 0)}</span>
                </button>
              ))}
            </div>
            <label className="relative my-2">
              <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Buscar keyword o página"
                className="border border-gray-200 rounded-sm pl-8 pr-3 py-1.5 text-sm w-60 focus:border-brand focus:outline-none bg-surface"
              />
            </label>
          </div>

          {isLoading ? (
            <p className="text-sm text-gray-400 py-10 text-center">Cargando posiciones…</p>
          ) : filtradas.length === 0 ? (
            <p className="text-sm text-gray-400 py-10 text-center">Sin keywords con esos filtros</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="bg-brand text-white text-xs uppercase tracking-wide">
                    <th className="w-6 px-2 py-2" aria-label="Seguida" />
                    <th className="text-left px-2 py-2">Keyword</th>
                    {!seleccionada && <th className="text-left px-2 py-2">Página</th>}
                    <th className="text-left px-2 py-2">Tendencia</th>
                    <th className="text-right px-2 py-2">Hoy</th>
                    <th className="text-right px-2 py-2">Media</th>
                    <th className="text-right px-2 py-2">Cambio</th>
                    {!seleccionada && <th className="text-right px-2 py-2">Mejor</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtradas.slice(0, visibles).map((f) => {
                    const activa = seleccionada?.keyword === f.keyword && seleccionada.idioma === f.idioma;
                    return (
                      <tr
                        key={f.keyword + f.idioma}
                        onClick={() => setSeleccionada(activa ? null : f)}
                        className={`cursor-pointer border-b border-gray-100 ${activa ? 'bg-brand-light' : 'odd:bg-gray-50 hover:bg-brand-light'}`}
                      >
                        <td className="px-2 py-1.5">{f.seguida && <Star size={13} className="text-amber-500 fill-amber-400" />}</td>
                        <td className="px-2 py-1.5">
                          <span className="font-medium text-gray-900">{f.keyword}</span> <ChipIdioma idioma={f.idioma} />
                        </td>
                        {!seleccionada && <td className="px-2 py-1.5 text-gray-500 truncate max-w-[16rem]">{f.pagina ?? '—'}</td>}
                        <td className="px-2 py-1.5">
                          <Tendencia serie={f.serie} />
                        </td>
                        <td className="px-2 py-1.5 text-right">
                          <ChipPosicion valor={f.hoy} />
                        </td>
                        <td className="px-2 py-1.5 text-right tabular-nums text-gray-700">{f.posicion == null ? '—' : num(Number(f.posicion))}</td>
                        <td className="px-2 py-1.5 text-right">
                          <Cambio valor={f.delta} />
                        </td>
                        {!seleccionada && <td className="px-2 py-1.5 text-right tabular-nums text-gray-700">{f.mejor == null ? '—' : num(f.mejor)}</td>}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-xs text-gray-500">
                <span>
                  {num(Math.min(visibles, filtradas.length), 0)} de {num(filtradas.length, 0)} · ★ = keyword que seguimos · «Hoy» es el último día con
                  datos
                </span>
                {filtradas.length > visibles && (
                  <button onClick={() => setVisibles((v) => v + PASO_FILAS)} className="text-brand font-medium hover:underline">
                    Ver {num(Math.min(PASO_FILAS, filtradas.length - visibles), 0)} más
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {seleccionada && (
          <aside className="bg-surface border border-gray-200 rounded-sm p-4 flex flex-col gap-4 xl:sticky xl:top-4 self-start min-w-0">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-base font-semibold text-gray-900 break-words">
                  {seleccionada.keyword} <ChipIdioma idioma={seleccionada.idioma} />
                </p>
                <p className="text-xs text-gray-500 truncate">{seleccionada.pagina ?? 'Sin página en este período'}</p>
              </div>
              <button onClick={() => setSeleccionada(null)} className="text-gray-400 hover:text-gray-700" aria-label="Cerrar detalle">
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[
                { t: 'Hoy', v: <ChipPosicion valor={seleccionada.hoy} /> },
                { t: 'Media', v: seleccionada.posicion == null ? '—' : num(Number(seleccionada.posicion)) },
                { t: 'Cambio', v: <Cambio valor={seleccionada.delta} /> },
                { t: 'Mejor', v: seleccionada.mejor == null ? '—' : num(seleccionada.mejor) },
                { t: 'Impresiones', v: num(seleccionada.impresiones, 0) },
                { t: 'Clics', v: num(seleccionada.clics, 0) },
              ].map((k) => (
                <div key={k.t} className="rounded-sm bg-gray-50 px-2.5 py-2">
                  <p className="text-[10px] uppercase tracking-wide text-gray-500">{k.t}</p>
                  <div className="text-base font-semibold text-gray-900 tabular-nums">{k.v}</div>
                </div>
              ))}
            </div>

            <div>
              <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">Evolución · franja verde = top 10</p>
              {detalle.grafico.length === 0 ? (
                <p className="text-sm text-gray-400 py-8 text-center">Sin posiciones en este período</p>
              ) : (
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={detalle.grafico} margin={{ left: 0, right: 8, top: 5 }}>
                    <CartesianGrid stroke="#eef0ee" vertical={false} />
                    <ReferenceArea y1={1} y2={10} fill="#eaf2ed" fillOpacity={1} ifOverflow="extendDomain" />
                    <XAxis
                      dataKey="fecha"
                      tickFormatter={(f: string) => f.slice(8, 10) + '/' + f.slice(5, 7)}
                      tick={{ fontSize: 10, fill: '#6b7280' }}
                      axisLine={{ stroke: '#e5e7eb' }}
                      tickLine={false}
                      minTickGap={16}
                    />
                    <YAxis reversed domain={[1, 'dataMax']} allowDecimals={false} tick={{ fontSize: 10, fill: '#6b7280' }} axisLine={false} tickLine={false} width={28} />
                    <Tooltip
                      contentStyle={TOOLTIP_STYLE}
                      labelFormatter={(f) => {
                        const fila = detalle.grafico.find((d) => d.fecha === f);
                        return `${fechaCorta(String(f))}${fila?.pagina ? ` · ${fila.pagina}` : ''}`;
                      }}
                      formatter={(v, nombre) => [num(Number(v)), nombre === 'gsc' ? 'Search Console' : 'DataForSEO (semanal)']}
                    />
                    <Line type="monotone" dataKey="gsc" stroke="#1a5c38" strokeWidth={2} dot={false} connectNulls />
                    <Line type="monotone" dataKey="dataforseo" stroke="#9ca3af" strokeDasharray="4 3" dot={{ r: 2 }} connectNulls />
                  </LineChart>
                </ResponsiveContainer>
              )}
              <p className="text-[11px] text-gray-500 mt-1">Línea verde: Search Console (media del día). Gris discontinua: DataForSEO, posición exacta semanal.</p>
            </div>

            {detalle.paginas.length > 0 && (
              <div>
                <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">Páginas que han salido</p>
                <ul className="flex flex-col gap-1">
                  {detalle.paginas.map(([pag, d]) => (
                    <li key={pag} className="flex justify-between gap-2 text-sm">
                      <span className="truncate text-gray-700">{pag}</span>
                      <span className="shrink-0 text-xs text-gray-500 tabular-nums">
                        {d} {d === 1 ? 'día' : 'días'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </aside>
        )}
      </div>
    </div>
  );
}
