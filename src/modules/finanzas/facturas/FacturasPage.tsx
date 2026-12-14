import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search, Check, Download, Undo2, Archive } from 'lucide-react';
import JSZip from 'jszip';
import { supabase } from '../../../lib/supabase';
import { notaSistema } from '../../../lib/notaSistema';
import { descargarPdfFactura, obtenerPdfFactura } from '../../../lib/pdfFacturaCongelado';
import { conAvisoDescarga } from '../../../lib/conAvisoDescarga';
import { mensajeError } from '../../../lib/mensajeError';
import { hoyLocalIso } from '../../../lib/fechas';
import { numeroOrdenable } from '../../../lib/numeracion';
import { registrarEvento } from '../../../lib/eventos';
import { rectificarAsientosFacturaSiHaceFalta as rectificarSiHaceFalta, vaciarPagosFactura as vaciarPagos } from '../../../lib/pagosFactura';
import { DocumentoDetalleInline, type TipoDocumento } from '../DocumentoDetalleInline';
import { useAuth } from '../../../hooks/useAuth';
import { useToast } from '../../../hooks/useToast';
import { useConfirmar } from '../../../hooks/useConfirm';
import { useSeleccionMultiple } from '../../../hooks/useSeleccionMultiple';
import { Select } from '../../../components/ui/Select';
import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import { BulkActionsBar } from '../../../components/ui/BulkActionsBar';
import { AccionesFila, type AccionRapida } from '../../../components/ui/AccionesFila';
import { DescargarZipModal } from '../../../components/ui/DescargarZipModal';
import { ESTADOS_COBRO, motivoNoPapeleraFactura } from './types';
import { formatearPrecio } from '../lineas';
import type { Factura } from './types';
import { FacturaForm } from './FacturaForm';
import { IniciarFacturaPage, type InicioFactura } from './IniciarFacturaPage';
import { RegistrarPagoModal } from './RegistrarPagoModal';
import { RecordatorioPagoModal } from './RecordatorioPagoModal';
import { normalizarNombre } from '../../clientes/types';
import { PrevisionCobros } from './PrevisionCobrosTab';
import { FaltaFacturaFinal } from './FaltaFacturaFinal';
import { saldosPendientes } from './previsionCobros';
import { TRAMOS_DEUDA, cobradoEnPeriodo, diasRetraso, resumenTramos, tramoDeuda, type TramoDeuda } from './antiguedadDeuda';
import { TablaFacturasDeuda, type GrupoFacturas, type RecordatorioLista } from './TablaFacturasDeuda';

const ESTADOS_FILTRO = ['Todos', ...ESTADOS_COBRO];
const TIPOS_FILTRO = [
  { value: 'Todos', label: 'Todos' },
  { value: 'normal', label: 'Normal' },
  { value: 'acompte', label: 'Anticipo (acompte)' },
  { value: 'rectificativa', label: 'Rectificativa' },
];
// Filtro de la lista (2026-12-10): «Final» es la factura normal de un presupuesto (la que cierra la
// obra) y «Normal» la que no viene de ninguno.
const TIPOS_FILTRO_LISTA = [
  { value: 'Todos', label: 'Todos' },
  { value: 'final', label: 'Final (de presupuesto)' },
  { value: 'normal', label: 'Normal (sin presupuesto)' },
  { value: 'acompte', label: 'Anticipo (acompte)' },
  { value: 'rectificativa', label: 'Rectificativa' },
];

function tipoFiltroDe(f: Factura): string {
  if (f.tipo === 'acompte' || f.tipo === 'rectificativa') return f.tipo;
  return f.presupuesto_id ? 'final' : 'normal';
}

// Vistas de la lista (diseño «Antigüedad de deuda», 2026-12-12): sustituyen al antiguo filtro por
// estado de cobro.
type VistaLista = 'abiertas' | 'todas' | 'cobradas' | 'rect';
const VISTAS_LISTA: { value: VistaLista; label: string }[] = [
  { value: 'abiertas', label: 'Por cobrar' },
  { value: 'todas', label: 'Todas' },
  { value: 'cobradas', label: 'Cobradas' },
  { value: 'rect', label: 'Rectificativas' },
];
const PAISES_LISTA = [
  { value: '', label: 'FR + ES' },
  { value: 'Francia', label: 'Francia' },
  { value: 'España', label: 'España' },
];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

