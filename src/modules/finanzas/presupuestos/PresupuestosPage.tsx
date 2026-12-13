import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Search,
  Check,
  Send,
  RotateCcw,
  Download,
  Archive,
  Pencil,
  MailPlus,
  Euro,
  Receipt,
  FileSignature,
  Plus,
  Columns2,
  Rows3,
  X,
} from 'lucide-react';
import JSZip from 'jszip';
import { supabase } from '../../../lib/supabase';
import { notaSistema } from '../../../lib/notaSistema';
import { sincronizarPipelineCliente } from '../../../lib/pipelineSync';
import {
  generarPdfPresupuesto,
  generarPdfPresupuestoBlob,
  generarPdfPresupuestoTraducido,
} from '../../../lib/generarPdfPresupuesto';
import { conAvisoDescarga } from '../../../lib/conAvisoDescarga';
import { mensajeError } from '../../../lib/mensajeError';
import { fechaCorta, hoyLocalIso } from '../../../lib/fechas';
import { numeroOrdenable } from '../../../lib/numeracion';
import { registrarEvento } from '../../../lib/eventos';
import { registrarEtapaPresupuestoConBackfill } from '../../../lib/funnelTracking';
import { congelarTerminosCondiciones } from '../../../lib/terminos';
import { DocumentoDetalleInline, type TipoDocumento } from '../DocumentoDetalleInline';
import { useAuth } from '../../../hooks/useAuth';
import { useToast } from '../../../hooks/useToast';
import { useConfirmar } from '../../../hooks/useConfirm';
import { useSeleccionMultiple } from '../../../hooks/useSeleccionMultiple';
import { Table, type Column } from '../../../components/ui/Table';
import { Badge } from '../../../components/ui/Badge';
import { Select } from '../../../components/ui/Select';
import { Input } from '../../../components/ui/Input';
import { Button } from '../../../components/ui/Button';
import { BulkActionsBar } from '../../../components/ui/BulkActionsBar';
import { AccionesFila, type AccionRapida } from '../../../components/ui/AccionesFila';
import type { AccionMenu } from '../../../components/ui/DropdownMenu';
import { DescargarZipModal } from '../../../components/ui/DescargarZipModal';
import {
  ESTADOS_PRESUPUESTO,
  TIPOS_PRESUPUESTO,
  calcularTotalesRango,
  porcentajeIva,
} from './types';
import {
  ETIQUETA_SUBFILTRO,
  calcularKpis,
  cobradoPorPresupuesto,
  cumpleSubfiltro,
  diasValidez,
  esNormal,
  faseCobro,
  paisCodigo,
  totalConIva as totalPresupuesto,
  totalSinIva as totalPresupuestoSinIva,
  type ContextoKpis,
  type PagoConFactura,
  type PaisCodigo,
  type Subfiltro,
} from './listaKpis';
import { KpisPresupuestos } from './KpisPresupuestos';
import { VistasGuardadas, type FiltrosLista } from './VistasGuardadas';
import { RelanzarModal } from './RelanzarModal';
import { formatearPrecio, formatearRangoPrecio } from '../lineas';
import type { Linea } from '../lineas';
import type { Presupuesto } from './types';
import { PresupuestoForm } from './PresupuestoForm';
import { CrearAcompteModal } from './CrearAcompteModal';
import { IniciarPresupuestoPage } from './IniciarPresupuestoPage';
import type { InicioPresupuesto } from './IniciarPresupuestoPage';
import { FacturaForm } from '../facturas/FacturaForm';
import { SELECT_FACTURAS_COBRO, type FacturaParaCobro } from './estadoCobro';
import {
  descargarDocumentoFirmado,
  cancelarFirmasPendientes,
  tieneFirmaPendiente,
} from '../../../lib/documenso';
import { invalidarPresupuesto, marcarVersionEnCursoAceptada } from './versionesAcciones';
import { normalizarNombre } from '../../clientes/types';

const ESTADOS_FILTRO = ['Todos', ...ESTADOS_PRESUPUESTO];
const TIPOS_FILTRO = [{ value: 'Todos', label: 'Todos' }, ...TIPOS_PRESUPUESTO];
const PAISES_FILTRO = [
  { value: 'Todos', label: 'Todos' },
  { value: 'España', label: 'España' },
  { value: 'Francia', label: 'Francia' },
];

const VARIANTE_ESTADO: Record<
  string,
  'pendiente' | 'confirmada' | 'realizada' | 'cancelada' | 'default'
> = {
  Borrador: 'default',
  Pendiente: 'pendiente',
  Aceptado: 'realizada',
  Rechazado: 'cancelada',
};

const NOMBRE_PAIS: Record<PaisCodigo, string> = { FR: 'Francia', ES: 'España' };
const ESTADOS_SEGMENTO = ['Todos', ...ESTADOS_PRESUPUESTO];
const ETIQUETA_ESTADO: Record<string, string> = {
  Todos: 'Todos',
  Borrador: 'Borradores',
  Pendiente: 'Pendientes',
  Aceptado: 'Aceptados',
  Rechazado: 'Rechazados',
};

function EtiquetaPais({ c, onClick }: { c: PaisCodigo; onClick?: () => void }) {
  const clase = `inline-grid place-items-center min-w-[26px] h-[18px] px-1.5 rounded-[5px] text-[10px] font-semibold tracking-wide ${
    c === 'FR' ? 'bg-[#e8eef8] text-[#1e3a6e]' : 'bg-[#f8ece4] text-[#8a3b12]'
  }`;
  if (!onClick) return <span className={clase}>{c}</span>;
  return (
    <button
      type="button"
      title={`Ver solo ${NOMBRE_PAIS[c]}`}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className={`${clase} hover:ring-1 hover:ring-current`}
    >
      {c}
    </button>
  );
}

