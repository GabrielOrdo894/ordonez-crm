import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Eye, Copy, Check, X } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { useToast } from '../../../hooks/useToast';
import { useConfirmar } from '../../../hooks/useConfirm';
import { useSeleccionMultiple } from '../../../hooks/useSeleccionMultiple';
import { Table } from '../../../components/ui/Table';
import { Select } from '../../../components/ui/Select';
import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import { Badge } from '../../../components/ui/Badge';
import { KpiRow } from '../../../components/ui/Kpi';
import { CabeceraContable } from '../../contabilidad/CabeceraContable';
import { BotonExportar } from '../../../components/ui/BotonExportar';
import { BulkActionsBar } from '../../../components/ui/BulkActionsBar';
import { AccionesFila, type AccionRapida } from '../../../components/ui/AccionesFila';
import { fechaCorta, hoyLocalIso } from '../../../lib/fechas';
import { formatearPrecio, formatearPrecioEntero } from '../lineas';
import { registrarAsientoGasto, rectificarAsientos } from '../../../lib/asientosContables';
import { esKilometrico, mensajeFaltanDatos, validarGasto } from './validarGasto';
import { GRUPOS_CATEGORIA } from './categorias';
import type { Gasto } from './types';
import { GastoForm } from './GastoForm';
import { GastoResumen } from './GastoResumen';
import { VistaPreviaAdjunto } from './VistaPreviaAdjunto';

const PAISES_FILTRO = ['Todos', 'España', 'Francia'];
const SIN_CATEGORIZAR = '__sin_categorizar__';
const ESTADOS_FILTRO = ['Todos', 'Por completar', 'Pagados'];

// Un gasto pendiente se completa en el formulario; el de kilometraje se confirma directamente.
function textoCompletar(g: Gasto) {
  if (g.km != null) return 'Confirmar kilometraje';
  return esKilometrico(g) ? 'Completar km' : 'Completar registro';
}

// Kilometraje y amortizaciones no llevan ticket (validarGasto tampoco lo pide).
function necesitaJustificante(g: Gasto) {
  return !esKilometrico(g) && g.cuenta_contable !== '681';
}

function totalConIva(g: Gasto) {
  return (g.importe_base ?? 0) + (g.importe_iva ?? 0);
}

// Cuentas del grupo "Immobilisations" del picker — comprar un activo así como Gasto normal no lo
// da de alta solo en el registro de Inmovilizado (Fiscalidad → Inmovilizado, paso manual aparte);
// si se olvida, el bilan y la Liasse Fiscale (que solo leen ese registro, nunca las cuentas 20/21/23
// del libro diario) quedan descuadrados en silencio por el precio de compra (hallazgo real,
// auditoría 2026-09-08). Sin automatizar la creación del activo a propósito — sigue siendo una
// decisión manual (duración de amortización, etc.) — pero al menos queda visible aquí, igual que
// "Sin categorizar" para la cuenta de espera 471.
const CUENTAS_INMOVILIZADO = new Set(
  GRUPOS_CATEGORIA.find((g) => g.id === 'immobilisations')?.cuentas ?? [],
);

