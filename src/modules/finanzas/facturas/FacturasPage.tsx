import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import { Search, AlertTriangle, Check, Download, Undo2, Archive } from 'lucide-react';
import JSZip from 'jszip';
import { supabase } from '../../../lib/supabase';
import { notaSistema } from '../../../lib/notaSistema';
import { descargarPdfFactura, obtenerPdfFactura } from '../../../lib/pdfFacturaCongelado';
import { conAvisoDescarga } from '../../../lib/conAvisoDescarga';
import { mensajeError } from '../../../lib/mensajeError';
import { fechaCorta, hoyLocalIso } from '../../../lib/fechas';
import { numeroOrdenable } from '../../../lib/numeracion';
import { registrarEvento } from '../../../lib/eventos';
import { rectificarAsientosFacturaSiHaceFalta as rectificarSiHaceFalta, vaciarPagosFactura as vaciarPagos } from '../../../lib/pagosFactura';
import { DocumentoDetalleInline, type TipoDocumento } from '../DocumentoDetalleInline';
import { useAuth } from '../../../hooks/useAuth';
import { useToast } from '../../../hooks/useToast';
import { useConfirmar } from '../../../hooks/useConfirm';
import { useSeleccionMultiple } from '../../../hooks/useSeleccionMultiple';
import { Table } from '../../../components/ui/Table';
import { Badge } from '../../../components/ui/Badge';
import { Select } from '../../../components/ui/Select';
import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import { KpiRow } from '../../../components/ui/Kpi';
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

const PAISES_FILTRO = [
  { value: 'Todos', label: 'Todos' },
  { value: 'España', label: 'España' },
  { value: 'Francia', label: 'Francia' },
];

const VARIANTE_ESTADO: Record<string, 'pendiente' | 'confirmada' | 'realizada' | 'cancelada' | 'vencida' | 'default'> = {
  Pendiente: 'pendiente',
  Cobrada: 'realizada',
  'Cobrada parcialmente': 'confirmada',
  Vencida: 'vencida',
};

function totalFactura(f: Factura) {
  return f.lineas.reduce((s, l) => s + (l.es_incluido ? 0 : l.total_con_iva), 0);
}

function totalFacturaSinIva(f: Factura) {
  return f.lineas.reduce((s, l) => s + (l.es_incluido ? 0 : l.total_sin_iva), 0);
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
  const [filtroEstado, setFiltroEstado] = useState('Todos');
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

  const filtradas = useMemo(() => {
    if (!facturas) return [];
    const q = busqueda.trim().toLowerCase();
    return facturas.filter((f) => {
      if (filtroEstado !== 'Todos' && f.estado_cobro !== filtroEstado) return false;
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
  }, [facturas, busqueda, filtroEstado, filtroTipo, desde, hasta]);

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

  const kpis = useMemo(() => {
    // Sin las facturas de la etapa de autónomo (estructura_anterior): no son de la EURL e inflaban
    // "Ingresos Francia" en 15.707,59 € (auditoría 2026-09-29). Siguen en la lista de abajo.
    const todas = (facturas ?? []).filter((f) => !f.estructura_anterior);
    const pendientes = todas.filter((f) => f.estado_cobro === 'Pendiente' || f.estado_cobro === 'Cobrada parcialmente').length;
    const cobradas = todas.filter((f) => f.estado_cobro === 'Cobrada');
    const vencidas = todas.filter((f) => f.estado_cobro === 'Vencida');
    const sinIva = (lista: Factura[]) => lista.reduce((s, f) => s + totalFacturaSinIva(f), 0);
    const conIva = (lista: Factura[]) => lista.reduce((s, f) => s + totalFactura(f), 0);
    const facturadoPais = (pais: string) => conIva(todas.filter((f) => f.pais === pais));
    return [
      { label: 'Total facturas', valor: todas.length },
      { label: 'Pendientes de cobro', valor: pendientes },
      // "Facturado", no "Ingresos": suma todas las facturas emitidas, cobradas o no (lo cobrado está en
      // "Cobradas" y en Contabilidad → Libro de ingresos).
      { label: 'Facturado Francia (con IVA)', valor: formatearPrecio(facturadoPais('Francia')), acento: true },
      { label: 'Facturado España (con IVA)', valor: formatearPrecio(facturadoPais('España')) },
      {
        label: `Cobradas (${cobradas.length})`,
        valor: `${formatearPrecio(sinIva(cobradas))} sin IVA`,
        valorSecundario: `${formatearPrecio(conIva(cobradas))} con IVA`,
        acento: true,
      },
      {
        label: `Vencidas (${vencidas.length})`,
        valor: `${formatearPrecio(sinIva(vencidas))} sin IVA`,
        valorSecundario: `${formatearPrecio(conIva(vencidas))} con IVA`,
        acento: vencidas.length > 0,
      },
    ];
  }, [facturas]);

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
    setZipEstado(filtroEstado);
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
    return <DocumentoDetalleInline tipo="factura" id={viendoId} onClose={() => setViendoId(null)} onAbrirOtro={onAbrirOtro} />;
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

      <div className="flex items-end gap-2 mb-4 flex-wrap">
        <Select
          label="Estado de cobro"
          options={ESTADOS_FILTRO.map((e) => ({ value: e, label: e }))}
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="w-48"
        />
        <Select
          label="Tipo"
          options={TIPOS_FILTRO_LISTA}
          value={filtroTipo}
          onChange={(e) => setFiltroTipo(e.target.value)}
          className="w-48"
        />
        <Input label="Fecha desde" type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="w-40" />
        <Input label="Fecha hasta" type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="w-40" />
      </div>

      <KpiRow items={kpis} />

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
        <Table
          loading={isLoading}
          data={filtradas}
          emptyMessage="No hay facturas"
          onRowClick={(f) => setViendoId(f.id)}
          seleccion={seleccion}
          onToggleFila={toggleFila}
          onToggleTodas={toggleTodas}
          columns={[
            {
              key: 'numero',
              label: 'Factura',
              sortValue: (f) => numeroOrdenable(f.numero),
              render: (f) => (
                <div className="min-w-0">
                  <p className="font-semibold text-gray-900 truncate">
                    {f.numero ?? '—'}
                    {f.titulo && <span className="font-normal text-gray-500"> · {f.titulo}</span>}
                  </p>
                  <p className="text-xs text-gray-500 truncate">{f.cliente_nombre}</p>
                  <p className="text-xs text-gray-400">
                    {fechaCorta(f.fecha_factura)} → {fechaCorta(f.fecha_vence)}
                  </p>
                </div>
              ),
            },
            {
              key: 'base',
              label: 'Base (sin IVA)',
              sortValue: (f) => totalFacturaSinIva(f),
              render: (f) => formatearPrecio(totalFacturaSinIva(f)),
            },
            {
              key: 'total',
              label: 'Total (con IVA)',
              sortValue: (f) => totalFactura(f),
              render: (f) => formatearPrecio(totalFactura(f)),
            },
            {
              key: 'estado_cobro',
              label: 'Estado',
              render: (f) => (
                <span className="flex items-center gap-1.5">
                  {f.estado_cobro === 'Vencida' && <AlertTriangle size={13} className="text-red-600" />}
                  <Badge variant={VARIANTE_ESTADO[f.estado_cobro] ?? 'default'}>{f.estado_cobro}</Badge>
                </span>
              ),
            },
            {
              key: 'acciones',
              label: '',
              sortable: false,
              render: (f) => (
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
              ),
            },
          ]}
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