function Segmentos<T extends string>({
  opciones,
  valor,
  onChange,
  etiqueta,
}: {
  opciones: { value: T; label: React.ReactNode }[];
  valor: T;
  onChange: (v: T) => void;
  etiqueta: string;
}) {
  return (
    <div role="group" aria-label={etiqueta} className="inline-flex border border-gray-200 rounded-sm overflow-hidden bg-surface">
      {opciones.map((o, i) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={valor === o.value}
          onClick={() => onChange(o.value)}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-sm ${i > 0 ? 'border-l border-gray-200' : ''} ${
            valor === o.value ? 'bg-brand-light text-brand font-medium' : 'text-gray-600 hover:bg-gray-50'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

type FacturarDesde = { presupuesto: Presupuesto; lineaAcompte?: Linea; fechaAcompte?: string };

export default function PresupuestosPage() {
  const { user } = useAuth();
  const toast = useToast();
  const confirmar = useConfirmar();
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [busqueda, setBusqueda] = useState('');
  const [filtroEstado, setFiltroEstado] = useState('Todos');
  const [filtroTipo, setFiltroTipo] = useState('Todos');
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  // Diseño «Dos países» (2026-12-12): vista por país o juntos, un solo país, y filtro de fase desde los KPIs.
  const [modo, setModo] = useState<'pais' | 'juntos'>('pais');
  const [solo, setSolo] = useState<PaisCodigo | null>(null);
  const [subfiltro, setSubfiltro] = useState<Subfiltro | null>(null);
  const [relanzando, setRelanzando] = useState<Presupuesto | null>(null);
  const [presupuestoSeleccionado, setPresupuestoSeleccionado] = useState<Presupuesto | null>(null);
  const [creandoNuevo, setCreandoNuevo] = useState(false);
  const [inicioPresupuesto, setInicioPresupuesto] = useState<InicioPresupuesto | null>(null);
  const [facturandoDesde, setFacturandoDesde] = useState<FacturarDesde | null>(null);
  const [creandoDesdeOrientativo, setCreandoDesdeOrientativo] = useState<Presupuesto | null>(null);
  const [creandoAcompte, setCreandoAcompte] = useState<Presupuesto | null>(null);
  const [viendoId, setViendoId] = useState<string | null>(null);
  // Aviso de cobro del plan de pago (campana): abre el presupuesto con el acompte de ese plazo.
  const [acomptePlazo, setAcomptePlazo] = useState<number | undefined>(undefined);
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
    if (tipo === 'presupuesto') {
      setViendoId(id);
    } else {
      navigate('/finanzas/facturas', { state: { verDocId: id, verDocTipo: 'factura' } });
    }
  };

  useEffect(() => {
    const st = location.state as {
      verDocId?: string;
      verDocTipo?: TipoDocumento;
      crearAcomptePlazo?: number;
    } | null;
    if (st?.verDocTipo === 'presupuesto' && st.verDocId) {
      setViendoId(st.verDocId);
      setAcomptePlazo(st.crearAcomptePlazo);
      window.history.replaceState({}, '');
    }
  }, [location.state]);

  // Refresco automático al entrar en Presupuestos — detecta si algún Borrador se mandó ya por
  // email (PDF adjunto con el número en el nombre del fichero) y lo marca Pendiente solo, mismo
  // patrón que SolicitudesPage.tsx. Silencioso si falla, no bloquea la carga de la página.
  useEffect(() => {
    supabase.functions.invoke('revisar-gmail').then(({ error }) => {
      if (error) {
        console.error('Revisión automática de presupuestos enviados:', error.message);
        return;
      }
      queryClient.invalidateQueries({ queryKey: ['presupuestos'] });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if ((location.state as { autoCrear?: boolean } | null)?.autoCrear) {
      setCreandoNuevo(true);
      window.history.replaceState({}, '');
    }
  }, [location.state]);

  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';

  // La queryKey ['presupuestos'] la comparten ~7 pantallas más (dashboards, pipeline, clientes,
  // planning...), cada una con su propio queryFn — Tanstack Query solo ejecuta el queryFn de quien
  // llega primero y cachea ese resultado para el resto, así que el orden no puede depender de este
  // queryFn (bug real corregido 2026-08-31: entrar antes a otra pantalla dejaba esta tabla
  // desordenada hasta el siguiente refetch). Se ordena aparte, en el propio componente.
  // Cobros de las facturas de cada presupuesto → "Primer pago recibido" / "Pagado" en la columna
  // Estado (petición 2026-09-26). queryKey propia: solo 4 columnas.
  const { data: facturasCobro } = useQuery({
    queryKey: ['facturas', 'cobro-por-presupuesto'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('facturas')
        .select(SELECT_FACTURAS_COBRO)
        .is('eliminado_en', null)
        .not('presupuesto_id', 'is', null);
      if (error) throw error;
      return data as FacturaParaCobro[];
    },
  });

  // Lo cobrado de cada presupuesto para los KPIs de fase: pagos no anulados de sus facturas (nunca la fecha de la
  // factura). queryKey propia: el select no coincide con el de ninguna otra pantalla.
  const { data: pagosCobro } = useQuery({
    queryKey: ['pagos_factura', 'por-presupuesto'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos_factura')
        .select('monto, facturas!inner(presupuesto_id, tipo, eliminado_en)')
        .is('anulado_en', null)
        .is('facturas.eliminado_en', null)
        .not('facturas.presupuesto_id', 'is', null);
      if (error) throw error;
      // PostgREST devuelve un único objeto en el embed (FK many-to-one), TS lo infiere como array.
      return data as unknown as PagoConFactura[];
    },
  });

  const { data: presupuestosSinOrdenar, isLoading } = useQuery({
    queryKey: ['presupuestos'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos')
        .select('*')
        .is('eliminado_en', null);
      if (error) throw error;
      return data as Presupuesto[];
    },
  });
  const presupuestos = useMemo(
    () =>
      presupuestosSinOrdenar
        ? [...presupuestosSinOrdenar].sort(
            (a, b) => numeroOrdenable(b.numero) - numeroOrdenable(a.numero),
          )
        : presupuestosSinOrdenar,
    [presupuestosSinOrdenar],
  );

  // Avisa sin bloquear si Documenso no pudo cancelar algún enlace de firma (2026-12-10).
  const avisarCancelacionFirma = (avisos: string[]) => {
    if (avisos.length > 0)
      toast.warning(
        `No se pudo cancelar el enlace de firma en Documenso (cancélalo a mano): ${avisos.join(' · ')}`,
      );
  };

  const eliminarMutation = useMutation({
    mutationFn: async (p: Presupuesto) => {
      const { error } = await supabase
        .from('presupuestos')
        .update({ eliminado_en: new Date().toISOString(), eliminado_por: nombreUsuarioActual })
        .eq('id', p.id);
      if (error) throw error;
      return cancelarFirmasPendientes([p], 'Presupuesto eliminado en el CRM');
    },
    onSuccess: (avisos) => {
      queryClient.invalidateQueries({ queryKey: ['presupuestos'] });
      toast.success('Presupuesto movido a la papelera');
      avisarCancelacionFirma(avisos);
    },
    onError: (error) => toast.error(error.message),
  });

  const cambiarEstadoMutation = useMutation({
    mutationFn: async ({ p, estado }: { p: Presupuesto; estado: string }) => {
      // Un presupuesto firmado por el cliente es un contrato: no vuelve a Borrador ni a Pendiente
      // (antes se podía con un clic y seguía marcado como firmado — auditoría 2026-10-01).
      if (p.firmado && (estado === 'Borrador' || estado === 'Pendiente')) {
        throw new Error(
          `El presupuesto ${p.numero ?? ''} está firmado por el cliente: no puede volver a ${estado}.`,
        );
      }
      const { error } = await supabase.from('presupuestos').update({ estado }).eq('id', p.id);
      if (error) throw error;
      // Congela los T&C al aceptar (no solo al enviar a firmar por Documenso) — cubre también el
      // caso de aceptación manual sin firma electrónica, para que el documento quede fijado en
      // el momento del acuerdo aunque Configuración cambie después.
      if (estado === 'Aceptado') {
        await congelarTerminosCondiciones(p);
        await marcarVersionEnCursoAceptada(p.id);
      }
      if (p.visita_id) {
        await notaSistema(
          p.visita_id,
          `Presupuesto ${p.numero} marcado como ${estado} por ${nombreUsuarioActual}`,
        );
      }
      await registrarEvento('presupuesto', p.id, `Marcado como ${estado}`);
      await registrarEtapaPresupuestoConBackfill(estado, p.id);
      await sincronizarPipelineCliente(p.cliente_tel);
      return estado === 'Rechazado'
        ? cancelarFirmasPendientes([p], 'Presupuesto rechazado')
        : [];
    },
    onSuccess: (avisos, { p }) => {
      invalidarPresupuesto(queryClient, p.id);
      toast.success('Estado actualizado');
      avisarCancelacionFirma(avisos);
    },
    onError: (error, { p }) => {
      invalidarPresupuesto(queryClient, p.id);
      toast.error(error.message);
    },
  });

  const eliminarVariosMutation = useMutation({
    mutationFn: async (ids: (string | number)[]) => {
      const { error } = await supabase
        .from('presupuestos')
        .update({ eliminado_en: new Date().toISOString(), eliminado_por: nombreUsuarioActual })
        .in('id', ids as string[]);
      if (error) throw error;
      return cancelarFirmasPendientes(
        (presupuestos ?? []).filter((p) => (ids as string[]).includes(p.id)),
        'Presupuesto eliminado en el CRM',
      );
    },
    onSuccess: (avisos, ids) => {
      queryClient.invalidateQueries({ queryKey: ['presupuestos'] });
      toast.success(`${ids.length} presupuesto(s) movido(s) a la papelera`);
      limpiar();
      avisarCancelacionFirma(avisos);
    },
    onError: (error) => toast.error(error.message),
  });

  const cambiarEstadoVariosMutation = useMutation({
    mutationFn: async ({ ids, estado }: { ids: (string | number)[]; estado: string }) => {
      const firmados = (presupuestos ?? []).filter(
        (p) => (ids as string[]).includes(p.id) && p.firmado,
      );
      if (firmados.length > 0 && (estado === 'Borrador' || estado === 'Pendiente')) {
        throw new Error(
          `${firmados.map((p) => p.numero).join(', ')} están firmados por el cliente: no pueden volver a ${estado}. No se ha cambiado nada.`,
        );
      }
      const { error } = await supabase
        .from('presupuestos')
        .update({ estado })
        .in('id', ids as string[]);
      if (error) throw error;
      if (estado === 'Aceptado') {
        const seleccionados = (presupuestos ?? []).filter((p) => (ids as string[]).includes(p.id));
        await Promise.all(
          seleccionados.map(async (p) => {
            await congelarTerminosCondiciones(p);
            await marcarVersionEnCursoAceptada(p.id);
          }),
        );
      }
      await Promise.all(
        (ids as string[]).map((presupuestoId) =>
          registrarEtapaPresupuestoConBackfill(estado, presupuestoId),
        ),
      );
      return estado === 'Rechazado'
        ? cancelarFirmasPendientes(
            (presupuestos ?? []).filter((p) => (ids as string[]).includes(p.id)),
            'Presupuesto rechazado',
          )
        : [];
    },
    onSuccess: (avisos, { ids }) => {
      (ids as string[]).forEach((presupuestoId) => invalidarPresupuesto(queryClient, presupuestoId));
      toast.success('Estado actualizado');
      limpiar();
      avisarCancelacionFirma(avisos);
    },
    onError: (error) => toast.error(error.message),
  });

  // Filtro común (tipo, fechas, búsqueda) sin estado ni país: de aquí salen la franja global, cada país y los
  // contadores de los segmentos de estado.
  const filtrosBase = useMemo(() => {
    if (!presupuestos) return [];
    const q = normalizarNombre(busqueda.trim().toLowerCase());
    return presupuestos.filter((p) => {
      if (filtroTipo !== 'Todos' && (p.tipo ?? 'normal') !== filtroTipo) return false;
      if (desde && (!p.fecha_emision || p.fecha_emision < desde)) return false;
      if (hasta && (!p.fecha_emision || p.fecha_emision > hasta)) return false;
      // También por dirección de la obra y sin distinguir acentos («colon» encuentra «Colón»), petición de Gabriel 2026-11-02.
      if (
        q &&
        !normalizarNombre(`${p.numero ?? ''} ${p.cliente_nombre ?? ''} ${p.cliente_dir ?? ''}`).includes(q)
      )
        return false;
      return true;
    });
  }, [presupuestos, busqueda, filtroTipo, desde, hasta]);

  const ctxKpis: ContextoKpis = useMemo(
    () => ({
      hoy: hoyLocalIso(),
      cobrado: cobradoPorPresupuesto(pagosCobro ?? []),
      facturas: facturasCobro ?? [],
      convertidos: new Set(
        (presupuestos ?? []).map((p) => p.presupuesto_origen_id).filter((id): id is string => !!id),
      ),
    }),
    [pagosCobro, facturasCobro, presupuestos],
  );

  const basePais = (c: PaisCodigo | null) => (c ? filtrosBase.filter((p) => paisCodigo(p) === c) : filtrosBase);
  const conEstado = (c: PaisCodigo | null) =>
    basePais(c).filter((p) => filtroEstado === 'Todos' || p.estado === filtroEstado);
  const visibles = (c: PaisCodigo | null) =>
    conEstado(c).filter((p) => !subfiltro || cumpleSubfiltro(p, subfiltro, ctxKpis));
  const kpisDe = (c: PaisCodigo | null) => calcularKpis(conEstado(c), basePais(c), filtroEstado, c, ctxKpis);

  // Lo que se ve ahora mismo (para el contador y el ZIP).
  const filtrados = modo === 'pais' && solo ? visibles(solo) : visibles(null);

  const cambiarEstado = (e: string) => {
    setFiltroEstado(e);
    setSubfiltro(null);
  };
  const cambiarTipo = (t: string) => {
    setFiltroTipo(t);
    setSubfiltro(null);
  };
  // Animación de la propuesta 7: al pasar de «Por país» a «Juntos» (o al revés) las mitades salen hacia los
  // lados en 320 ms y las nuevas entran deslizándose. Con «reducir movimiento» el cambio es inmediato.
  const [transicionModo, setTransicionModo] = useState<'sale' | 'entra' | null>(null);
  const cambiarModo = (m: 'pais' | 'juntos') => {
    if (m === modo || transicionModo === 'sale') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setModo(m);
      return;
    }
    setTransicionModo('sale');
    window.setTimeout(() => {
      setModo(m);
      setTransicionModo('entra');
    }, 320);
  };
  const animPanel = (i: number) =>
    transicionModo === 'sale'
      ? i === 0
        ? 'anim-pane-sale-izq'
        : 'anim-pane-sale-der'
      : transicionModo === 'entra'
        ? i === 0
          ? 'anim-pane-entra-der'
          : 'anim-pane-entra-izq'
        : '';
  const verSolo = (c: PaisCodigo | null) => {
    setSolo(c);
    if (c) setModo('pais');
  };
  const elegirSubfiltro = (s: Subfiltro) => {
    setSubfiltro((actual) => (actual === s ? null : s));
    // «Orientativos por convertir» se ve en Aceptados (ahí están los orientativos aceptados).
    if (s === 'porConvertir' && filtroEstado !== 'Aceptado') setFiltroEstado('Aceptado');
  };

  const filtrosActuales: FiltrosLista = {
    modo: modo === 'pais' ? 'pais' : 'juntos',
    solo,
    estado: filtroEstado,
    tipo: filtroTipo,
    subfiltro,
    busqueda,
    desde,
    hasta,
  };
  const aplicarVista = (f: Partial<FiltrosLista>) => {
    setModo(f.modo === 'juntos' ? 'juntos' : 'pais');
    setSolo(f.solo ?? null);
    setFiltroEstado(f.estado ?? 'Todos');
    setFiltroTipo(f.tipo ?? 'Todos');
    setSubfiltro(f.subfiltro ?? null);
    setBusqueda(f.busqueda ?? '');
    setDesde(f.desde ?? '');
    setHasta(f.hasta ?? '');
  };

  const paraZip = useMemo(() => {
    if (!presupuestos) return [];
    return presupuestos.filter((p) => {
      if (zipEstado !== 'Todos' && p.estado !== zipEstado) return false;
      if (zipTipo !== 'Todos' && (p.tipo ?? 'normal') !== zipTipo) return false;
      if (zipPais !== 'Todos' && (p.pais ?? '') !== zipPais) return false;
      if (zipDesde && (!p.fecha_emision || p.fecha_emision < zipDesde)) return false;
      if (zipHasta && (!p.fecha_emision || p.fecha_emision > zipHasta)) return false;
      return true;
    });
  }, [presupuestos, zipEstado, zipTipo, zipPais, zipDesde, zipHasta]);

  const handleEliminar = async (p: Presupuesto) => {
    // Desde 2026-12-10 el enlace de firma pendiente se cancela en Documenso al mover el presupuesto
    // a la papelera (antes seguía vivo y la firma se perdía en silencio, auditoría 2026-09-21).
    const avisoFirma = tieneFirmaPendiente(p)
      ? ' Su enlace de firma pendiente se cancelará en Documenso: si lo restauras, habrá que generar uno nuevo.'
      : '';
    if (
      !(await confirmar(
        `¿Eliminar el presupuesto ${p.numero ?? ''}? Se moverá a la Papelera.${avisoFirma}`,
      ))
    )
      return;
    eliminarMutation.mutate(p);
  };

  const handleDescargarFirmado = async (p: Presupuesto, clase: 'firmado' | 'certificado') => {
    try {
      await descargarDocumentoFirmado(p.id, clase);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'No se pudo descargar el documento firmado');
    }
  };

  const handleDescargarPdf = async (p: Presupuesto) => {
    try {
      await conAvisoDescarga(() => generarPdfPresupuesto(p), toast);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el PDF'));
    }
  };

  const handleDescargarPdfTraducido = async (p: Presupuesto) => {
    try {
      await conAvisoDescarga(() => generarPdfPresupuestoTraducido(p), toast);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el PDF traducido'));
    }
  };

  const abrirZip = () => {
    setZipEstado(filtroEstado);
    setZipTipo(filtroTipo);
    setZipDesde(desde);
    setZipHasta(hasta);
    setZipPais(modo === 'pais' && solo ? NOMBRE_PAIS[solo] : 'Todos');
    setZipAbierto(true);
  };

  const handleDescargarZip = async () => {
    if (paraZip.length === 0) return;
    setGenerandoZip(true);
    setProgresoZip({ hecho: 0, total: paraZip.length });
    try {
      const zip = new JSZip();
      for (let i = 0; i < paraZip.length; i++) {
        const p = paraZip[i];
        const { blob } = await generarPdfPresupuestoBlob(p);
        zip.file(`${p.numero ?? `presupuesto_${i + 1}`}.pdf`, blob);
        setProgresoZip({ hecho: i + 1, total: paraZip.length });
      }
      const contenido = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(contenido);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = `presupuestos_${hoyLocalIso()}.zip`;
      enlace.click();
      URL.revokeObjectURL(url);
      toast.success(`${paraZip.length} presupuesto(s) descargado(s) en ZIP`);
      setZipAbierto(false);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el ZIP'));
    } finally {
      setGenerandoZip(false);
      setProgresoZip(null);
    }
  };

  const copiarEnlaceFirma = async (p: Presupuesto) => {
    if (!p.documenso_signing_url) return;
    try {
      await navigator.clipboard.writeText(p.documenso_signing_url);
      toast.success('Enlace de firma copiado');
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo copiar el enlace'));
    }
  };

  // Dos acciones rápidas según el estado y la fase de cobro (diseño «Dos países», 2026-12-12).
  const rapidasPresupuesto = (p: Presupuesto): AccionRapida[] => {
    const cambiar = (estado: string) => () => cambiarEstadoMutation.mutate({ p, estado });
    const pdf: AccionRapida = { icon: Download, label: 'Descargar PDF', onClick: () => handleDescargarPdf(p) };
    const pdfFirmado: AccionRapida = {
      icon: FileSignature,
      label: 'Descargar PDF firmado',
      onClick: () => handleDescargarFirmado(p, 'firmado'),
    };
    if (p.estado === 'Borrador')
      return [
        { icon: Pencil, label: 'Editar / Firmar', onClick: () => setPresupuestoSeleccionado(p) },
        { icon: Send, label: 'Marcar como pendiente', onClick: cambiar('Pendiente') },
      ];
    if (p.estado === 'Pendiente')
      return [
        { icon: MailPlus, label: 'Relanzar (prepara el mensaje, no envía nada)', onClick: () => setRelanzando(p) },
        { icon: Check, label: 'Marcar como aceptado', onClick: cambiar('Aceptado') },
      ];
    if (p.estado === 'Rechazado')
      return p.firmado ? [pdf] : [{ icon: RotateCcw, label: 'Volver a borrador', onClick: cambiar('Borrador') }, pdf];
    if (!esNormal(p))
      return [{ icon: Plus, label: 'Crear presupuesto normal vinculado', onClick: () => setCreandoDesdeOrientativo(p) }, pdf];
    const fase = faseCobro(p, ctxKpis);
    if (fase === 'sin') return [{ icon: Euro, label: 'Crear anticipo (acompte)', onClick: () => setCreandoAcompte(p) }, pdf];
    if (fase === 'primer')
      return [
        { icon: Receipt, label: 'Crear factura completa', onClick: () => setFacturandoDesde({ presupuesto: p }) },
        p.firmado ? pdfFirmado : pdf,
      ];
    return p.firmado ? [pdfFirmado, pdf] : [pdf];
  };

  // Los orientativos solo sirven para dar una idea al cliente y llevarlo a un presupuesto real — nunca se firman
  // ni se facturan, solo cambian de estado (Aceptado/Rechazado/Pendiente).
  const menuPresupuesto = (p: Presupuesto): AccionMenu[] => {
    const esAceptado = p.estado === 'Aceptado';
    const esOrientativo = p.tipo === 'orientativo';
    return [
      { label: 'Editar / Firmar', onClick: () => setPresupuestoSeleccionado(p) },
      { label: 'Descargar PDF', onClick: () => handleDescargarPdf(p) },
      {
        label: 'Descargar PDF firmado',
        onClick: () => handleDescargarFirmado(p, 'firmado'),
        oculto: !p.firmado,
      },
      {
        label: 'Descargar certificado de firma',
        onClick: () => handleDescargarFirmado(p, 'certificado'),
        oculto: !p.firmado || !p.documenso_envelope_id,
      },
      {
        label: 'Descargar PDF traducido (uso interno)',
        onClick: () => handleDescargarPdfTraducido(p),
        oculto: !p.traduccion,
      },
      {
        label: 'Copiar enlace de firma',
        onClick: () => copiarEnlaceFirma(p),
        oculto: !p.documenso_signing_url || p.firmado,
      },
      {
        label: 'Relanzar (preparar mensaje)',
        onClick: () => setRelanzando(p),
        oculto: p.estado !== 'Pendiente',
      },
      {
        label: 'Marcar como aceptado',
        onClick: () => cambiarEstadoMutation.mutate({ p, estado: 'Aceptado' }),
        oculto: p.estado === 'Aceptado',
      },
      {
        label: 'Marcar como pendiente',
        onClick: () => cambiarEstadoMutation.mutate({ p, estado: 'Pendiente' }),
        oculto: p.estado === 'Pendiente',
      },
      {
        label: 'Volver a borrador',
        onClick: () => cambiarEstadoMutation.mutate({ p, estado: 'Borrador' }),
        oculto: p.estado === 'Borrador' || p.firmado,
      },
      {
        label: 'Marcar como rechazado',
        onClick: () => cambiarEstadoMutation.mutate({ p, estado: 'Rechazado' }),
        oculto: p.estado === 'Rechazado',
        destructivo: true,
      },
      {
        label: 'Crear presupuesto normal vinculado',
        onClick: () => setCreandoDesdeOrientativo(p),
        oculto: !esOrientativo || !esAceptado,
      },
      {
        label: 'Crear factura completa',
        onClick: () => setFacturandoDesde({ presupuesto: p }),
        oculto: !esAceptado || esOrientativo,
      },
      {
        label: 'Crear anticipo (acompte)',
        onClick: () => setCreandoAcompte(p),
        oculto: !esAceptado || esOrientativo,
      },
      { label: 'Eliminar', onClick: () => handleEliminar(p), destructivo: true },
    ];
  };

  if (creandoNuevo && !inicioPresupuesto) {
    return (
      <IniciarPresupuestoPage
        onCancelar={() => setCreandoNuevo(false)}
        onContinuar={(inicio) => setInicioPresupuesto(inicio)}
      />
    );
  }
  if (creandoNuevo && inicioPresupuesto) {
    return (
      <PresupuestoForm
        onClose={() => {
          setCreandoNuevo(false);
          setInicioPresupuesto(null);
        }}
        presupuesto={null}
        tipoInicial={inicioPresupuesto.tipo}
        formatoInicial={inicioPresupuesto.formato}
        clienteInicialId={inicioPresupuesto.clienteId}
        clientePotencialPrefill={inicioPresupuesto.clientePotencialPrefill}
        idiomaInicial={inicioPresupuesto.idioma}
      />
    );
  }
  if (presupuestoSeleccionado) {
    return (
      <PresupuestoForm
        onClose={() => setPresupuestoSeleccionado(null)}
        presupuesto={presupuestoSeleccionado}
      />
    );
  }
  if (viendoId) {
    return (
      <DocumentoDetalleInline
        tipo="presupuesto"
        id={viendoId}
        onClose={() => {
          setViendoId(null);
          setAcomptePlazo(undefined);
        }}
        onAbrirOtro={onAbrirOtro}
        abrirAcomptePlazo={acomptePlazo}
      />
    );
  }
  if (creandoDesdeOrientativo) {
    return (
      <PresupuestoForm
        onClose={() => setCreandoDesdeOrientativo(null)}
        presupuesto={null}
        desdeOrientativo={creandoDesdeOrientativo}
      />
    );
  }
  if (facturandoDesde) {
    return (
      <FacturaForm
        onClose={() => setFacturandoDesde(null)}
        desdePresupuesto={facturandoDesde.presupuesto}
        lineaAcompte={facturandoDesde.lineaAcompte ?? null}
        fechaAcompte={facturandoDesde.fechaAcompte ?? null}
      />
    );
  }

  const badgeEstado = (p: Presupuesto) => {
    const fase = faseCobro(p, ctxKpis);
    if (fase === 'pagado') return <Badge variant="pagado">Pagado</Badge>;
    if (fase === 'primer') return <Badge variant="confirmada">Primer pago recibido</Badge>;
    return (
      <Badge
        variant={
          p.estado === 'Aceptado' && p.tipo === 'orientativo'
            ? 'aceptado-orientativo'
            : (VARIANTE_ESTADO[p.estado] ?? 'default')
        }
      >
        {p.estado}
      </Badge>
    );
  };

  const importeBase = (p: Presupuesto) => {
    if (esNormal(p)) return formatearPrecio(totalPresupuestoSinIva(p));
    const rango = calcularTotalesRango(p.lineas, porcentajeIva(p.tipo_iva));
    return formatearRangoPrecio(rango.totalSinIvaMin, rango.totalSinIvaMax);
  };
  const importeTotal = (p: Presupuesto) => {
    if (esNormal(p)) return formatearPrecio(totalPresupuesto(p));
    // Orientativo nunca lleva IVA — mismo importe que la base, nunca se le suma nada.
    const rango = calcularTotalesRango(p.lineas, 0);
    return formatearRangoPrecio(rango.totalSinIvaMin, rango.totalSinIvaMax);
  };
  const caducidad = (p: Presupuesto) => {
    if (p.estado !== 'Pendiente') return null;
    const d = diasValidez(p, ctxKpis.hoy);
    if (d === null) return null;
    return (
      <span className={`text-xs tabular-nums ${d < 0 ? 'text-red-600' : d <= 7 ? 'text-amber-700' : 'text-gray-400'}`}>
        {d < 0 ? 'caducado' : d === 0 ? 'caduca hoy' : `${d} d`}
      </span>
    );
  };

  const colPresupuesto = (conPais: boolean): Column<Presupuesto> => ({
    key: 'numero',
    label: 'Presupuesto',
    sortValue: (p: Presupuesto) => numeroOrdenable(p.numero),
    render: (p: Presupuesto) => (
      <div className="min-w-0 flex items-start gap-2">
        {conPais && <EtiquetaPais c={paisCodigo(p)} onClick={() => verSolo(paisCodigo(p))} />}
        <div className="min-w-0">
          <p className="font-semibold text-gray-900 truncate">
            {p.numero ?? '—'}
            {p.titulo && <span className="font-normal text-gray-500"> · {p.titulo}</span>}
          </p>
          <p className="text-xs text-gray-500 truncate">{p.cliente_nombre}</p>
          <p className="text-xs text-gray-400">
            {fechaCorta(p.fecha_emision)} → {fechaCorta(p.fecha_validez)}
          </p>
        </div>
      </div>
    ),
  });
  const colAcciones: Column<Presupuesto> = {
    key: 'acciones',
    label: '',
    sortable: false,
    render: (p: Presupuesto) => (
      <AccionesFila siempreVisible rapidas={rapidasPresupuesto(p)} menu={menuPresupuesto(p)} />
    ),
  };

  // Columnas compactas de cada país (la mitad de ancho).
  const columnasPais: Column<Presupuesto>[] = [
    colPresupuesto(true),
    {
      key: 'total',
      label: 'Importe',
      sortValue: (p: Presupuesto) => totalPresupuesto(p),
      render: (p: Presupuesto) => (
        <div className="text-right whitespace-nowrap">
          <p className="font-semibold tabular-nums">{importeTotal(p)}</p>
          <p className="text-xs text-gray-400 tabular-nums">{esNormal(p) ? `${importeBase(p)} base` : 'rango sin IVA'}</p>
        </div>
      ),
    },
    {
      key: 'estado',
      label: 'Estado',
      sortValue: (p: Presupuesto) => p.estado,
      render: (p: Presupuesto) => (
        <div className="flex flex-col items-start gap-1">
          {badgeEstado(p)}
          {p.tipo === 'orientativo' && <Badge variant="pendiente">Orientativo</Badge>}
          {caducidad(p)}
        </div>
      ),
    },
    colAcciones,
  ];

  // Columnas de «Juntos» (las de antes más el país).
  const columnasJuntos: Column<Presupuesto>[] = [
    colPresupuesto(true),
    {
      key: 'tipo',
      label: 'Tipo',
      render: (p: Presupuesto) =>
        p.tipo === 'orientativo' ? <Badge variant="pendiente">Orientativo</Badge> : <span className="text-gray-400">Normal</span>,
    },
    {
      key: 'base',
      label: 'Base (sin IVA)',
      sortValue: (p: Presupuesto) => totalPresupuestoSinIva(p),
      render: importeBase,
    },
    {
      key: 'total',
      label: 'Total (con IVA)',
      sortValue: (p: Presupuesto) => totalPresupuesto(p),
      render: importeTotal,
    },
    {
      key: 'estado',
      label: 'Estado',
      sortValue: (p: Presupuesto) => p.estado,
      render: (p: Presupuesto) => (
        <div className="flex items-center gap-2">
          {badgeEstado(p)}
          {caducidad(p)}
        </div>
      ),
    },
    colAcciones,
  ];

  const tabla = (data: Presupuesto[], columnas: Column<Presupuesto>[]) => (
    <div className="bg-surface border border-gray-200 rounded-sm overflow-hidden">
      <Table
        loading={isLoading}
        data={data}
        emptyMessage={subfiltro || filtroEstado !== 'Todos' ? 'Nada con este filtro' : 'No hay presupuestos'}
        onRowClick={(p) => setViendoId(p.id)}
        seleccion={seleccion}
        onToggleFila={toggleFila}
        onToggleTodas={toggleTodas}
        columns={columnas}
      />
    </div>
  );

  const panelPais = (c: PaisCodigo, i: number) => (
    <section
      key={c}
      className={`${animPanel(i)} min-w-0 px-4 py-4 ${c === 'FR' ? 'bg-[#f6f7f9]' : 'bg-[#f9f6f3]'} border border-gray-200 rounded-sm`}
    >
      <div className="flex items-start gap-3 flex-wrap">
        <button
          type="button"
          onClick={() => verSolo(c)}
          title={`Ver solo ${NOMBRE_PAIS[c]}`}
          className="group flex items-start gap-3 text-left"
        >
          <span
            className={`text-[11px] font-semibold tracking-widest px-2 py-1 rounded-[6px] ${
              c === 'FR' ? 'bg-[#e3e9f3] text-[#1e3a6e]' : 'bg-[#f3e5da] text-[#8a3b12]'
            }`}
          >
            {c}
          </span>
          <h2 className="text-xl font-semibold text-gray-900 leading-tight group-hover:text-brand group-hover:underline underline-offset-4">
            {NOMBRE_PAIS[c]}
          </h2>
        </button>
        <div className="min-w-0">
          {solo && (
            <button
              type="button"
              onClick={() => verSolo(null)}
              className="block text-sm font-medium text-brand hover:underline pb-0.5"
            >
              ← Ver los dos países
            </button>
          )}
          <p className="text-xs text-gray-500">
            {c === 'FR'
              ? 'EURL · devis en francés · TVA 10 % rénovation · facturas F / AC / R'
              : 'Presupuestos en español · IVA 21 % · facturas FE / ACE / RE'}
          </p>
        </div>
      </div>
      <div className="my-4">
        <KpisPresupuestos
          kpis={kpisDe(c)}
          subfiltro={subfiltro}
          onSubfiltro={elegirSubfiltro}
          onEstado={cambiarEstado}
        />
      </div>
      {tabla(visibles(c), columnasPais)}
    </section>
  );

  const resumenFiltro = [
    filtroEstado === 'Todos' ? 'todos los estados' : ETIQUETA_ESTADO[filtroEstado].toLowerCase(),
    filtroTipo !== 'Todos' ? (filtroTipo === 'normal' ? 'normales' : 'orientativos') : '',
    busqueda.trim() ? `«${busqueda.trim()}»` : '',
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <div>
      <div className="flex items-center gap-2 mb-3 flex-wrap">
        <Segmentos
          etiqueta="Vista"
          valor={modo}
          onChange={cambiarModo}
          opciones={[
            { value: 'pais', label: <><Columns2 size={14} /> Por país</> },
            { value: 'juntos', label: <><Rows3 size={14} /> Juntos</> },
          ]}
        />
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar por número, cliente o dirección"
            className="w-full border border-gray-200 rounded-sm pl-8 pr-2.5 py-1.5 text-sm focus:border-brand focus:outline-none"
          />
        </div>
        <span className="text-sm text-gray-500 ml-auto mr-2">{filtrados.length} presupuestos</span>
        <VistasGuardadas actuales={filtrosActuales} autor={nombreUsuarioActual} onAplicar={aplicarVista} />
        <Button variant="secondary" onClick={abrirZip} className="px-3 py-2 text-sm">
          <span className="flex items-center gap-1.5">
            <Archive size={14} />
            Descargar
          </span>
        </Button>
        <Button onClick={() => setCreandoNuevo(true)} className="px-4 py-2 text-sm">
          + Nuevo presupuesto
        </Button>
      </div>

      <div className="flex items-end gap-2 mb-4 flex-wrap">
        <Segmentos
          etiqueta="Estado"
          valor={filtroEstado}
          onChange={cambiarEstado}
          opciones={ESTADOS_SEGMENTO.map((e) => ({
            value: e,
            label: (
              <>
                {ETIQUETA_ESTADO[e]}
                <span className="text-xs text-gray-400 tabular-nums">
                  {e === 'Todos' ? filtrosBase.length : filtrosBase.filter((p) => p.estado === e).length}
                </span>
              </>
            ),
          }))}
        />
        <Segmentos
          etiqueta="Tipo"
          valor={filtroTipo}
          onChange={cambiarTipo}
          opciones={[
            { value: 'Todos', label: 'Todos los tipos' },
            { value: 'normal', label: 'Normal' },
            { value: 'orientativo', label: 'Orientativo' },
          ]}
        />
        <Input
          label="Emisión desde"
          type="date"
          value={desde}
          onChange={(e) => setDesde(e.target.value)}
          className="w-40"
        />
        <Input
          label="Emisión hasta"
          type="date"
          value={hasta}
          onChange={(e) => setHasta(e.target.value)}
          className="w-40"
        />
        {subfiltro && (
          <span className="inline-flex items-center gap-1.5 bg-brand-light text-brand border border-brand-hover rounded-full pl-2.5 pr-1 py-0.5 text-xs font-medium mb-1">
            {ETIQUETA_SUBFILTRO[subfiltro]}
            <button
              type="button"
              aria-label={`Quitar filtro ${ETIQUETA_SUBFILTRO[subfiltro]}`}
              onClick={() => setSubfiltro(null)}
              className="grid place-items-center w-4 h-4 rounded-full hover:bg-brand-hover"
            >
              <X size={11} />
            </button>
          </span>
        )}
      </div>

      {/* Franja Francia + España, siempre arriba (petición de Gabriel). */}
      <section
        aria-label="Francia y España juntos"
        className="bg-surface border border-gray-200 rounded-sm px-4 py-3 mb-4 grid gap-4 lg:grid-cols-[150px_minmax(0,1fr)] items-center"
      >
        <div>
          <p className="text-xs uppercase tracking-wide text-gray-900 font-medium">Francia + España</p>
          <p className="text-xs text-gray-500 mt-0.5">{resumenFiltro}</p>
        </div>
        <KpisPresupuestos
          kpis={kpisDe(null)}
          subfiltro={subfiltro}
          onSubfiltro={elegirSubfiltro}
          onEstado={cambiarEstado}
          fondo="bg-[#fafaf8]"
        />
      </section>

      <BulkActionsBar
        count={seleccion.size}
        onCancelar={limpiar}
        acciones={[
          {
            label: 'Marcar aceptado',
            onClick: () =>
              cambiarEstadoVariosMutation.mutate({
                ids: Array.from(seleccion),
                estado: 'Aceptado',
              }),
            disabled: cambiarEstadoVariosMutation.isPending,
          },
          {
            label: 'Marcar rechazado',
            onClick: () =>
              cambiarEstadoVariosMutation.mutate({
                ids: Array.from(seleccion),
                estado: 'Rechazado',
              }),
            disabled: cambiarEstadoVariosMutation.isPending,
          },
          {
            label: 'Eliminar',
            variant: 'danger',
            onClick: async () => {
              const seleccionados = (presupuestos ?? []).filter((p) => seleccion.has(p.id));
              const conFirmaPendiente = seleccionados.filter(tieneFirmaPendiente).length;
              const avisoFirma =
                conFirmaPendiente > 0
                  ? ` ${conFirmaPendiente} de ellos tiene un enlace de firma pendiente: se cancelará en Documenso.`
                  : '';
              if (
                !(await confirmar(
                  `¿Eliminar ${seleccion.size} presupuesto(s)? Se moverán a la Papelera.${avisoFirma}`,
                ))
              )
                return;
              eliminarVariosMutation.mutate(Array.from(seleccion));
            },
            disabled: eliminarVariosMutation.isPending,
          },
        ]}
      />

      {modo === 'pais' ? (
        <div className={`grid gap-4 ${solo ? '' : 'xl:grid-cols-2'}`}>
          {solo ? panelPais(solo, 0) : [panelPais('FR', 0), panelPais('ES', 1)]}
        </div>
      ) : (
        <section className={animPanel(0)}>
          <div className="mb-3">
            <h2 className="text-xl font-semibold text-gray-900">Francia y España juntos</h2>
            <p className="text-xs text-gray-500">
              {filtrados.length} presupuestos · base{' '}
              {formatearPrecio(filtrados.filter(esNormal).reduce((s, p) => s + totalPresupuestoSinIva(p), 0))} · con
              impuestos {formatearPrecio(filtrados.filter(esNormal).reduce((s, p) => s + totalPresupuesto(p), 0))}
            </p>
          </div>
          {tabla(filtrados, columnasJuntos)}
        </section>
      )}

      <RelanzarModal presupuesto={relanzando} autor={nombreUsuarioActual} onClose={() => setRelanzando(null)} />

      <CrearAcompteModal
        presupuesto={creandoAcompte}
        onClose={() => setCreandoAcompte(null)}
        onCrear={({ linea, fecha }) => {
          if (creandoAcompte)
            setFacturandoDesde({
              presupuesto: creandoAcompte,
              lineaAcompte: linea,
              fechaAcompte: fecha,
            });
          setCreandoAcompte(null);
        }}
      />

      <DescargarZipModal
        open={zipAbierto}
        onClose={() => setZipAbierto(false)}
        titulo="Descargar presupuestos en ZIP"
        cantidad={paraZip.length}
        generando={generandoZip}
        progreso={progresoZip}
        onDescargar={handleDescargarZip}
      >
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="Estado"
            options={ESTADOS_FILTRO.map((e) => ({ value: e, label: e }))}
            value={zipEstado}
            onChange={(e) => setZipEstado(e.target.value)}
          />
          <Select
            label="Tipo"
            options={TIPOS_FILTRO}
            value={zipTipo}
            onChange={(e) => setZipTipo(e.target.value)}
          />
          <Select
            label="País"
            options={PAISES_FILTRO}
            value={zipPais}
            onChange={(e) => setZipPais(e.target.value)}
          />
          <div />
          <Input
            label="Emisión desde"
            type="date"
            value={zipDesde}
            onChange={(e) => setZipDesde(e.target.value)}
          />
          <Input
            label="Emisión hasta"
            type="date"
            value={zipHasta}
            onChange={(e) => setZipHasta(e.target.value)}
          />
        </div>
      </DescargarZipModal>
    </div>
  );
}