export default function GastosPage() {
  const toast = useToast();
  const confirmar = useConfirmar();
  const queryClient = useQueryClient();
  const [busqueda, setBusqueda] = useState('');
  const [filtroPais, setFiltroPais] = useState('Todos');
  const [filtroCategoria, setFiltroCategoria] = useState('Todas');
  const [filtroEstado, setFiltroEstado] = useState('Todos');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [gastoSeleccionado, setGastoSeleccionado] = useState<Gasto | null>(null);
  const [gastoEnResumen, setGastoEnResumen] = useState<Gasto | null>(null);
  const [duplicandoDesde, setDuplicandoDesde] = useState<Gasto | null>(null);
  const [creandoNuevo, setCreandoNuevo] = useState(false);
  const [confirmandoPago, setConfirmandoPago] = useState<Gasto | null>(null);
  const [previsualizando, setPrevisualizando] = useState<string | null>(null);
  const { seleccion, toggleFila, toggleTodas, limpiar } = useSeleccionMultiple();

  const { data: gastos, isLoading } = useQuery({
    queryKey: ['gastos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('gastos')
        .select('*')
        .order('fecha', { ascending: false });
      if (error) throw error;
      return data as Gasto[];
    },
  });

  // Enlace directo a un gasto (p. ej. desde el desglose de la CA3 en Fiscalidad → TVA): abre su resumen.
  const location = useLocation();
  const verGastoId = (location.state as { verGastoId?: string } | null)?.verGastoId;
  useEffect(() => {
    if (!verGastoId || !gastos) return;
    const encontrado = gastos.find((g) => g.id === verGastoId);
    if (encontrado) setGastoEnResumen(encontrado);
  }, [verGastoId, gastos]);

  // Antes de borrar un gasto ya contabilizado (Francia) hay que rectificar su asiento — si no, el
  // gasto desaparece del CRM pero el asiento se queda huérfano para siempre en el libro diario
  // (asientos_contables es insert-only, sin política de update/delete; bug real corregido
  // 2026-08-18). rectificarAsientos no hace nada si el gasto nunca tuvo asiento (p. ej. seguía
  // pendiente de revisar), así que es seguro llamarla siempre que sea de Francia.
  async function rectificarSiHaceFalta(g: Gasto) {
    if (g.pais !== 'Francia') return;
    await rectificarAsientos('gasto', g.id, 'creacion');
  }

  // Best-effort: ni el borrado individual ni el masivo limpiaban el justificante en el bucket
  // privado 'justificantes' al eliminar el gasto — se quedaba huérfano para siempre, a diferencia
  // de la purga RGPD (ClientePrivacidadTab.tsx), que sí lo hace. Un fallo aquí no debe impedir el
  // borrado del gasto en sí. Hallazgo real, auditoría 2026-09-21.
  async function borrarJustificanteSiHay(rutas: (string | null)[]) {
    const validas = rutas.filter((r): r is string => !!r);
    if (validas.length === 0) return;
    const { error } = await supabase.storage.from('justificantes').remove(validas);
    if (error)
      console.warn('No se pudieron borrar todos los justificantes en Storage:', error.message);
  }

  // movimientos_banco.gasto_id apunta a gastos sin ON DELETE: un gasto creado o enlazado desde el
  // banco no se podía borrar. Se suelta antes el movimiento — 'Pendiente' al eliminar el gasto (se
  // puede volver a vincular), 'Ignorado' al rechazar uno pendiente (el pago no era un gasto de la
  // empresa, p. ej. una transferencia interna).
  async function liberarMovimientosBanco(gastoIds: string[], estado: 'Pendiente' | 'Ignorado') {
    const { error } = await supabase
      .from('movimientos_banco')
      .update({ estado, gasto_id: null })
      .in('gasto_id', gastoIds);
    if (error) throw error;
    // Un movimiento que pagaba varios gastos (movimientos_banco_enlaces) vuelve a Pendiente: ya no
    // cuadra con el banco y hay que revisarlo.
    const { data: enlaces, error: errorEnlaces } = await supabase
      .from('movimientos_banco_enlaces')
      .delete()
      .in('gasto_id', gastoIds)
      .select('movimiento_id');
    if (errorEnlaces) throw errorEnlaces;
    const movimientos = (enlaces ?? []).map((e) => e.movimiento_id as string);
    if (movimientos.length > 0) {
      const { error: errorEstado } = await supabase
        .from('movimientos_banco')
        .update({ estado: 'Pendiente' })
        .in('id', movimientos);
      if (errorEstado) throw errorEstado;
    }
  }

  const eliminarMutation = useMutation({
    mutationFn: async (g: Gasto) => {
      await rectificarSiHaceFalta(g);
      await liberarMovimientosBanco([g.id], 'Pendiente');
      const { error } = await supabase.from('gastos').delete().eq('id', g.id);
      if (error) throw error;
      await borrarJustificanteSiHay([g.adjunto_url]);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gastos'] });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      toast.success('Gasto eliminado');
    },
    onError: (error) => toast.error(error.message),
  });

  const eliminarVariosMutation = useMutation({
    mutationFn: async (seleccionados: Gasto[]) => {
      for (const g of seleccionados) {
        await rectificarSiHaceFalta(g);
      }
      await liberarMovimientosBanco(
        seleccionados.map((g) => g.id),
        'Pendiente',
      );
      const { error } = await supabase
        .from('gastos')
        .delete()
        .in(
          'id',
          seleccionados.map((g) => g.id),
        );
      if (error) throw error;
      await borrarJustificanteSiHay(seleccionados.map((g) => g.adjunto_url));
    },
    onSuccess: (_data, seleccionados) => {
      queryClient.invalidateQueries({ queryKey: ['gastos'] });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      toast.success(`${seleccionados.length} gasto(s) eliminado(s)`);
      limpiar();
    },
    onError: (error) => toast.error(error.message),
  });

  // Confirma un gasto de kilometraje automático como real: pasa a 'pagado' y, si es de Francia,
  // genera su asiento contable ahora — nunca antes, para que un gasto rechazado no deje rastro en
  // el libro diario (ver crearGastoKilometricoPendiente.ts).
  const registrarPagoMutation = useMutation({
    mutationFn: async (g: Gasto) => {
      const faltan = validarGasto({ ...g, proveedorIdentificador: null });
      if (faltan.length > 0) throw new Error(mensajeFaltanDatos(faltan));
      const { error } = await supabase
        .from('gastos')
        .update({ estado_gasto: 'pagado' })
        .eq('id', g.id);
      if (error) throw error;
      if (g.pais === 'Francia') {
        try {
          await registrarAsientoGasto({
            id: g.id,
            fecha: g.fecha,
            descripcion: g.descripcion,
            proveedor: g.proveedor,
            cuenta_contable: g.cuenta_contable,
            importe_base: g.importe_base ?? 0,
            importe_iva: g.importe_iva ?? 0,
            tipo_iva: g.tipo_iva,
            km: g.km,
          });
        } catch (errorAsiento) {
          // Sin asiento no puede quedar "pagado": se devuelve a pendiente para reintentarlo, en vez
          // de un gasto pagado fuera del libro diario (auditoría contable 2026-09-29).
          const { error: errorVuelta } = await supabase
            .from('gastos')
            .update({ estado_gasto: 'pendiente' })
            .eq('id', g.id);
          if (errorVuelta) throw errorVuelta;
          throw errorAsiento;
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gastos'] });
      queryClient.invalidateQueries({ queryKey: ['gastos', 'kilometrico-pendiente'] });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      toast.success('Gasto registrado como pagado');
    },
    onError: (error) => toast.error(error.message),
  });

  // Kilometraje: se confirma directamente (sus datos los calcula el sistema). Cualquier otro pendiente
  // (foto de ticket de /rapido, pago detectado por el banco) llega sin proveedor, cuenta o importe
  // revisados — antes se confirmaba igual y entraba al libro diario incompleto; ahora abre el
  // formulario, que valida los datos legales antes de registrarlo (validarGasto, 2026-09-29).
  const registrarPago = (g: Gasto) => {
    if (g.km != null) registrarPagoMutation.mutate(g);
    else setConfirmandoPago(g);
  };

  // Rechazar borra la fila sin dejar rastro (p.ej. porque la visita fue con la furgoneta, no con
  // el vehículo del cálculo) — nunca llegó a generar asiento, así que no hay nada que rectificar.
  const rechazarPendienteMutation = useMutation({
    mutationFn: async (id: string) => {
      await liberarMovimientosBanco([id], 'Ignorado');
      const { error } = await supabase.from('gastos').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['gastos'] });
      queryClient.invalidateQueries({ queryKey: ['gastos', 'kilometrico-pendiente'] });
      toast.success('Gasto rechazado');
    },
    onError: (error) => toast.error(error.message),
  });

  // Pregunta antes: borra la fila al momento y el botón está pegado a «Confirmar» (2026-12-29).
  const rechazarPendiente = async (g: Gasto) => {
    const ok = await confirmar({
      titulo: 'Rechazar gasto',
      mensaje: `¿Seguro que quieres rechazar "${g.descripcion ?? g.proveedor ?? 'este gasto'}" (${formatearPrecio(totalConIva(g))})? Se borra y no se puede recuperar.`,
      textoConfirmar: 'Rechazar',
    });
    if (ok) rechazarPendienteMutation.mutate(g.id);
  };

  const categoriasDisponibles = useMemo(() => {
    const set = new Set((gastos ?? []).map((g) => g.categoria).filter((c): c is string => !!c));
    return ['Todas', SIN_CATEGORIZAR, ...Array.from(set).sort()];
  }, [gastos]);

  const filtrados = useMemo(() => {
    if (!gastos) return [];
    const q = busqueda.trim().toLowerCase();
    // Orden aplicado aquí y no solo en el queryFn: la queryKey la comparten otras pantallas sin el
    // mismo .order() y Tanstack Query cachea el resultado de la primera que carga (mismo bug ya
    // corregido en Facturas/Presupuestos; hallazgo real de Gabriel 2026-09-25).
    const ordenados = [...gastos].sort(
      (a, b) =>
        (b.fecha ?? '').localeCompare(a.fecha ?? '') ||
        (b.created_at ?? '').localeCompare(a.created_at ?? ''),
    );
    return ordenados.filter((g) => {
      if (filtroPais !== 'Todos' && g.pais !== filtroPais) return false;
      if (filtroCategoria === SIN_CATEGORIZAR) {
        if (g.cuenta_contable) return false;
      } else if (filtroCategoria !== 'Todas' && g.categoria !== filtroCategoria) {
        return false;
      }
      if (filtroEstado === 'Por completar' && g.estado_gasto !== 'pendiente') return false;
      if (filtroEstado === 'Pagados' && g.estado_gasto !== 'pagado') return false;
      if (desde && (!g.fecha || g.fecha < desde)) return false;
      if (hasta && (!g.fecha || g.fecha > hasta)) return false;
      if (q && !`${g.descripcion ?? ''} ${g.proveedor ?? ''}`.toLowerCase().includes(q))
        return false;
      return true;
    });
  }, [gastos, busqueda, filtroPais, filtroCategoria, filtroEstado, desde, hasta]);

  const kpis = useMemo(() => {
    const todos = gastos ?? [];
    // Hora local (a las 00:00-02:00 del día 1, toISOString daba el mes anterior) y sin pendientes de
    // revisar en los importes: todavía no son gasto real ni deducen IVA (auditoría 2026-09-29).
    const hoyMes = hoyLocalIso().slice(0, 7);
    const reales = todos.filter((g) => g.estado_gasto !== 'pendiente');
    const totalEsteMes = reales
      .filter((g) => g.fecha?.slice(0, 7) === hoyMes)
      .reduce((s, g) => s + totalConIva(g), 0);
    const totalBase = reales.reduce((s, g) => s + (g.importe_base ?? 0), 0);
    const totalIvaDeducible = reales.reduce((s, g) => s + (g.importe_iva ?? 0), 0);
    // Gastos sin cuenta contable asignada caen en la cuenta de espera 471 en el libro diario y
    // desajustan el compte de résultat — este contador ayuda a que no se acumulen sin revisar.
    const sinCategorizar = todos.filter((g) => !g.cuenta_contable).length;
    const pendientesRevisar = todos.filter((g) => g.estado_gasto === 'pendiente').length;
    const inmovilizadoSinVincular = todos.filter(
      (g) => g.cuenta_contable && CUENTAS_INMOVILIZADO.has(g.cuenta_contable) && !g.inmovilizado_id,
    ).length;
    return [
      { label: 'Total gastos', valor: todos.length },
      { label: 'Total este mes', valor: `${formatearPrecioEntero(totalEsteMes)}` },
      { label: 'Base deducible', valor: `${formatearPrecioEntero(totalBase)}` },
      {
        label: 'IVA deducible',
        valor: `${formatearPrecioEntero(totalIvaDeducible)}`,
        acento: true,
      },
      { label: 'Sin categorizar', valor: sinCategorizar, acento: sinCategorizar > 0 },
      { label: 'Por completar', valor: pendientesRevisar, acento: pendientesRevisar > 0 },
      ...(inmovilizadoSinVincular > 0
        ? [{ label: 'Inmovilizado sin vincular', valor: inmovilizadoSinVincular, acento: true }]
        : []),
    ];
  }, [gastos]);

  const handleEliminar = async (g: Gasto) => {
    if (!(await confirmar(`¿Eliminar el gasto "${g.descripcion ?? g.proveedor ?? ''}"?`))) return;
    eliminarMutation.mutate(g);
  };

  if (creandoNuevo) {
    return <GastoForm onClose={() => setCreandoNuevo(false)} gasto={null} />;
  }
  if (confirmandoPago) {
    return (
      <GastoForm onClose={() => setConfirmandoPago(null)} gasto={confirmandoPago} confirmarPago />
    );
  }
  if (gastoSeleccionado) {
    return <GastoForm onClose={() => setGastoSeleccionado(null)} gasto={gastoSeleccionado} />;
  }
  if (duplicandoDesde) {
    return (
      <GastoForm
        onClose={() => setDuplicandoDesde(null)}
        gasto={null}
        duplicarDesde={duplicandoDesde}
      />
    );
  }

  return (
    <div>
      <CabeceraContable
        titulo="Libro de Gastos"
        descripcion="Todos los gastos van a la EURL, también los de España. Los pendientes no tienen asiento ni cuentan en los totales hasta confirmarse."
      />
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por descripción o proveedor"
            className="w-full border border-gray-200 rounded-sm pl-8 pr-2.5 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </div>
        <span className="text-sm text-gray-500 ml-auto mr-2">{filtrados.length} gastos</span>
        <BotonExportar
          nombreArchivo="libro_gastos.csv"
          filas={filtrados}
          columnas={[
            { key: 'fecha', label: 'Fecha' },
            { key: 'descripcion', label: 'Descripción' },
            { key: 'proveedor', label: 'Proveedor' },
            { key: 'categoria', label: 'Categoría' },
            { key: 'pais', label: 'País' },
            { key: 'cuenta_contable', label: 'Cuenta contable' },
            {
              key: 'base',
              label: 'Base (sin IVA)',
              valor: (g) => (g.importe_base ?? 0).toFixed(2),
            },
            { key: 'iva', label: 'IVA deducible', valor: (g) => (g.importe_iva ?? 0).toFixed(2) },
            { key: 'total', label: 'Total (con IVA)', valor: (g) => totalConIva(g).toFixed(2) },
            { key: 'num_factura_proveedor', label: 'Nº factura proveedor' },
          ]}
        />
        <Button onClick={() => setCreandoNuevo(true)} className="px-4 py-2 text-sm">
          + Nuevo gasto
        </Button>
      </div>

      <div className="flex items-end gap-2 mb-4 flex-wrap">
        <Select
          label="País"
          options={PAISES_FILTRO.map((p) => ({ value: p, label: p }))}
          value={filtroPais}
          onChange={(e) => setFiltroPais(e.target.value)}
          className="w-36"
        />
        <Select
          label="Estado"
          options={ESTADOS_FILTRO.map((e) => ({ value: e, label: e }))}
          value={filtroEstado}
          onChange={(e) => setFiltroEstado(e.target.value)}
          className="w-44"
        />
        <Select
          label="Categoría"
          options={categoriasDisponibles.map((c) => ({
            value: c,
            label: c === SIN_CATEGORIZAR ? '— Sin categorizar —' : c,
          }))}
          value={filtroCategoria}
          onChange={(e) => setFiltroCategoria(e.target.value)}
          className="w-56"
        />
        <Input
          label="Fecha desde"
          type="date"
          value={desde}
          onChange={(e) => setDesde(e.target.value)}
          className="w-40"
        />
        <Input
          label="Fecha hasta"
          type="date"
          value={hasta}
          onChange={(e) => setHasta(e.target.value)}
          className="w-40"
        />
      </div>

      <KpiRow items={kpis} />

      <BulkActionsBar
        count={seleccion.size}
        onCancelar={limpiar}
        acciones={[
          {
            label: 'Eliminar',
            variant: 'danger',
            onClick: async () => {
              if (!(await confirmar(`¿Eliminar ${seleccion.size} gasto(s)?`))) return;
              const seleccionados = (gastos ?? []).filter((g) => seleccion.has(g.id));
              eliminarVariosMutation.mutate(seleccionados);
            },
            disabled: eliminarVariosMutation.isPending,
          },
        ]}
      />

      <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
        <Table
          cabecera="suave"
          loading={isLoading}
          data={filtrados}
          emptyMessage="No hay gastos registrados"
          onRowClick={(g) => setGastoEnResumen(g)}
          seleccion={seleccion}
          onToggleFila={toggleFila}
          onToggleTodas={toggleTodas}
          columns={[
            { key: 'fecha', label: 'Fecha', render: (g) => fechaCorta(g.fecha) },
            {
              key: 'descripcion',
              label: 'Descripción',
              render: (g) => (
                <div>
                  <p className="font-medium text-gray-900">{g.descripcion || '—'}</p>
                  <p className="text-xs text-gray-500">{g.proveedor}</p>
                </div>
              ),
            },
            { key: 'categoria', label: 'Categoría' },
            { key: 'pais', label: 'País' },
            { key: 'cuenta_contable', label: 'Cuenta' },
            {
              key: 'estado_gasto',
              label: 'Estado',
              // Insignias en lugar de avisos escritos en la descripción (petición de Gabriel 2026-11-04).
              render: (g) => (
                <div className="flex flex-col items-start gap-1">
                  {g.estado_gasto === 'pendiente' && (
                    <Badge variant="pendiente">
                      {g.km != null
                        ? 'Kilometraje por confirmar'
                        : esKilometrico(g)
                          ? 'Faltan los km'
                          : 'Por completar'}
                    </Badge>
                  )}
                  {necesitaJustificante(g) && !g.adjunto_url && (
                    <Badge variant="en-espera">Sin justificante</Badge>
                  )}
                </div>
              ),
            },
            {
              key: 'base',
              label: 'Base (sin IVA)',
              sortValue: (g) => g.importe_base ?? 0,
              render: (g) => formatearPrecio(g.importe_base ?? 0),
            },
            {
              key: 'total',
              label: 'Total (con IVA)',
              sortValue: (g) => totalConIva(g),
              render: (g) => formatearPrecio(totalConIva(g)),
            },
            {
              key: 'adjunto',
              label: 'Justificante',
              sortable: false,
              render: (g) =>
                g.adjunto_url ? (
                  <button
                    onClick={async (e) => {
                      e.stopPropagation();
                      const { data, error } = await supabase.storage
                        .from('justificantes')
                        .createSignedUrl(g.adjunto_url!, 3600);
                      if (error) {
                        toast.error(error.message);
                        return;
                      }
                      setPrevisualizando(data.signedUrl);
                    }}
                    className="flex items-center gap-1 text-gray-500 hover:text-brand"
                  >
                    <Eye size={15} />
                    <span className="text-xs">Ver</span>
                  </button>
                ) : (
                  <span className="text-gray-300 text-xs">—</span>
                ),
            },
            {
              key: 'acciones',
              label: '',
              sortable: false,
              render: (g) => {
                const rapidas: AccionRapida[] =
                  g.estado_gasto === 'pendiente'
                    ? [
                        {
                          icon: Check,
                          label: textoCompletar(g),
                          tono: 'brand',
                          onClick: () => registrarPago(g),
                        },
                        {
                          icon: X,
                          label: 'Rechazar',
                          tono: 'peligro',
                          onClick: () => rechazarPendiente(g),
                        },
                      ]
                    : [
                        {
                          icon: Copy,
                          label: 'Duplicar',
                          tono: 'neutro',
                          onClick: () => setDuplicandoDesde(g),
                        },
                      ];
                return (
                  <AccionesFila
                    rapidas={rapidas}
                    menu={[
                      ...(g.estado_gasto === 'pendiente'
                        ? [
                            { label: textoCompletar(g), onClick: () => registrarPago(g) },
                            {
                              label: 'Rechazar',
                              onClick: () => rechazarPendiente(g),
                              destructivo: true,
                            },
                          ]
                        : []),
                      { label: 'Editar', onClick: () => setGastoSeleccionado(g) },
                      { label: 'Duplicar', onClick: () => setDuplicandoDesde(g) },
                      { label: 'Eliminar', onClick: () => handleEliminar(g), destructivo: true },
                    ]}
                  />
                );
              },
            },
          ]}
        />
      </div>

      <GastoResumen
        gasto={gastoEnResumen}
        onClose={() => setGastoEnResumen(null)}
        textoModificar={
          gastoEnResumen?.estado_gasto === 'pendiente' ? textoCompletar(gastoEnResumen) : undefined
        }
        onModificar={() => {
          if (gastoEnResumen?.estado_gasto === 'pendiente') registrarPago(gastoEnResumen);
          else setGastoSeleccionado(gastoEnResumen);
          setGastoEnResumen(null);
        }}
      />
      <VistaPreviaAdjunto url={previsualizando} onClose={() => setPrevisualizando(null)} />
    </div>
  );
}
