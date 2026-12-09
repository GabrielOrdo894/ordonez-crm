import { useCallback, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Users, TrendingUp, Handshake, Settings, Download } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { TOOLTIP_STYLE } from '../../lib/chartStyles';
import SeoPosicionesPanel from './SeoPosicionesPanel';
import { Select } from '../../components/ui/Select';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { exportarCSV } from '../../lib/exportarCSV';
import { useToast } from '../../hooks/useToast';
import { calcularTotales, formatearPrecio, formatearMiles } from '../finanzas/lineas';
import { ETAPAS_PIPELINE } from '../clientes/types';
import { ETAPAS_FUNNEL_SOLICITUD, ETIQUETA_ETAPA_FUNNEL, contarUnicosEnFunnel, type EtapaFunnel } from '../../lib/funnelTracking';
import { FUENTE_LABEL } from '../solicitudes/types';
import { esVisitaAgendada, type Visita } from '../visitas/types';
import type { Presupuesto } from '../finanzas/presupuestos/types';
import type { Factura } from '../finanzas/facturas/types';
import type { Gasto } from '../finanzas/gastos/types';

type EventoExport = { id: string; created_at: string; etapa: EtapaFunnel; fuente: string | null; solicitud_id: string | null; presupuesto_id: string | null };
type SolicitudExport = {
  id: string;
  nombre: string | null;
  email: string | null;
  telefono: string | null;
  tipo_reforma: string | null;
  idioma: string;
  visita_id: string | null;
  presupuesto_vinculado_id: string | null;
};
type PresupuestoExport = {
  id: string;
  numero: string | null;
  cliente_nombre: string | null;
  cliente_email: string | null;
  estado: string | null;
  pais: string | null;
  idioma: string | null;
  tipo: string;
};
type VisitaExport = { id: string; pais: string | null };

type FunnelEvento = { etapa: EtapaFunnel; solicitud_id: string | null; presupuesto_id: string | null; fuente: string | null };

type NotaAceptado = { visita_id: string; created_at: string };
type ProyectoResumen = { presupuesto_id: string | null; estado: string };

const COLORES_DONUT = ['#1a5c38', '#0f3d24', '#5b8f74', '#94b8a6', '#c8ddd0', '#6b7280', '#9ca3af'];
const COLORES_FUNNEL = ['#1a5c38', '#3d7a5a', '#5f9878', '#94b8a6'];
// Tonos del embudo de ETAPAS_FUNNEL_SOLICITUD (más colores de los que hacen falta, de sobra por si
// el embudo vuelve a crecer — se reciclan por índice, ver COLORES_FUNNEL_SOLICITUDES[i % length]).
const COLORES_FUNNEL_SOLICITUDES = ['#0f3d24', '#1a5c38', '#2e6d49', '#3d7a5a', '#5f9878', '#7dab93', '#c8ddd0'];
const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
const ETAPAS_FUNNEL = [
  { pipeline: 'Visita programada', label: 'Visita agendada' },
  { pipeline: 'Presupuesto enviado', label: 'Presupuesto enviado' },
  { pipeline: 'Presupuesto aceptado', label: 'Presupuesto aceptado' },
  { pipeline: 'Finalizado', label: 'Finalizado' },
];

const PERIODOS = [
  { value: 'mes', label: 'Este mes' },
  { value: 'trimestre', label: 'Este trimestre' },
  { value: 'anio', label: 'Este año' },
  { value: 'personalizado', label: 'Personalizado' },
];

function iso(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function rangoPeriodo(periodo: string, desdeCustom: string, hastaCustom: string) {
  const hoy = new Date();
  if (periodo === 'personalizado') return { desde: desdeCustom, hasta: hastaCustom };
  if (periodo === 'mes') {
    return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: iso(new Date(hoy.getFullYear(), hoy.getMonth() + 1, 0)) };
  }
  if (periodo === 'trimestre') {
    const t = Math.floor(hoy.getMonth() / 3);
    return { desde: iso(new Date(hoy.getFullYear(), t * 3, 1)), hasta: iso(new Date(hoy.getFullYear(), t * 3 + 3, 0)) };
  }
  return { desde: iso(new Date(hoy.getFullYear(), 0, 1)), hasta: iso(new Date(hoy.getFullYear(), 11, 31)) };
}

const anioActual = new Date().getFullYear();