function Segmentado<T extends string>({
  opciones,
  valor,
  onChange,
}: {
  opciones: { value: T; label: string }[];
  valor: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="inline-flex bg-gray-100 rounded-full p-[3px] gap-0.5">
      {opciones.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={valor === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 text-xs transition-colors ${
            valor === o.value ? 'bg-surface text-gray-900 font-medium shadow-sm' : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const PAISES_FILTRO = [
  { value: 'Todos', label: 'Todos' },
  { value: 'España', label: 'España' },
  { value: 'Francia', label: 'Francia' },
];


function totalFactura(f: Factura) {
  return f.lineas.reduce((s, l) => s + (l.es_incluido ? 0 : l.total_con_iva), 0);
}

export default function FacturasPage() {
  const { user } = useAuth();
  const toast = useToast();
  const confirmar = useConfirmar();
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [vista, setVista] = useState<'listado' | 'prevision'>('listado');
  const [busqueda, setBusqueda] = useState('');
  const [vistaLista, setVistaLista] = useState<VistaLista>('abiertas');
  const [filtroPais, setFiltroPais] = useState('');
  const [tramo, setTramo] = useState<TramoDeuda | null>(null);
  const [filtroTipo, setFiltroTipo] = useState('Todos');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [facturaSeleccionada, setFacturaSeleccionada] = useState<Factura | null>(null);
  const [rectificandoDesde, setRectificandoDesde] = useState<Factura | null>(null);
  const [creandoNueva, setCreandoNueva] = useState(false);
  const [inicioFactura, setInicioFactura] = useState<InicioFactura | null>(null);
  const [registrandoPago, setRegistrandoPago] = useState<Factura | null>(null);
  const [recordandoPago, setRecordandoPago] = useState<Factura | null>(null);
  const [viendoId, setViendoId] = useState<string | null>(null);
  const { seleccion, toggleFila, toggleTodas, limpiar } = useSeleccionMultiple();

  const [zipAbierto, setZipAbierto] = useState(false);
  const [zipEstado, setZipEstado] = useState('Todos');
  const [zipTipo, setZipTipo] = useState('Todos');
  const [zipPais, setZipPais] = useState('Todos');
  const [zipDesde, setZipDesde] = useState('');
  const [zipHasta, setZipHasta] = useState('');
  const [generandoZip, setGenerandoZip] = useState(false);
  const [progresoZip, setProgresoZip] = useState<{ hecho: number; total: number } | null>(null);

  const onAbrirOtro = (tipo: TipoDocumento, id: string) => {
    if (tipo === 'factura') {
      setViendoId(id);
    } else {
      navigate('/finanzas/presupuestos', { state: { verDocId: id, verDocTipo: 'presupuesto' } });
    }
  };

  useEffect(() => {
    const st = location.state as { verDocId?: string; verDocTipo?: TipoDocumento } | null;
    if (st?.verDocTipo === 'factura' && st.verDocId) {
      setViendoId(st.verDocId);
      window.history.replaceState({}, '');
    }
  }, [location.state]);

  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';

  // La queryKey ['facturas'] la comparten ~10 pantallas más (dashboards, pipeline, clientes...),
  // cada una con su propio queryFn — Tanstack Query solo ejecuta el queryFn de quien llega primero
  // y cachea ese resultado para el resto, así que el orden no puede depender de este queryFn (bug
  // real corregido 2026-08-31: quien entrara primero a otra pantalla dejaba esta tabla desordenada
  // hasta el siguiente refetch). Se ordena aparte, en el propio componente, sea cual sea el orden
  // con el que llegaron los datos a la caché.
  const { data: facturasSinOrdenar, isLoading } = useQuery({
    queryKey: ['facturas'],
    queryFn: async () => {
      const { data, error } = await supabase.from('facturas').select('*').is('eliminado_en', null);
      if (error) throw error;
      return data as Factura[];
    },
  });
  const facturas = useMemo(
    () => (facturasSinOrdenar ? [...facturasSinOrdenar].sort((a, b) => numeroOrdenable(b.numero) - numeroOrdenable(a.numero)) : facturasSinOrdenar),
    [facturasSinOrdenar],
  );

  // Cobros reales (pagos_factura, sin anulados) para el saldo de cada factura y lo cobrado en el mes.
  const { data: pagos, isLoading: cargandoPagos } = useQuery({
    queryKey: ['pagos_factura', 'lista-facturas'],
    queryFn: async () => {
      const { data, error } = await supabase.from('pagos_factura').select('factura_id, monto, fecha').is('anulado_en', null);
      if (error) throw error;
      return data as { factura_id: string; monto: number; fecha: string }[];
    },
  });

  // Pasos automáticos 1/3–3/3 de recordatorio-pago-automatico (los manuales no llevan paso).
  const { data: recordatorios } = useQuery({
    queryKey: ['recordatorios_pago', 'lista-facturas'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recordatorios_pago')
        .select('factura_id, paso, estado, programado_en')
        .not('paso', 'is', null);
      if (error) throw error;
      return data as RecordatorioLista[];
    },
  });

  const eliminarMutation = useMutation({
    mutationFn: async (f: Factura) => {
      const motivo = motivoNoPapeleraFactura(f);
      if (motivo) throw new Error(motivo);
      const { error } = await supabase
        .from('facturas')
        .update({ eliminado_en: new Date().toISOString(), eliminado_por: nombreUsuarioActual })
        .eq('id', f.id);
      if (error) throw error;
    },
    onSuccess: async (_data, f) => {
      queryClient.invalidateQueries({ queryKey: ['facturas'] });
      toast.success('Factura movida a la papelera');
      // Una factura en la papelera no debe seguir contabilizada en el libro diario/mayor ni en el
      // compte de résultat — se reversan sus asientos aquí (y se regeneran al restaurar, ver
      // PapeleraPage.tsx) en vez de añadir un filtro `eliminado_en` en cada uno de los sitios que
      // leen asientos_contables.
      try {
        await rectificarSiHaceFalta(f, 'creacion');
        await rectificarSiHaceFalta(f, 'cobro');
        queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      } catch (error) {
        toast.warning(`Factura movida a la papelera, pero no se pudo corregir el libro diario: ${(error as Error).message}`);
      }
    },
    onError: (error) => toast.error(error.message),
  });

  const quitarPagoMutation = useMutation({
    mutationFn: async (f: Factura) => {
      // vaciarPagos anula cada pago con la reversa de su asiento (pagosFactura.ts).
      await vaciarPagos([f.id], nombreUsuarioActual);
      if (f.visita_id) {
        await notaSistema(f.visita_id, `Pagos de la factura ${f.numero} revertidos por ${nombreUsuarioActual}`);
      }
      await registrarEvento('factura', f.id, 'Pagos revertidos — vuelve a Pendiente');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['facturas'] });
      queryClient.invalidateQueries({ queryKey: ['pagos_factura'] });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      queryClient.invalidateQueries({ queryKey: ['movimientos_banco'] });
      toast.success('Pagos anulados, la factura vuelve a Pendiente');
    },
    onError: (error) => toast.error(error.message),
  });

  const eliminarVariasMutation = useMutation({
    mutationFn: async (ids: (string | number)[]) => {
      const { data: filas, error: errorLectura } = await supabase
        .from('facturas')
        .select('id, numero, pais, estructura_anterior')
        .in('id', ids as string[]);
      if (errorLectura) throw errorLectura;
      const bloqueadas = (filas ?? []).filter((f) => motivoNoPapeleraFactura(f));
      if (bloqueadas.length > 0) {
        throw new Error(
          `${bloqueadas.map((f) => f.numero).join(', ')} ya están contabilizadas: para anularlas, crea una factura rectificativa. No se ha movido nada a la papelera.`,
        );
      }
      const { error } = await supabase
        .from('facturas')
        .update({ eliminado_en: new Date().toISOString(), eliminado_por: nombreUsuarioActual })
        .in('id', ids as string[]);
      if (error) throw error;
      return filas as Pick<Factura, 'id' | 'pais' | 'estructura_anterior'>[];
    },
    onSuccess: async (filas) => {
      queryClient.invalidateQueries({ queryKey: ['facturas'] });
      toast.success(`${filas.length} factura(s) movida(s) a la papelera`);
      limpiar();
      const resultados = await Promise.allSettled(
        filas.flatMap((f) => [rectificarSiHaceFalta(f, 'creacion'), rectificarSiHaceFalta(f, 'cobro')]),
      );
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      const fallos = resultados.filter((r) => r.status === 'rejected').length;
      if (fallos > 0) toast.warning(`Movidas a la papelera, pero ${fallos} corrección(es) del libro diario fallaron.`);
    },
    onError: (error) => toast.error(error.message),
  });

  const quitarPagoVariasMutation = useMutation({
    mutationFn: async (ids: (string | number)[]) => {
      const idsStr = ids as string[];
      const { data: filas, error: errorLectura } = await supabase
        .from('facturas')
        .select('id, pais, estructura_anterior')
        .in('id', idsStr);
      if (errorLectura) throw errorLectura;
      await vaciarPagos(idsStr, nombreUsuarioActual);
      return filas as Pick<Factura, 'id' | 'pais' | 'estructura_anterior'>[];
    },
    onSuccess: () => {
      toast.success('Pagos anulados, las facturas vuelven a Pendiente');
      limpiar();
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['facturas'] });
      queryClient.invalidateQueries({ queryKey: ['pagos_factura'] });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      queryClient.invalidateQueries({ queryKey: ['movimientos_banco'] });
    },
    onError: (error) => toast.error(error.message),
  });

  const hoy = hoyLocalIso();

  const saldos = useMemo(() => saldosPendientes(facturas ?? [], pagos ?? []), [facturas, pagos]);
  const cobradoPorFactura = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of pagos ?? []) m.set(p.factura_id, (m.get(p.factura_id) ?? 0) + Number(p.monto));
    return m;
  }, [pagos]);
  const retrasos = useMemo(() => {
    const m = new Map<string, number>();
    for (const f of facturas ?? []) m.set(f.id, diasRetraso(f.fecha_vence, hoy));
    return m;
  }, [facturas, hoy]);
  const recordatoriosPorFactura = useMemo(() => {
    const m = new Map<string, RecordatorioLista[]>();
    for (const r of recordatorios ?? []) m.set(r.factura_id, [...(m.get(r.factura_id) ?? []), r]);
    return m;
  }, [recordatorios]);

  // Facturas con saldo pendiente (no rectificativas, sin estructura_anterior: saldosPendientes ya
  // las deja fuera), del país elegido.
  const abiertas = useMemo(
    () => (facturas ?? []).filter((f) => saldos.has(f.id) && (!filtroPais || f.pais === filtroPais)),
    [facturas, saldos, filtroPais],
  );
  const tramos = useMemo(
    () => resumenTramos(abiertas.map((f) => ({ saldo: saldos.get(f.id) ?? 0, retraso: retrasos.get(f.id) ?? 0 }))),
    [abiertas, saldos, retrasos],
  );

  const filtradas = useMemo(() => {
    if (!facturas) return [];
    const q = busqueda.trim().toLowerCase();
    return facturas.filter((f) => {
      if (filtroPais && f.pais !== filtroPais) return false;
      if (vistaLista === 'abiertas' && !saldos.has(f.id)) return false;
      if (vistaLista === 'cobradas' && f.estado_cobro !== 'Cobrada') return false;
      if (vistaLista === 'rect' && f.tipo !== 'rectificativa') return false;
      if (vistaLista === 'abiertas' && tramo !== null && tramoDeuda(retrasos.get(f.id) ?? 0) !== tramo) return false;
      if (filtroTipo !== 'Todos' && tipoFiltroDe(f) !== filtroTipo) return false;
      if (desde && (!f.fecha_factura || f.fecha_factura < desde)) return false;
      if (hasta && (!f.fecha_factura || f.fecha_factura > hasta)) return false;
      // También por dirección y sin distinguir acentos, como en presupuestos (2026-12-10).
      if (
        q &&
        !normalizarNombre(`${f.numero ?? ''} ${f.cliente_nombre ?? ''} ${f.cliente_dir ?? ''}`).includes(
          normalizarNombre(q),
        )
      )
        return false;
      return true;
    });
  }, [facturas, busqueda, filtroPais, vistaLista, saldos, tramo, retrasos, filtroTipo, desde, hasta]);

  // En «Por cobrar», agrupadas por tramo (de más antiguo a más reciente) y, dentro, por retraso.
  const grupos = useMemo<GrupoFacturas[]>(() => {
    if (vistaLista !== 'abiertas') return [{ tramo: null, filas: filtradas }];
    return [...TRAMOS_DEUDA].reverse().map((t) => ({
      tramo: t.k,
      filas: filtradas
        .filter((f) => tramoDeuda(retrasos.get(f.id) ?? 0) === t.k)
        .sort(
          (a, b) =>
            (retrasos.get(b.id) ?? 0) - (retrasos.get(a.id) ?? 0) ||
            (a.fecha_vence ?? '9999').localeCompare(b.fecha_vence ?? '9999'),
        ),
    }));
  }, [vistaLista, filtradas, retrasos]);

  const paraZip = useMemo(() => {
    if (!facturas) return [];
    return facturas.filter((f) => {
      if (zipEstado !== 'Todos' && f.estado_cobro !== zipEstado) return false;
      if (zipTipo !== 'Todos' && (f.tipo ?? 'normal') !== zipTipo) return false;
      if (zipPais !== 'Todos' && (f.pais ?? '') !== zipPais) return false;
      if (zipDesde && (!f.fecha_factura || f.fecha_factura < zipDesde)) return false;
      if (zipHasta && (!f.fecha_factura || f.fecha_factura > zipHasta)) return false;
      return true;
    });
  }, [facturas, zipEstado, zipTipo, zipPais, zipDesde, zipHasta]);

  const resumen = useMemo(() => {
    // Sin las facturas de la etapa de autónomo (estructura_anterior): no son de la EURL e inflaban
    // "Ingresos Francia" en 15.707,59 € (auditoría 2026-09-29). Siguen en la lista de abajo.
    const todas = (facturas ?? []).filter((f) => !f.estructura_anterior);
    const anteriores = new Set((facturas ?? []).filter((f) => f.estructura_anterior).map((f) => f.id));
    const facturadoPais = (pais: string) =>
      todas.filter((f) => f.pais === pais).reduce((s, f) => s + totalFactura(f), 0);
    const mes = hoy.slice(0, 7);
    return {
      pendiente: tramos.reduce((s, t) => s + t.importe, 0),
      nPendiente: tramos.reduce((s, t) => s + t.cantidad, 0),
      vencido: tramos.filter((t) => t.k > 0).reduce((s, t) => s + t.importe, 0),
      // Lo cobrado sale de pagos_factura (fecha real del cobro), no de la fecha de la factura.
      cobradoMes: cobradoEnPeriodo(pagos ?? [], `${mes}-01`, `${mes}-31`, anteriores),
      nombreMes: MESES[Number(hoy.slice(5, 7)) - 1],
      // "Facturado", no "Ingresos": todas las facturas emitidas, cobradas o no.
      facturadoFr: facturadoPais('Francia'),
      facturadoEs: facturadoPais('España'),
    };
  }, [facturas, pagos, tramos, hoy]);

  const elegirTramo = (k: TramoDeuda) => {
    setTramo((t) => (t === k ? null : k));
    setVistaLista('abiertas');
  };

  const handleEliminar = async (f: Factura) => {
    if (!(await confirmar(`¿Eliminar la factura ${f.numero ?? ''}? Se moverá a la Papelera.`))) return;
    eliminarMutation.mutate(f);
  };

  const handleDescargarPdf = async (f: Factura) => {
    try {
      const aviso = await conAvisoDescarga(() => descargarPdfFactura(f), toast);
      if (aviso) toast.warning(`PDF descargado, pero no se pudo guardar como emitido: ${aviso}`);
      queryClient.invalidateQueries({ queryKey: ['facturas'] });
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el PDF'));
    }
  };

  const abrirZip = () => {
    setZipEstado(vistaLista === 'cobradas' ? 'Cobrada' : 'Todos');
    setZipTipo('Todos');
    setZipDesde(desde);
    setZipHasta(hasta);
    setZipPais('Todos');
    setZipAbierto(true);
  };

  const handleDescargarZip = async () => {
    if (paraZip.length === 0) return;
    setGenerandoZip(true);
    setProgresoZip({ hecho: 0, total: paraZip.length });
    try {
      const zip = new JSZip();
      for (let i = 0; i < paraZip.length; i++) {
        const f = paraZip[i];
        // El emitido si ya está congelado; si no, el de ahora pero SIN congelarlo (no se congela en
        // masa con datos de hoy al exportar).
        const { blob } = await obtenerPdfFactura(f, { congelarSiFalta: false });
        zip.file(`${f.numero ?? `factura_${i + 1}`}.pdf`, blob);
        setProgresoZip({ hecho: i + 1, total: paraZip.length });
      }
      const contenido = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(contenido);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `facturas_${hoyLocalIso()}.zip`;
      enlace.click();
      URL.revokeObjectURL(url);
      toast.success(`${paraZip.length} factura(s) descargada(s) en ZIP`);
      setZipAbierto(false);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el ZIP'));
    } finally {
      setGenerandoZip(false);
      setProgresoZip(null);
    }
  };

  const rapidasFactura = (f: Factura): AccionRapida[] => {
    const descargar: AccionRapida = { icon: Download, label: 'Descargar PDF', tono: 'neutro', onClick: () => handleDescargarPdf(f) };
    if (f.tipo === 'rectificativa') return [descargar];
    if (f.estado_cobro === 'Cobrada') {
      return [{ icon: Undo2, label: 'Anular todos los pagos', tono: 'neutro', onClick: () => quitarPagoMutation.mutate(f) }, descargar];
    }
    return [{ icon: Check, label: 'Registrar pago', tono: 'brand', onClick: () => setRegistrandoPago(f) }, descargar];
  };

  if (creandoNueva && !inicioFactura) {
    return (
      <IniciarFacturaPage
        onCancelar={() => setCreandoNueva(false)}
        onContinuar={(inicio) => setInicioFactura(inicio)}
      />
    );
  }
  if (creandoNueva && inicioFactura) {
    const cerrarNueva = () => {
      setCreandoNueva(false);
      setInicioFactura(null);
    };
    if (inicioFactura.modo === 'presupuesto') {
      return <FacturaForm onClose={cerrarNueva} factura={null} desdePresupuesto={inicioFactura.presupuesto} />;
    }
    return (
      <FacturaForm
        onClose={cerrarNueva}
        factura={null}
        clienteInicialId={inicioFactura.clienteId}
        idiomaInicial={inicioFactura.idioma}
      />
    );
  }
  if (facturaSeleccionada) {
    return <FacturaForm onClose={() => setFacturaSeleccionada(null)} factura={facturaSeleccionada} />;
  }
  if (rectificandoDesde) {
    return <FacturaForm onClose={() => setRectificandoDesde(null)} factura={null} facturaOriginal={rectificandoDesde} />;
  }
  if (viendoId) {
    return (
      <div className="anim-entra">
        <DocumentoDetalleInline tipo="factura" id={viendoId} onClose={() => setViendoId(null)} onAbrirOtro={onAbrirOtro} />
      </div>
    );
  }

  const pestanas = (
    <div className="flex items-center gap-2 mb-3">
      {(
        [
          { value: 'listado', label: 'Facturas' },
          { value: 'prevision', label: 'Previsión de cobros (90 días)' },
        ] as const
      ).map((t) => (
        <button
          key={t.value}
          onClick={() => setVista(t.value)}
          className={`px-3 py-1.5 rounded-sm text-xs font-semibold uppercase tracking-wide border transition-colors ${
            vista === t.value ? 'bg-brand text-white border-brand' : 'bg-surface border-gray-200 text-gray-600 hover:border-brand'
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );

  if (vista === 'prevision') {
    return (
      <div>
        {pestanas}
        <PrevisionCobros
          facturas={facturas ?? []}
          onAbrirFactura={(id) => setViendoId(id)}
          onAbrirPresupuesto={(id) => onAbrirOtro('presupuesto', id)}
        />
      </div>
    );
  }

  return (
    <div>
      {pestanas}
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por número, cliente o dirección"
            className="w-full border border-gray-200 rounded-sm pl-8 pr-2.5 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </div>
        <span className="text-sm text-gray-500 ml-auto mr-2">{filtradas.length} facturas</span>
        <Button variant="secondary" onClick={abrirZip} className="px-3 py-2 text-sm">
          <span className="flex items-center gap-1.5">
            <Archive size={14} />
            Descargar
          </span>
        </Button>
        <Button onClick={() => setCreandoNueva(true)} className="px-4 py-2 text-sm">
          + Nueva factura
        </Button>
      </div>

      {(() => {
        const totalTramos = tramos.reduce((x, t) => x + t.importe, 0);
        return (
          <section className="bg-surface border border-gray-200 rounded-sm px-4 pt-4 pb-3 mb-4" aria-label="Antigüedad de la deuda">
            <p className="text-sm text-gray-500 mb-3">
              <b className="text-gray-900 font-semibold">{formatearPrecio(resumen.pendiente)}</b> por cobrar en {resumen.nPendiente}{' '}
              factura{resumen.nPendiente === 1 ? '' : 's'} ·{' '}
              <b className="text-red-600 font-semibold">{formatearPrecio(resumen.vencido)}</b> vencido · cobrado en {resumen.nombreMes}{' '}
              <b className="text-gray-900 font-semibold">{formatearPrecio(resumen.cobradoMes)}</b>
              <span className="text-gray-400">
                {' '}
                · facturado Francia {formatearPrecio(resumen.facturadoFr)} · España {formatearPrecio(resumen.facturadoEs)} (con IVA)
              </span>
            </p>
            <div className="flex items-center gap-2.5">
              <span className="text-xs uppercase tracking-wide text-gray-400 font-medium">Por cobrar según antigüedad</span>
              <span className="text-xs text-gray-400 hidden sm:inline">Pulsa un tramo para filtrar la tabla</span>
            </div>
            <div className="flex h-8 rounded-sm overflow-hidden gap-0.5 my-3 bg-gray-100">
              {totalTramos > 0 &&
                tramos.map((t) =>
                  t.importe > 0 ? (
                    <button
                      key={t.k}
                      type="button"
                      onClick={() => elegirTramo(t.k)}
                      aria-pressed={tramo === t.k}
                      title={`${TRAMOS_DEUDA[t.k].nombre}: ${formatearPrecio(t.importe)}`}
                      style={{ flex: t.importe / totalTramos }}
                      className={`${TRAMOS_DEUDA[t.k].color} hover:opacity-85 transition-opacity ${tramo === t.k ? 'ring-2 ring-inset ring-gray-900' : ''}`}
                    />
                  ) : null,
                )}
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              {tramos.map((t) => (
                <button
                  key={t.k}
                  type="button"
                  onClick={() => elegirTramo(t.k)}
                  aria-pressed={tramo === t.k}
                  className={`text-left rounded-sm px-2.5 py-2 border transition-colors ${
                    tramo === t.k ? 'border-gray-200 bg-gray-50' : 'border-transparent hover:bg-gray-50'
                  }`}
                >
                  <span className="flex items-center text-xs uppercase tracking-wide text-gray-400 font-medium">
                    <span className={`inline-block w-[9px] h-[9px] rounded-[3px] mr-1.5 ${TRAMOS_DEUDA[t.k].color}`} />
                    {TRAMOS_DEUDA[t.k].nombre}
                  </span>
                  <span className="block text-[17px] font-semibold tabular-nums text-gray-900 mt-0.5">{formatearPrecio(t.importe)}</span>
                  <span className="block text-xs text-gray-400">
                    {t.cantidad} factura{t.cantidad === 1 ? '' : 's'} · {totalTramos > 0 ? Math.round((t.importe / totalTramos) * 100) : 0} %
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })()}

      {vistaLista === 'abiertas' && (
        <FaltaFacturaFinal
          facturas={facturas ?? []}
          pagos={pagos ?? []}
          onAbrirPresupuesto={(id) => onAbrirOtro('presupuesto', id)}
        />
      )}

      <div className="flex items-end gap-2.5 mb-3 flex-wrap">
        <Segmentado
          opciones={VISTAS_LISTA}
          valor={vistaLista}
          onChange={(v) => {
            setVistaLista(v);
            if (v !== 'abiertas') setTramo(null);
          }}
        />
        <Segmentado opciones={PAISES_LISTA} valor={filtroPais} onChange={setFiltroPais} />
        <Select
          label="Tipo"
          options={TIPOS_FILTRO_LISTA}
          value={filtroTipo}
          onChange={(e) => setFiltroTipo(e.target.value)}
          className="w-48"
        />
        <Input label="Fecha desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="w-40" />
        <Input label="Fecha hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="w-40" />
        {tramo !== null && (
          <button type="button" onClick={() => setTramo(null)} className="text-xs text-brand hover:underline mb-2">
            Quitar filtro «{TRAMOS_DEUDA[tramo].nombre}»
          </button>
        )}
      </div>

      <BulkActionsBar
        count={seleccion.size}
        onCancelar={limpiar}
        acciones={[
          {
            label: 'Vaciar pagos registrados',
            onClick: () => quitarPagoVariasMutation.mutate(Array.from(seleccion)),
            disabled: quitarPagoVariasMutation.isPending,
          },
          {
            label: 'Eliminar',
            variant: 'danger',
            onClick: async () => {
              if (!(await confirmar(`¿Eliminar ${seleccion.size} factura(s)? Se moverán a la Papelera.`))) return;
              eliminarVariasMutation.mutate(Array.from(seleccion));
            },
            disabled: eliminarVariasMutation.isPending,
          },
        ]}
      />

      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <TablaFacturasDeuda
          grupos={grupos}
          loading={isLoading || cargandoPagos}
          hoy={hoy}
          saldos={saldos}
          cobrado={cobradoPorFactura}
          retrasos={retrasos}
          recordatorios={recordatoriosPorFactura}
          seleccion={seleccion}
          onToggleFila={toggleFila}
          onToggleTodas={toggleTodas}
          onAbrir={(f) => setViendoId(f.id)}
          acciones={(f) => (
            <AccionesFila
              rapidas={rapidasFactura(f)}
              menu={[
                { label: 'Editar', onClick: () => setFacturaSeleccionada(f) },
                { label: 'Descargar PDF', onClick: () => handleDescargarPdf(f) },
                {
                  label: 'Recordar pago',
                  onClick: () => setRecordandoPago(f),
                  oculto: f.estado_cobro === 'Cobrada' || f.tipo === 'rectificativa',
                },
                {
                  label: f.tipo === 'rectificativa' ? 'Reembolsos al cliente' : f.estado_cobro === 'Cobrada' ? 'Ver pagos' : 'Registrar pago',
                  onClick: () => setRegistrandoPago(f),
                },
                {
                  label: 'Anular todos los pagos',
                  onClick: () => quitarPagoMutation.mutate(f),
                  oculto: !(f.monto_pagado ?? 0),
                },
                {
                  label: 'Crear factura rectificativa',
                  onClick: () => setRectificandoDesde(f),
                  oculto: f.tipo === 'rectificativa',
                },
                { label: 'Eliminar', onClick: () => handleEliminar(f), destructivo: true },
              ]}
            />
          )}
        />
      </div>

      <RegistrarPagoModal factura={registrandoPago} onClose={() => setRegistrandoPago(null)} />
      <RecordatorioPagoModal factura={recordandoPago} onClose={() => setRecordandoPago(null)} />

      <DescargarZipModal
        open={zipAbierto}
        onClose={() => setZipAbierto(false)}
        titulo="Descargar facturas en ZIP"
        cantidad={paraZip.length}
        generando={generandoZip}
        progreso={progresoZip}
        onDescargar={handleDescargarZip}
      >
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Estado de cobro"
            options={ESTADOS_FILTRO.map((e) => ({ value: e, label: e }))}
            value={zipEstado}
            onChange={(e) => setZipEstado(e.target.value)}
          />
          <Select label="Tipo" options={TIPOS_FILTRO} value={zipTipo} onChange={(e) => setZipTipo(e.target.value)} />
          <Select label="País" options={PAISES_FILTRO} value={zipPais} onChange={(e) => setZipPais(e.target.value)} />
          <div />
          <Input label="Fecha desde" type="date" value={zipDesde} onChange={(e) => setZipDesde(e.target.value)} />
          <Input label="Fecha hasta" type="date" value={zipHasta} onChange={(e) => setZipHasta(e.target.value)} />
        </div>
      </DescargarZipModal>
    </div>
  );
}