export default function DashboardPage() {
  const toast = useToast();
  const [periodo, setPeriodo] = useState('anio');
  const [desdeCustom, setDesdeCustom] = useState(iso(new Date(anioActual, 0, 1)));
  const [hastaCustom, setHastaCustom] = useState(iso(new Date()));
  const [zona, setZona] = useState('Todas');
  const [mostrarAjustes, setMostrarAjustes] = useState(false);

  const { desde, hasta } = useMemo(() => rangoPeriodo(periodo, desdeCustom, hastaCustom), [periodo, desdeCustom, hastaCustom]);

  const { data: visitas } = useQuery({
    queryKey: ['visitas'],
    queryFn: async () => {
      const { data, error } = await supabase.from('visitas').select('*').is('eliminado_en', null);
      if (error) throw error;
      return data as Visita[];
    },
  });

  const { data: presupuestos } = useQuery({
    queryKey: ['presupuestos'],
    queryFn: async () => {
      const { data, error } = await supabase.from('presupuestos').select('*').is('eliminado_en', null);
      if (error) throw error;
      return data as Presupuesto[];
    },
  });

  const { data: facturas } = useQuery({
    queryKey: ['facturas'],
    queryFn: async () => {
      const { data, error } = await supabase.from('facturas').select('*').is('eliminado_en', null);
      if (error) throw error;
      return data as Factura[];
    },
  });

  // Ingresos por período = pagos reales (pagos_factura), no facturas.fecha_pago/monto_pagado —
  // mismo bug ya corregido en ResultadoPage/DashboardContablePage/LibroIngresosPage/
  // DashboardGeneralPage/InicioPage (2026-09-08) — "Comparativa anual" se había quedado fuera de
  // esa migración, corregido 2026-09-21.
  const { data: pagosComparativa } = useQuery({
    queryKey: ['pagos_factura', 'dashboard-marketing'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos_factura')
        .select('fecha, monto, facturas!inner(pais, visita_id, eliminado_en, estructura_anterior)')
        .is('anulado_en', null)
        .is('facturas.eliminado_en', null)
        .eq('facturas.estructura_anterior', false);
      if (error) throw error;
      return data as unknown as { fecha: string; monto: number; facturas: { pais: string | null; visita_id: string | null } }[];
    },
  });

  const { data: gastos } = useQuery({
    queryKey: ['gastos'],
    queryFn: async () => {
      const { data, error } = await supabase.from('gastos').select('*');
      if (error) throw error;
      return data as Gasto[];
    },
  });

  const { data: notasAceptado } = useQuery({
    queryKey: ['notas_cliente', 'aceptados'],
    queryFn: async () => {
      const { data, error } = await supabase.from('notas_cliente').select('visita_id, created_at').ilike('texto', '%marcado como Aceptado%');
      if (error) throw error;
      return data as NotaAceptado[];
    },
  });

  // queryKey propia: ['proyectos', 'todos'] la usan Pipeline y Planning con select('*') — con solo 2
  // columnas aquí, entrar en Planning después del Dashboard rompía la pantalla (auditoría 2026-09-26).
  const { data: proyectos } = useQuery({
    queryKey: ['proyectos', 'resumen-dashboard'],
    queryFn: async () => {
      const { data, error } = await supabase.from('proyectos').select('presupuesto_id, estado');
      if (error) throw error;
      return data as ProyectoResumen[];
    },
  });

  const { data: funnelEventos } = useQuery({
    queryKey: ['funnel_eventos', desde, hasta],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('funnel_eventos')
        .select('etapa, solicitud_id, presupuesto_id, fuente')
        .gte('created_at', `${desde}T00:00:00`)
        .lte('created_at', `${hasta}T23:59:59`);
      if (error) throw error;
      return data as FunnelEvento[];
    },
  });

  const zonasDisponibles = useMemo(() => {
    const set = new Set((visitas ?? []).map((v) => v.zona).filter((z): z is string => !!z));
    return ['Todas', 'España', 'Francia', ...Array.from(set).sort()];
  }, [visitas]);

  const visitaPorId = useMemo(() => {
    const map = new Map<string, Visita>();
    for (const v of visitas ?? []) map.set(v.id, v);
    return map;
  }, [visitas]);

  const coincideZonaRegistro = useCallback(
    (pais: string | null, visitaId: string | null) => {
      if (zona === 'Todas') return true;
      if (zona === 'España' || zona === 'Francia') return pais === zona;
      const zonaVisita = visitaId ? (visitaPorId.get(visitaId)?.zona ?? null) : null;
      return zonaVisita === zona;
    },
    [zona, visitaPorId],
  );

  const visitasFiltradas = useMemo(() => {
    return (visitas ?? []).filter((v) => {
      if (v.fecha_visita && (v.fecha_visita < desde || v.fecha_visita > hasta)) return false;
      if (zona === 'España' || zona === 'Francia') return v.pais === zona;
      if (zona !== 'Todas') return v.zona === zona;
      return true;
    });
  }, [visitas, desde, hasta, zona]);

  const facturasFiltradas = useMemo(() => {
    return (facturas ?? []).filter((f) => {
      // estructura_anterior = cobro de la estructura autónoma anterior a la EURL, no ingreso
      // real — corregido 2026-09-21 (inflaba "Facturación por zona" y "Comparativa anual").
      if (f.estructura_anterior) return false;
      if (!f.fecha_factura || f.fecha_factura < desde || f.fecha_factura > hasta) return false;
      return coincideZonaRegistro(f.pais, f.visita_id);
    });
  }, [facturas, desde, hasta, coincideZonaRegistro]);

  const gastosFiltrados = useMemo(() => {
    return (gastos ?? []).filter((g) => {
      // Un gasto pendiente de revisar todavía no es un gasto real (auditoría 2026-09-29).
      if (g.estado_gasto === 'pendiente') return false;
      if (!g.fecha || g.fecha < desde || g.fecha > hasta) return false;
      return coincideZonaRegistro(g.pais, g.visita_id);
    });
  }, [gastos, desde, hasta, coincideZonaRegistro]);

  // 1. Origen de clientes
  const origenClientes = useMemo(() => {
    const conteo = new Map<string, number>();
    for (const v of visitasFiltradas) {
      const key = v.contacto ?? 'Otro';
      conteo.set(key, (conteo.get(key) ?? 0) + 1);
    }
    return Array.from(conteo.entries()).map(([nombre, valor]) => ({ nombre, valor }));
  }, [visitasFiltradas]);

  // 2. Tasa de conversión (funnel)
  const funnel = useMemo(() => {
    const etapas = ETAPAS_PIPELINE as readonly string[];
    const base = ETAPAS_FUNNEL.map(({ pipeline, label }) => {
      const idxEtapa = etapas.indexOf(pipeline);
      // pipeline_etapa_maxima (no estado_pipeline) — así un lead marcado "Perdido" sigue contando
      // en las etapas que de verdad alcanzó antes de perderse, en vez de desaparecer del funnel.
      const count = visitasFiltradas.filter((v) => {
        if (!esVisitaAgendada(v)) return false;
        if (pipeline === 'Visita programada') return true;
        return etapas.indexOf(v.pipeline_etapa_maxima ?? v.estado_pipeline) >= idxEtapa;
      }).length;
      return { etapa: label, count };
    });
    const total = base[0]?.count ?? 0;
    return base.map((f) => ({ ...f, pct: total > 0 ? Math.round((f.count / total) * 100) : 0 }));
  }, [visitasFiltradas]);

  // Presupuestos orientativos — se excluyen de las etapas del embudo relacionadas con
  // presupuestos (no son ingreso real todavía, mismo criterio que el KPI "Aceptados" de
  // PresupuestosPage.tsx), ver contarUnicosEnFunnel.
  const presupuestosOrientativoIds = useMemo(
    () => new Set((presupuestos ?? []).filter((p) => p.tipo === 'orientativo').map((p) => p.id)),
    [presupuestos],
  );

  // 2b. Embudo de solicitudes entrantes → firma (independiente del funnel de visitas de arriba:
  // este mide desde el primer contacto, antes incluso de agendar una visita)
  const funnelSolicitudes = useMemo(() => {
    const eventos = funnelEventos ?? [];
    const total = contarUnicosEnFunnel(eventos, ETAPAS_FUNNEL_SOLICITUD[0]);
    return ETAPAS_FUNNEL_SOLICITUD.map((etapa) => {
      const count = contarUnicosEnFunnel(eventos, etapa, presupuestosOrientativoIds);
      return { etapa: ETIQUETA_ETAPA_FUNNEL[etapa], count, pct: total > 0 ? Math.round((count / total) * 100) : 0 };
    });
  }, [funnelEventos, presupuestosOrientativoIds]);

  // Conversión a firma desglosada por fuente — cruza la entrada de cada solicitud con si el
  // presupuesto al que quedó vinculada acabó firmado, para ver qué canal convierte mejor.
  const conversionPorFuente = useMemo(() => {
    const eventos = funnelEventos ?? [];
    const presupuestoDeSolicitud = new Map<string, string>();
    for (const e of eventos) {
      if (e.etapa === 'solicitud_vinculada_presupuesto' && e.solicitud_id && e.presupuesto_id) {
        presupuestoDeSolicitud.set(e.solicitud_id, e.presupuesto_id);
      }
    }
    // 'presupuesto_aceptado' (no 'presupuesto_firmado') — desde el rediseño del embudo 2026-09-16,
    // ETAPAS_FUNNEL_SOLICITUD ya no registra 'presupuesto_firmado' en ningún sitio (sustituido por
    // 'presupuesto_aceptado', ver comentario grande en funnelTracking.ts: "el cliente ya decidió
    // que sí en cuanto acepta"). Esta tabla se quedó leyendo la etapa muerta y marcaba 0% de
    // conversión aunque sí se estuvieran aceptando/firmando presupuestos de verdad (bug real,
    // corregido 2026-09-21).
    const presupuestosFirmados = new Set(
      eventos.filter((e) => e.etapa === 'presupuesto_aceptado' && e.presupuesto_id).map((e) => e.presupuesto_id),
    );

    const porFuente = new Map<string, { entradas: number; firmadas: number }>();
    for (const e of eventos) {
      if (e.etapa !== 'solicitud_entrada' || !e.solicitud_id) continue;
      const clave = e.fuente ?? 'desconocida';
      const actual = porFuente.get(clave) ?? { entradas: 0, firmadas: 0 };
      actual.entradas++;
      const presupuestoId = presupuestoDeSolicitud.get(e.solicitud_id);
      if (presupuestoId && presupuestosFirmados.has(presupuestoId)) actual.firmadas++;
      porFuente.set(clave, actual);
    }
    return Array.from(porFuente.entries())
      .map(([fuente, v]) => ({
        fuente: FUENTE_LABEL[fuente] ?? fuente,
        ...v,
        pct: v.entradas > 0 ? Math.round((v.firmadas / v.entradas) * 100) : 0,
      }))
      .sort((a, b) => b.entradas - a.entradas);
  }, [funnelEventos]);

  // KPIs de cabecera — resumen de un vistazo antes de entrar en los gráficos de detalle de abajo.
  const kpisCabecera = useMemo(() => {
    const primero = funnel[0]?.count ?? 0;
    const ultimo = funnel[funnel.length - 1]?.count ?? 0;
    const conversionVisitas = primero > 0 ? Math.round((ultimo / primero) * 100) : null;

    const primeroSolicitud = funnelSolicitudes[0]?.count ?? 0;
    const ultimoSolicitud = funnelSolicitudes[funnelSolicitudes.length - 1]?.count ?? 0;
    const conversionSolicitudes = primeroSolicitud > 0 ? Math.round((ultimoSolicitud / primeroSolicitud) * 100) : null;

    return { visitas: visitasFiltradas.length, conversionVisitas, conversionSolicitudes };
  }, [visitasFiltradas, funnel, funnelSolicitudes]);

  // 3. Facturación por zona
  const facturacionPorZona = useMemo(() => {
    const map = new Map<string, { total: number; obras: Set<string> }>();
    for (const f of facturasFiltradas) {
      const z = (f.visita_id ? visitaPorId.get(f.visita_id)?.zona : null) ?? 'Sin zona';
      const actual = map.get(z) ?? { total: 0, obras: new Set<string>() };
      // Sin IVA, como el resto del Dashboard (auditoría 2026-10-01).
      actual.total += calcularTotales(f.lineas).totalSinIva;
      if (f.visita_id) actual.obras.add(f.visita_id);
      map.set(z, actual);
    }
    return Array.from(map.entries())
      .map(([zonaNombre, v]) => ({ zona: zonaNombre, total: v.total, obras: v.obras.size }))
      .sort((a, b) => b.total - a.total);
  }, [facturasFiltradas, visitaPorId]);

  // 4. Tipo de obra más rentable — por lo FACTURADO sin IVA en el período (no por el total de los
  // presupuestos aceptados, que sumaba obras sin facturar y el IVA: +33.209 € en septiembre,
  // auditoría 2026-09-29). La visita de una factura sin visita_id se toma de su presupuesto.
  const rentabilidadPorTipo = useMemo(() => {
    const visitaDePresupuesto = new Map((presupuestos ?? []).map((p) => [p.id, p.visita_id]));
    const map = new Map<string, { facturado: number; obras: Set<string> }>();
    for (const f of facturasFiltradas) {
      const visitaId = f.visita_id ?? (f.presupuesto_id ? visitaDePresupuesto.get(f.presupuesto_id) : null);
      if (!visitaId) continue;
      const tipo = visitaPorId.get(visitaId)?.tipo ?? 'Otro';
      const actual = map.get(tipo) ?? { facturado: 0, obras: new Set<string>() };
      actual.facturado += calcularTotales(f.lineas).totalSinIva;
      actual.obras.add(visitaId);
      map.set(tipo, actual);
    }
    return Array.from(map.entries())
      .map(([tipo, v]) => {
        const gastosTipo = gastosFiltrados
          .filter((g) => g.visita_id && v.obras.has(g.visita_id))
          .reduce((s, g) => s + (g.importe_base ?? 0), 0);
        const nObras = v.obras.size;
        return {
          tipo,
          nObras,
          facturacionMedia: nObras > 0 ? v.facturado / nObras : 0,
          margenMedio: nObras > 0 ? (v.facturado - gastosTipo) / nObras : 0,
        };
      })
      .sort((a, b) => b.margenMedio - a.margenMedio);
  }, [facturasFiltradas, gastosFiltrados, visitaPorId, presupuestos]);

  // 5. Tiempo medio de cierre
  const tiempoCierre = useMemo(() => {
    const idsFiltrados = new Set(visitasFiltradas.map((v) => v.id));
    const registros = (notasAceptado ?? [])
      .filter((n) => idsFiltrados.has(n.visita_id))
      .map((n) => {
        const v = visitaPorId.get(n.visita_id);
        if (!v || !v.fecha_visita) return null;
        const dias = Math.round((new Date(n.created_at).getTime() - new Date(`${v.fecha_visita}T00:00:00`).getTime()) / 86_400_000);
        return dias >= 0 ? { tipo: v.tipo ?? 'Otro', dias } : null;
      })
      .filter((r): r is { tipo: string; dias: number } => r !== null);

    const media = registros.length > 0 ? registros.reduce((s, r) => s + r.dias, 0) / registros.length : null;

    const porTipo = new Map<string, number[]>();
    for (const r of registros) porTipo.set(r.tipo, [...(porTipo.get(r.tipo) ?? []), r.dias]);

    return {
      media,
      n: registros.length,
      porTipo: Array.from(porTipo.entries()).map(([tipo, dias]) => ({
        tipo,
        media: dias.reduce((s, d) => s + d, 0) / dias.length,
      })),
    };
  }, [notasAceptado, visitaPorId, visitasFiltradas]);

  // 6. Previsión de tesorería
  const tesoreria = useMemo(() => {
    // estructura_anterior excluido — corregido 2026-09-21, mismo motivo que facturasFiltradas.
    const facturasZona = (facturas ?? []).filter((f) => !f.estructura_anterior && coincideZonaRegistro(f.pais, f.visita_id));
    const presupuestosZona = (presupuestos ?? []).filter((p) => coincideZonaRegistro(p.pais, p.visita_id));

    const pendienteCobro = facturasZona
      .filter((f) => f.estado_cobro !== 'Cobrada' && f.tipo !== 'rectificativa')
      .reduce((s, f) => s + (calcularTotales(f.lineas).totalConIva - (f.monto_pagado ?? 0)), 0);

    const idsPresupuestoEnCurso = new Set((proyectos ?? []).filter((p) => p.estado === 'En curso').map((p) => p.presupuesto_id));
    // Solo lo que queda por facturar de cada obra en curso: lo ya facturado (acomptes incluidos, y
    // también los de la etapa anterior) ya está en pendienteCobro o cobrado — antes se sumaba el
    // presupuesto entero y se contaba dos veces (auditoría 2026-09-29).
    const facturadoPorPresupuesto = new Map<string, number>();
    for (const f of facturas ?? []) {
      if (!f.presupuesto_id) continue;
      facturadoPorPresupuesto.set(f.presupuesto_id, (facturadoPorPresupuesto.get(f.presupuesto_id) ?? 0) + calcularTotales(f.lineas).totalConIva);
    }
    const obrasEnCurso = presupuestosZona
      .filter((p) => idsPresupuestoEnCurso.has(p.id))
      .reduce((s, p) => s + Math.max(0, calcularTotales(p.lineas).totalConIva - (facturadoPorPresupuesto.get(p.id) ?? 0)), 0);

    const hayVencidas = facturasZona.some((f) => f.estado_cobro === 'Vencida');

    return { pendienteCobro, obrasEnCurso, total: pendienteCobro + obrasEnCurso, hayVencidas };
  }, [facturas, presupuestos, proyectos, coincideZonaRegistro]);

  // 7. Comparativa anual — por fecha real de PAGO (pagos_factura), no de emisión/último pago
  // tecleado, ver comentario de pagosComparativa arriba.
  const comparativaAnual = useMemo(() => {
    const porMes = (anio: number) => {
      const meses = Array(12).fill(0);
      for (const p of pagosComparativa ?? []) {
        if (!coincideZonaRegistro(p.facturas.pais, p.facturas.visita_id)) continue;
        const d = new Date(`${p.fecha}T00:00:00`);
        if (d.getFullYear() === anio) meses[d.getMonth()] += p.monto;
      }
      return meses;
    };
    const esteAnio = porMes(anioActual);
    const anioAnterior = porMes(anioActual - 1);
    return MESES.map((mes, i) => ({
      mes,
      [String(anioActual)]: Math.round(esteAnio[i] * 100) / 100,
      [String(anioActual - 1)]: Math.round(anioAnterior[i] * 100) / 100,
    }));
  }, [pagosComparativa, coincideZonaRegistro]);

  // 8. Visitas conseguidas por semana
  const visitasPorSemana = useMemo(() => {
    const coincideZonaVisita = (v: Visita) => {
      if (zona === 'Todas') return true;
      if (zona === 'España' || zona === 'Francia') return v.pais === zona;
      return v.zona === zona;
    };

    const lunesActual = new Date();
    lunesActual.setDate(lunesActual.getDate() - ((lunesActual.getDay() + 6) % 7));
    lunesActual.setHours(0, 0, 0, 0);

    const semanas = Array.from({ length: 12 }, (_, i) => {
      const inicio = new Date(lunesActual);
      inicio.setDate(lunesActual.getDate() - (11 - i) * 7);
      const fin = new Date(inicio);
      fin.setDate(inicio.getDate() + 6);
      return { inicio, fin, etiqueta: `${inicio.getDate()}/${inicio.getMonth() + 1}` };
    });

    return semanas.map(({ inicio, fin, etiqueta }) => {
      const inicioISO = iso(inicio);
      const finISO = iso(fin);
      const count = (visitas ?? []).filter(
        (v) => v.fecha_visita && v.fecha_visita >= inicioISO && v.fecha_visita <= finISO && coincideZonaVisita(v),
      ).length;
      return { semana: etiqueta, visitas: count };
    });
  }, [visitas, zona]);

  // Registro completo del embudo para análisis anual — a petición de Gabriel (2026-08-26): un
  // volcado con TODO lo almacenado en funnel_eventos (id único, fecha y hora exactas, cada acción
  // del recorrido solicitud→firma), enriquecido con idioma/país y con las duraciones solicitud→
  // visita agendada / solicitud→presupuesto (normal u orientativo) enviado. Ignora a propósito el
  // período y la zona seleccionados arriba — es un histórico completo, pensado para exportarse una
  // vez al año, no para el filtro del día a día.
  const exportarRegistroCompleto = useMutation({
    mutationFn: async () => {
      const [
        { data: eventos, error: errorEventos },
        { data: solicitudes, error: errorSolicitudes },
        { data: presupuestos, error: errorPresupuestos },
        { data: visitas, error: errorVisitas },
      ] = await Promise.all([
        supabase
          .from('funnel_eventos')
          .select('id, created_at, etapa, fuente, solicitud_id, presupuesto_id')
          .order('created_at', { ascending: true }),
        supabase.from('solicitudes').select('id, nombre, email, telefono, tipo_reforma, idioma, visita_id, presupuesto_vinculado_id'),
        // presupuestos sí filtra papelera (a diferencia de solicitudes/visitas arriba, que se dejan
        // como histórico completo a propósito): lleva cliente_nombre/cliente_email reales, y un
        // presupuesto ya purgado por RGPD no debe reaparecer con esos datos en este volcado anual
        // (bug real corregido 2026-08-31).
        supabase.from('presupuestos').select('id, numero, cliente_nombre, cliente_email, estado, pais, idioma, tipo').is('eliminado_en', null),
        supabase.from('visitas').select('id, pais'),
      ]);
      if (errorEventos) throw errorEventos;
      if (errorSolicitudes) throw errorSolicitudes;
      if (errorPresupuestos) throw errorPresupuestos;
      if (errorVisitas) throw errorVisitas;
      return {
        eventos: (eventos ?? []) as EventoExport[],
        solicitudes: (solicitudes ?? []) as SolicitudExport[],
        presupuestos: (presupuestos ?? []) as PresupuestoExport[],
        visitas: (visitas ?? []) as VisitaExport[],
      };
    },
    onSuccess: ({ eventos, solicitudes, presupuestos, visitas }) => {
      if (eventos.length === 0) {
        toast.error('No hay eventos registrados todavía');
        return;
      }

      const solicitudPorId = new Map(solicitudes.map((s) => [s.id, s]));
      const presupuestoPorId = new Map(presupuestos.map((p) => [p.id, p]));
      const paisDeVisita = new Map(visitas.map((v) => [v.id, v.pais]));
      // Para filas cuyo evento solo trae presupuesto_id (aceptado/firmado/rechazado/obra/factura) —
      // hay que remontar a la solicitud de origen para poder rellenar idioma/país/duraciones igual.
      const solicitudPorPresupuesto = new Map<string, string>();
      for (const s of solicitudes) if (s.presupuesto_vinculado_id) solicitudPorPresupuesto.set(s.presupuesto_vinculado_id, s.id);

      const entradaPorSolicitud = new Map<string, string>();
      const visitaAgendadaPorSolicitud = new Map<string, string>();
      const enviadoPorPresupuesto = new Map<string, string>();
      for (const e of eventos) {
        if (e.etapa === 'solicitud_entrada' && e.solicitud_id) entradaPorSolicitud.set(e.solicitud_id, e.created_at);
        if (e.etapa === 'visita_agendada' && e.solicitud_id) visitaAgendadaPorSolicitud.set(e.solicitud_id, e.created_at);
        if (e.etapa === 'presupuesto_enviado' && e.presupuesto_id) enviadoPorPresupuesto.set(e.presupuesto_id, e.created_at);
      }

      const diasEntre = (desde: string | null, hasta: string | null) => {
        if (!desde || !hasta) return '';
        const dias = (new Date(hasta).getTime() - new Date(desde).getTime()) / 86_400_000;
        return dias >= 0 ? Math.round(dias * 10) / 10 : '';
      };

      const filas = eventos.map((e) => {
        const solicitudId = e.solicitud_id ?? (e.presupuesto_id ? solicitudPorPresupuesto.get(e.presupuesto_id) : undefined) ?? null;
        const s = solicitudId ? solicitudPorId.get(solicitudId) : null;
        const p = e.presupuesto_id ? presupuestoPorId.get(e.presupuesto_id) : null;
        const presupuestoVinculado = s?.presupuesto_vinculado_id ? presupuestoPorId.get(s.presupuesto_vinculado_id) : null;
        const t0 = solicitudId ? (entradaPorSolicitud.get(solicitudId) ?? null) : null;
        const tVisita = solicitudId ? (visitaAgendadaPorSolicitud.get(solicitudId) ?? null) : null;
        const tPresupuesto = presupuestoVinculado ? (enviadoPorPresupuesto.get(presupuestoVinculado.id) ?? null) : null;
        const pais = (s?.visita_id && paisDeVisita.get(s.visita_id)) || presupuestoVinculado?.pais || p?.pais || '';
        const idioma = s?.idioma || p?.idioma || presupuestoVinculado?.idioma || '';

        const d = new Date(e.created_at);
        return {
          id: e.id,
          fecha: d.toLocaleDateString('es', { day: '2-digit', month: '2-digit', year: 'numeric' }),
          hora: d.toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' }),
          etapa_label: ETIQUETA_ETAPA_FUNNEL[e.etapa] ?? e.etapa,
          etapa: e.etapa,
          fuente: e.fuente ?? '',
          idioma,
          pais,
          solicitud_id: e.solicitud_id ?? '',
          solicitud_nombre: s?.nombre ?? '',
          solicitud_email: s?.email ?? '',
          solicitud_telefono: s?.telefono ?? '',
          solicitud_tipo_reforma: s?.tipo_reforma ?? '',
          dias_solicitud_a_visita: diasEntre(t0, tVisita),
          dias_solicitud_a_presupuesto: diasEntre(t0, tPresupuesto),
          tipo_presupuesto_vinculado: presupuestoVinculado?.tipo ?? '',
          presupuesto_id: e.presupuesto_id ?? '',
          presupuesto_numero: p?.numero ?? '',
          presupuesto_cliente: p?.cliente_nombre ?? '',
          presupuesto_email: p?.cliente_email ?? '',
          presupuesto_estado: p?.estado ?? '',
        };
      });
      exportarCSV(
        `embudo-completo-${iso(new Date())}.csv`,
        [
          { key: 'id', label: 'ID evento' },
          { key: 'fecha', label: 'Fecha' },
          { key: 'hora', label: 'Hora' },
          { key: 'etapa_label', label: 'Etapa' },
          { key: 'etapa', label: 'Etapa (clave)' },
          { key: 'fuente', label: 'Fuente' },
          { key: 'idioma', label: 'Idioma (ES/FR)' },
          { key: 'pais', label: 'País' },
          { key: 'solicitud_id', label: 'ID solicitud' },
          { key: 'solicitud_nombre', label: 'Nombre (solicitud)' },
          { key: 'solicitud_email', label: 'Email (solicitud)' },
          { key: 'solicitud_telefono', label: 'Teléfono (solicitud)' },
          { key: 'solicitud_tipo_reforma', label: 'Tipo de reforma' },
          { key: 'dias_solicitud_a_visita', label: 'Días solicitud→visita agendada' },
          { key: 'dias_solicitud_a_presupuesto', label: 'Días solicitud→presupuesto enviado' },
          { key: 'tipo_presupuesto_vinculado', label: 'Tipo de presupuesto (normal/orientativo)' },
          { key: 'presupuesto_id', label: 'ID presupuesto' },
          { key: 'presupuesto_numero', label: 'Nº presupuesto' },
          { key: 'presupuesto_cliente', label: 'Cliente (presupuesto)' },
          { key: 'presupuesto_email', label: 'Email (presupuesto)' },
          { key: 'presupuesto_estado', label: 'Estado presupuesto' },
        ],
        filas,
      );
      toast.success(`${filas.length} evento(s) exportado(s)`);
    },
    onError: (error) => toast.error(error.message),
  });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-end justify-between gap-2 flex-wrap">
        <div className="flex items-end gap-2 flex-wrap">
          <Select label="Período" options={PERIODOS} value={periodo} onChange={(e) => setPeriodo(e.target.value)} className="w-44" />
          {periodo === 'personalizado' && (
            <>
              <Input label="Desde" type="date" value={desdeCustom} onChange={(e) => setDesdeCustom(e.target.value)} className="w-40" />
              <Input label="Hasta" type="date" value={hastaCustom} onChange={(e) => setHastaCustom(e.target.value)} className="w-40" />
            </>
          )}
          <Select
            label="Zona"
            options={zonasDisponibles.map((z) => ({ value: z, label: z }))}
            value={zona}
            onChange={(e) => setZona(e.target.value)}
            className="w-48"
          />
        </div>
        <Button variant="secondary" onClick={() => setMostrarAjustes((v) => !v)}>
          <span className="flex items-center gap-1.5">
            <Settings size={14} />
            Ajustes
          </span>
        </Button>
      </div>

      {mostrarAjustes && (
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Ajustes · Exportar datos
          </p>
          <div className="flex items-center gap-3 flex-wrap">
            <Button onClick={() => exportarRegistroCompleto.mutate()} disabled={exportarRegistroCompleto.isPending}>
              <span className="flex items-center gap-1.5">
                <Download size={14} />
                {exportarRegistroCompleto.isPending ? 'Generando…' : 'Exportar registro completo del embudo (CSV)'}
              </span>
            </Button>
            <p className="text-xs text-gray-400 max-w-md">
              Descarga en una sola tabla cada acción registrada del embudo de conversión desde que arrancó el
              tracking (11/08/2026): fecha y hora exactas, ID único por evento, etapa, fuente, idioma y país del
              contacto, días desde la solicitud hasta la visita agendada y hasta el presupuesto (normal u
              orientativo) enviado, y los datos de la solicitud/presupuesto asociados. Incluye todo el histórico,
              independiente del período y la zona seleccionados arriba — pensado para analizar el año completo.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2 flex items-center gap-1.5">
            <Users size={13} className="text-brand" /> Visitas del período
          </p>
          <p className="text-2xl font-semibold text-gray-900">{kpisCabecera.visitas}</p>
        </div>
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2 flex items-center gap-1.5">
            <TrendingUp size={13} className="text-brand" /> Conversión visita → finalizado
          </p>
          <p className="text-2xl font-semibold text-brand">
            {kpisCabecera.conversionVisitas != null ? `${kpisCabecera.conversionVisitas}%` : '—'}
          </p>
        </div>
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2 flex items-center gap-1.5">
            <Handshake size={13} className="text-brand" /> Conversión solicitud → firma
          </p>
          <p className="text-2xl font-semibold text-brand">
            {kpisCabecera.conversionSolicitudes != null ? `${kpisCabecera.conversionSolicitudes}%` : '—'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Origen de clientes
          </p>
          {origenClientes.length === 0 ? (
            <p className="text-sm text-gray-400 py-10 text-center">Sin datos en este período</p>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <PieChart>
                <Pie data={origenClientes} dataKey="valor" nameKey="nombre" innerRadius={45} outerRadius={80} paddingAngle={2}>
                  {origenClientes.map((_, i) => (
                    <Cell key={i} fill={COLORES_DONUT[i % COLORES_DONUT.length]} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Tasa de conversión
          </p>
          {funnel[0].count === 0 ? (
            <p className="text-sm text-gray-400 py-10 text-center">Sin datos en este período</p>
          ) : (
            <>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={funnel} layout="vertical" margin={{ left: 0, right: 30 }}>
                  <XAxis type="number" hide />
                  <YAxis
                    type="category"
                    dataKey="etapa"
                    width={140}
                    tick={{ fontSize: 11, fill: '#374151' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="count" radius={[0, 2, 2, 0]}>
                    <LabelList position="right" dataKey="count" fill="#374151" fontSize={11} fontWeight={600} />
                    <LabelList
                      position="center"
                      dataKey="pct"
                      fill="#fff"
                      fontSize={11}
                      fontWeight={600}
                      formatter={(v) => `${v}%`}
                    />
                    {funnel.map((_, i) => (
                      <Cell key={i} fill={COLORES_FUNNEL[i % COLORES_FUNNEL.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
              <div className="flex items-center justify-center gap-4 mt-1">
                {funnel.slice(1).map((f, i) => {
                  const anterior = funnel[i].count;
                  const pct = anterior > 0 ? Math.round((f.count / anterior) * 100) : 0;
                  return (
                    <span key={f.etapa} className="text-xs text-gray-500">
                      → <span className="font-semibold text-gray-800">{pct}%</span>
                    </span>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </div>

      <SeoPosicionesPanel />

      <div className="bg-surface border border-gray-200 rounded-sm p-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
          Embudo de solicitudes entrantes → firma
        </p>
        <p className="text-xs text-gray-400 -mt-2 mb-3">
          Desde que entra el primer mensaje del cliente (Solicitudes) hasta que firma — mide el mismo período
          seleccionado arriba, independiente del embudo de visitas. Este tracking fino arrancó el
          11/08/2026 — un período que empiece antes de esa fecha no tendrá eventos previos.
        </p>
        {funnelSolicitudes[0].count === 0 ? (
          <p className="text-sm text-gray-400 py-10 text-center">Sin solicitudes registradas en este período</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={funnelSolicitudes} layout="vertical" margin={{ left: 0, right: 30 }}>
                <XAxis type="number" hide />
                <YAxis
                  type="category"
                  dataKey="etapa"
                  width={140}
                  tick={{ fontSize: 11, fill: '#374151' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="count" radius={[0, 2, 2, 0]}>
                  <LabelList position="right" dataKey="count" fill="#374151" fontSize={11} fontWeight={600} />
                  <LabelList
                    position="center"
                    dataKey="pct"
                    fill="#fff"
                    fontSize={11}
                    fontWeight={600}
                    formatter={(v) => `${v}%`}
                  />
                  {funnelSolicitudes.map((_, i) => (
                    <Cell key={i} fill={COLORES_FUNNEL_SOLICITUDES[i % COLORES_FUNNEL_SOLICITUDES.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div>
              <p className="text-xs text-gray-400 uppercase tracking-wide font-semibold mb-2">Conversión a firma por fuente</p>
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="text-xs text-gray-400">
                    <th className="text-left py-1 font-medium">Fuente</th>
                    <th className="text-right py-1 font-medium">Entradas</th>
                    <th className="text-right py-1 font-medium">Firmadas</th>
                    <th className="text-right py-1 font-medium">%</th>
                  </tr>
                </thead>
                <tbody>
                  {conversionPorFuente.map((f) => (
                    <tr key={f.fuente} className="border-t border-gray-100">
                      <td className="py-1.5 text-gray-900">{f.fuente}</td>
                      <td className="py-1.5 text-right text-gray-600">{f.entradas}</td>
                      <td className="py-1.5 text-right text-gray-600">{f.firmadas}</td>
                      <td className="py-1.5 text-right font-medium text-brand">{f.pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Facturación por zona (sin IVA)
          </p>
          {facturacionPorZona.length === 0 ? (
            <p className="text-sm text-gray-400 py-10 text-center">Sin datos en este período</p>
          ) : (
            <ResponsiveContainer width="100%" height={Math.max(160, facturacionPorZona.length * 34)}>
              <BarChart data={facturacionPorZona} layout="vertical" margin={{ left: 10 }}>
                <XAxis type="number" tick={{ fontSize: 11, fill: '#6b7280' }} tickFormatter={formatearMiles} />
                <YAxis type="category" dataKey="zona" width={110} tick={{ fontSize: 11, fill: '#374151' }} />
                <Tooltip formatter={(valor: unknown) => `${formatearPrecio(Number(valor))}`} contentStyle={TOOLTIP_STYLE} />
                <Bar dataKey="total" name="Facturado" fill="#1a5c38" radius={[0, 2, 2, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Tipo de obra más rentable
          </p>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-xs text-gray-400">
                <th className="text-left py-1 font-medium">Tipo</th>
                <th className="text-right py-1 font-medium">Nº obras</th>
                <th className="text-right py-1 font-medium">Facturado medio (sin IVA)</th>
                <th className="text-right py-1 font-medium">Margen medio</th>
              </tr>
            </thead>
            <tbody>
              {rentabilidadPorTipo.length === 0 && (
                <tr>
                  <td colSpan={4} className="text-center text-sm text-gray-400 py-6">
                    Sin presupuestos aceptados en este período
                  </td>
                </tr>
              )}
              {rentabilidadPorTipo.map((r) => (
                <tr key={r.tipo} className="border-t border-gray-100">
                  <td className="py-1.5 text-gray-900">{r.tipo}</td>
                  <td className="py-1.5 text-right text-gray-600">{r.nObras}</td>
                  <td className="py-1.5 text-right text-gray-600">{formatearPrecio(r.facturacionMedia)}</td>
                  <td className={`py-1.5 text-right font-medium ${r.margenMedio >= 0 ? 'text-brand' : 'text-red-600'}`}>
                    {formatearPrecio(r.margenMedio)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-surface border border-gray-200 rounded-sm p-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Tiempo medio de cierre
          </p>
          {tiempoCierre.media == null ? (
            <p className="text-sm text-gray-400 py-6 text-center">Sin presupuestos aceptados registrados todavía</p>
          ) : (
            <>
              <p className="text-2xl font-semibold text-gray-900">
                {tiempoCierre.media.toFixed(1)} <span className="text-sm font-normal text-gray-500">días de media</span>
              </p>
              <p className="text-xs text-gray-400 mb-3">basado en {tiempoCierre.n} presupuesto(s) aceptado(s)</p>
              <div className="flex flex-col gap-1">
                {tiempoCierre.porTipo.map((t) => (
                  <div key={t.tipo} className="flex justify-between text-xs">
                    <span className="text-gray-600">{t.tipo}</span>
                    <span className="text-gray-800 font-medium">{t.media.toFixed(1)} días</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className={`border rounded-sm p-4 ${tesoreria.hayVencidas ? 'bg-amber-50 border-amber-200' : 'bg-surface border-gray-200'}`}>
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
            Previsión de tesorería · próximo mes
          </p>
          <p className="text-2xl font-semibold text-gray-900 mb-2">{formatearPrecio(tesoreria.total)}</p>
          <div className="flex flex-col gap-1 text-xs text-gray-600">
            <div className="flex justify-between">
              <span>Facturas pendientes de cobro</span>
              <span>{formatearPrecio(tesoreria.pendienteCobro)}</span>
            </div>
            <div className="flex justify-between">
              <span>Obras en curso (pendiente de facturar)</span>
              <span>{formatearPrecio(tesoreria.obrasEnCurso)}</span>
            </div>
          </div>
          {tesoreria.hayVencidas && <p className="text-xs text-amber-700 font-medium mt-2">Hay facturas vencidas pendientes de cobro</p>}
        </div>
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm p-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
          Comparativa anual · {anioActual - 1} vs {anioActual}
        </p>
        <ResponsiveContainer width="100%" height={260}>
          <BarChart data={comparativaAnual}>
            <CartesianGrid stroke="#e5e7eb" vertical={false} />
            <XAxis dataKey="mes" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={{ stroke: '#e5e7eb' }} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} width={55} tickFormatter={formatearMiles} />
            <Tooltip formatter={(valor: unknown) => `${formatearPrecio(Number(valor))}`} contentStyle={TOOLTIP_STYLE} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Bar dataKey={String(anioActual - 1)} name={String(anioActual - 1)} fill="#9ca3af" radius={[2, 2, 0, 0]} />
            <Bar dataKey={String(anioActual)} name={String(anioActual)} fill="#1a5c38" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="bg-surface border border-gray-200 rounded-sm p-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-2 mb-3">
          Visitas conseguidas por semana (últimas 12 semanas)
        </p>
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={visitasPorSemana}>
            <CartesianGrid stroke="#e5e7eb" vertical={false} />
            <XAxis dataKey="semana" tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={{ stroke: '#e5e7eb' }} tickLine={false} />
            <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} axisLine={false} tickLine={false} width={40} allowDecimals={false} />
            <Tooltip contentStyle={TOOLTIP_STYLE} />
            <Bar dataKey="visitas" name="Visitas" fill="#1a5c38" radius={[2, 2, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
