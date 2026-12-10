import { EditorTexto } from '../../components/ui/EditorTexto';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Download,
  Pencil,
  FileSignature,
  Copy,
  ExternalLink,
  Languages,
  Eye,
  StickyNote,
  AlertTriangle,
  MessageCircle,
  Mail,
} from 'lucide-react';
import { prepararEmailDocumento } from '../../lib/prepararEmail';
import { congelarTerminosCondiciones } from '../../lib/terminos';
import { supabase } from '../../lib/supabase';
import { camposContactoFaltantes } from '../../lib/datosContacto';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { useConfirmar } from '../../hooks/useConfirm';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Modal } from '../../components/ui/Modal';
import { Input } from '../../components/ui/Input';
import { DropdownMenu, type AccionMenu } from '../../components/ui/DropdownMenu';
import { fechaCorta, hoyLocalIso } from '../../lib/fechas';
import { estadoPlazos } from './presupuestos/planPago';
import { cargarEventos, registrarEvento } from '../../lib/eventos';
import { registrarEtapaPresupuestoConBackfill } from '../../lib/funnelTracking';
import { notaSistema } from '../../lib/notaSistema';
import { vaciarPagosFactura, rectificarAsientosFacturaSiHaceFalta } from '../../lib/pagosFactura';
import {
  generarPdfPresupuesto,
  generarPdfPresupuestoTraducido,
  verPdfPresupuestoTraducido,
} from '../../lib/generarPdfPresupuesto';
import { descargarPdfFactura } from '../../lib/pdfFacturaCongelado';
import {
  enviarPresupuestoAFirmar,
  descargarDocumentoFirmado,
  cancelarFirmasPendientes,
  tieneFirmaPendiente,
} from '../../lib/documenso';
import { conAvisoDescarga } from '../../lib/conAvisoDescarga';
import { compartirPresupuestoConRicardo } from '../../lib/compartirWhatsapp';
import { mensajeError } from '../../lib/mensajeError';
import { traduccionDesactualizada } from './presupuestos/traduccion';
import { agruparClientes, normalizarTelefono } from '../clientes/types';
import { ClienteFicha } from '../clientes/ClienteFicha';
import type { Visita } from '../visitas/types';
import { PresupuestoPreview } from './presupuestos/PresupuestoPreview';
import { PresupuestoForm } from './presupuestos/PresupuestoForm';
import { CrearAcompteModal } from './presupuestos/CrearAcompteModal';
import type { Presupuesto } from './presupuestos/types';
import type { Linea } from './lineas';
import { formatearPrecio } from './lineas';
import { FacturaPreview } from './facturas/FacturaPreview';
import { FacturaForm } from './facturas/FacturaForm';
import { RegistrarPagoModal } from './facturas/RegistrarPagoModal';
import { RecordatorioPagoModal } from './facturas/RecordatorioPagoModal';
import { motivoNoPapeleraFactura, type Factura } from './facturas/types';
import {
  estadoCobroPresupuesto,
  SELECT_FACTURAS_COBRO,
  type FacturaParaCobro,
} from './presupuestos/estadoCobro';

export type TipoDocumento = 'presupuesto' | 'factura';

const VARIANTE_ESTADO: Record<
  string,
  'pendiente' | 'confirmada' | 'realizada' | 'cancelada' | 'vencida' | 'default'
> = {
  Borrador: 'default',
  Pendiente: 'pendiente',
  Aceptado: 'realizada',
  Rechazado: 'cancelada',
  Cobrada: 'realizada',
  'Cobrada parcialmente': 'confirmada',
  Vencida: 'vencida',
};

type RelacionItem = { tipo: TipoDocumento; id: string; label: string; sublabel: string };

type DocumentoDetalleInlineProps = {
  tipo: TipoDocumento;
  id: string;
  onClose: () => void;
  onAbrirOtro: (tipo: TipoDocumento, id: string) => void;
  // Índice del plazo del plan de pago cuyo acompte se abre nada más cargar (aviso de la campana).
  abrirAcomptePlazo?: number;
};

export function DocumentoDetalleInline({
  tipo,
  id,
  onClose,
  onAbrirOtro,
  abrirAcomptePlazo,
}: DocumentoDetalleInlineProps) {
  const { user } = useAuth();
  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';
  const toast = useToast();
  const confirmar = useConfirmar();
  const queryClient = useQueryClient();
  const [editando, setEditando] = useState(false);
  const [facturandoCompleta, setFacturandoCompleta] = useState(false);
  const [creandoNormalVinculado, setCreandoNormalVinculado] = useState(false);
  const [creandoAcompte, setCreandoAcompte] = useState(false);
  const [creandoAvenant, setCreandoAvenant] = useState(false);
  const [plazoAcompte, setPlazoAcompte] = useState(0);
  const [acompteAConstruir, setAcompteAConstruir] = useState<{
    linea: Linea;
    fecha: string;
  } | null>(null);
  const [registrandoPago, setRegistrandoPago] = useState(false);
  const [recordandoPago, setRecordandoPago] = useState(false);
  const [clienteAbierto, setClienteAbierto] = useState(false);

  const { data: presupuesto, refetch: refetchPresupuesto } = useQuery({
    queryKey: ['presupuesto', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('presupuestos').select('*').eq('id', id).single();
      if (error) throw error;
      return data as Presupuesto;
    },
    enabled: tipo === 'presupuesto' && !!id,
  });

  const { data: factura, refetch: refetchFactura } = useQuery({
    queryKey: ['factura', id],
    queryFn: async () => {
      const { data, error } = await supabase.from('facturas').select('*').eq('id', id).single();
      if (error) throw error;
      return data as Factura;
    },
    enabled: tipo === 'factura' && !!id,
  });

  const doc = tipo === 'presupuesto' ? presupuesto : factura;

  const { data: facturasCobro } = useQuery({
    queryKey: ['facturas', 'cobro-por-presupuesto', id],
    enabled:
      tipo === 'presupuesto' &&
      presupuesto?.estado === 'Aceptado' &&
      presupuesto?.tipo !== 'orientativo',
    queryFn: async () => {
      const { data, error } = await supabase
        .from('facturas')
        .select(SELECT_FACTURAS_COBRO)
        .is('eliminado_en', null)
        .eq('presupuesto_id', id);
      if (error) throw error;
      return data as FacturaParaCobro[];
    },
  });
  const cobroPresupuesto =
    tipo === 'presupuesto' && presupuesto && presupuesto.tipo !== 'orientativo'
      ? estadoCobroPresupuesto(presupuesto, facturasCobro ?? [])
      : null;
  // Avenants del presupuesto (2026-11-03): sus líneas entran en la factura final del original.
  const { data: avenants } = useQuery({
    queryKey: ['presupuestos', 'avenants-de', id],
    enabled:
      tipo === 'presupuesto' &&
      !!presupuesto &&
      !presupuesto.avenant_de_id &&
      presupuesto.tipo !== 'orientativo',
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos')
        .select('id, numero, estado, lineas')
        .eq('avenant_de_id', id)
        .is('eliminado_en', null)
        .order('created_at');
      if (error) throw error;
      return data as Pick<Presupuesto, 'id' | 'numero' | 'estado' | 'lineas'>[];
    },
  });
  const avenantsAceptados = (avenants ?? []).filter((a) => a.estado === 'Aceptado');
  const abrirFacturaFinal = () => {
    const sinAceptar = (avenants ?? []).filter(
      (a) => a.estado !== 'Aceptado' && a.estado !== 'Rechazado',
    );
    if (sinAceptar.length > 0) {
      toast.warning(
        `${sinAceptar.map((a) => a.numero).join(', ')} todavía no está aceptado: no entra en la factura final.`,
      );
    }
    setFacturandoCompleta(true);
  };
  const presupuestoParaFacturaFinal =
    presupuesto && avenantsAceptados.length > 0
      ? {
          ...presupuesto,
          lineas: [
            ...presupuesto.lineas,
            ...avenantsAceptados.flatMap((a) =>
              a.lineas.map((l) => ({
                ...l,
                designacion: `${l.designacion} (${presupuesto.idioma === 'Français' ? 'avenant' : 'anexo'} ${a.numero ?? ''})`,
              })),
            ),
          ],
        }
      : presupuesto;

  // Plan de pago con lo facturado de cada plazo (2026-11-03).
  const plazos =
    tipo === 'presupuesto' &&
    presupuesto?.estado === 'Aceptado' &&
    presupuesto.tipo !== 'orientativo' &&
    !presupuesto.avenant_de_id &&
    facturasCobro
      ? estadoPlazos(
          presupuesto.plan_pago ?? [],
          facturasCobro.filter((f) => f.tipo !== 'rectificativa'),
          hoyLocalIso(),
        )
      : [];
  const abrirAcompte = (indice: number) => {
    setPlazoAcompte(indice);
    setCreandoAcompte(true);
  };
  const acompteAutoAbierto = useRef(false);
  useEffect(() => {
    if (abrirAcomptePlazo === undefined || acompteAutoAbierto.current || !presupuesto) return;
    acompteAutoAbierto.current = true;
    abrirAcompte(abrirAcomptePlazo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirAcomptePlazo, presupuesto]);

  const { data: eventos } = useQuery({
    queryKey: ['documento_eventos', tipo, id],
    queryFn: () => cargarEventos(tipo, id),
    enabled: !!id,
  });

  const { data: relaciones } = useQuery({
    queryKey: [
      'documento_relaciones',
      tipo,
      id,
      presupuesto?.presupuesto_origen_id,
      presupuesto?.tipo,
      presupuesto?.avenant_de_id,
      factura?.presupuesto_id,
    ],
    queryFn: async (): Promise<RelacionItem[]> => {
      const items: RelacionItem[] = [];
      if (tipo === 'factura' && factura) {
        if (factura.presupuesto_id) {
          const { data: p, error: errorP } = await supabase
            .from('presupuestos')
            .select('*')
            .eq('id', factura.presupuesto_id)
            .single();
          if (errorP) throw errorP;
          if (p)
            items.push({
              tipo: 'presupuesto',
              id: p.id,
              label: `Presupuesto ${p.numero ?? ''}`,
              sublabel: p.estado,
            });
          const { data: hermanas, error: errorHermanas } = await supabase
            .from('facturas')
            .select('*')
            .is('eliminado_en', null)
            .eq('presupuesto_id', factura.presupuesto_id)
            .neq('id', factura.id);
          if (errorHermanas) throw errorHermanas;
          for (const f of (hermanas ?? []) as Factura[]) {
            items.push({
              tipo: 'factura',
              id: f.id,
              label: `${f.tipo === 'acompte' ? 'Anticipo' : f.tipo === 'rectificativa' ? 'Rectificativa' : 'Factura'} ${f.numero ?? ''}`,
              sublabel: f.estado_cobro,
            });
          }
        }
      } else if (tipo === 'presupuesto' && presupuesto) {
        const { data: vinculadas, error: errorVinculadas } = await supabase
          .from('facturas')
          .select('*')
          .is('eliminado_en', null)
          .eq('presupuesto_id', presupuesto.id);
        if (errorVinculadas) throw errorVinculadas;
        for (const f of (vinculadas ?? []) as Factura[]) {
          items.push({
            tipo: 'factura',
            id: f.id,
            label: `${f.tipo === 'acompte' ? 'Anticipo' : f.tipo === 'rectificativa' ? 'Rectificativa' : 'Factura'} ${f.numero ?? ''}`,
            sublabel: f.estado_cobro,
          });
        }
        if (presupuesto.presupuesto_origen_id) {
          const { data: origen, error: errorOrigen } = await supabase
            .from('presupuestos')
            .select('*')
            .eq('id', presupuesto.presupuesto_origen_id)
            .single();
          if (errorOrigen) throw errorOrigen;
          if (origen)
            items.push({
              tipo: 'presupuesto',
              id: origen.id,
              label: `Presupuesto orientativo ${origen.numero ?? ''}`,
              sublabel: origen.estado,
            });
        }
        // Avenants (2026-11-03): el original lista los suyos y cada avenant enlaza a su original.
        if (presupuesto.avenant_de_id) {
          const { data: original, error: errorOriginal } = await supabase
            .from('presupuestos')
            .select('id, numero, estado')
            .eq('id', presupuesto.avenant_de_id)
            .single();
          if (errorOriginal) throw errorOriginal;
          if (original)
            items.push({
              tipo: 'presupuesto',
              id: original.id,
              label: `Presupuesto original ${original.numero ?? ''}`,
              sublabel: original.estado,
            });
        } else {
          const { data: avenants, error: errorAvenants } = await supabase
            .from('presupuestos')
            .select('id, numero, estado')
            .eq('avenant_de_id', presupuesto.id)
            .is('eliminado_en', null)
            .order('created_at');
          if (errorAvenants) throw errorAvenants;
          for (const a of avenants ?? [])
            items.push({
              tipo: 'presupuesto',
              id: a.id,
              label: `Avenant ${a.numero ?? ''}`,
              sublabel: a.estado,
            });
        }
        if (presupuesto.tipo === 'orientativo') {
          const { data: hijos, error: errorHijos } = await supabase
            .from('presupuestos')
            .select('*')
            .is('eliminado_en', null)
            .eq('presupuesto_origen_id', presupuesto.id);
          if (errorHijos) throw errorHijos;
          for (const p of (hijos ?? []) as Presupuesto[]) {
            items.push({
              tipo: 'presupuesto',
              id: p.id,
              label: `Presupuesto normal ${p.numero ?? ''}`,
              sublabel: p.estado,
            });
          }
        }
      }
      return items;
    },
    enabled: !!doc,
  });

  const { data: visitas } = useQuery({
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
    enabled: !!doc,
  });

  const clientes = useMemo(() => agruparClientes(visitas ?? []), [visitas]);
  const cliente = useMemo(() => {
    if (!doc?.cliente_tel) return null;
    const tel = normalizarTelefono(doc.cliente_tel);
    return clientes.find((c) => normalizarTelefono(c.telefono) === tel) ?? null;
  }, [clientes, doc?.cliente_tel]);

  // Rechazar o mandar a la papelera cancela el enlace de firma pendiente (2026-12-10); si Documenso
  // falla, se avisa sin deshacer el cambio.
  const avisarCancelacionFirma = (avisos: string[]) => {
    if (avisos.length > 0)
      toast.warning(
        `No se pudo cancelar el enlace de firma en Documenso (cancélalo a mano): ${avisos.join(' · ')}`,
      );
  };

  const eliminarMutation = useMutation({
    mutationFn: async () => {
      const tabla = tipo === 'presupuesto' ? 'presupuestos' : 'facturas';
      if (tipo === 'factura' && factura) {
        const motivo = motivoNoPapeleraFactura(factura);
        if (motivo) throw new Error(motivo);
      }
      const { error } = await supabase
        .from(tabla)
        .update({ eliminado_en: new Date().toISOString(), eliminado_por: nombreUsuarioActual })
        .eq('id', id);
      if (error) throw error;
      // Misma anulación que la papelera de FacturasPage — desde aquí no se hacía y, al restaurar,
      // la factura quedaba contabilizada dos veces (auditoría contable 2026-09-29). Por saldo neto:
      // no inserta nada si no había asientos.
      if (tipo === 'factura') {
        await rectificarAsientosFacturaSiHaceFalta({ id }, 'creacion');
        await rectificarAsientosFacturaSiHaceFalta({ id }, 'cobro');
      }
      return tipo === 'presupuesto' && presupuesto
        ? cancelarFirmasPendientes([presupuesto], 'Presupuesto eliminado en el CRM')
        : [];
    },
    onSuccess: (avisos) => {
      queryClient.invalidateQueries({
        queryKey: [tipo === 'presupuesto' ? 'presupuestos' : 'facturas'],
      });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      toast.success(
        tipo === 'presupuesto'
          ? 'Presupuesto movido a la papelera'
          : 'Factura movida a la papelera',
      );
      avisarCancelacionFirma(avisos);
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const cambiarEstadoMutation = useMutation({
    // Mismos efectos que el cambio de estado desde la lista de presupuestos (auditoría 2026-10-01:
    // desde aquí no se congelaban los T&C al aceptar ni quedaba nota de sistema).
    mutationFn: async (estado: string) => {
      if (presupuesto?.firmado && (estado === 'Borrador' || estado === 'Pendiente')) {
        throw new Error(
          'Este presupuesto está firmado por el cliente: no puede volver a ' + estado + '.',
        );
      }
      const { error } = await supabase.from('presupuestos').update({ estado }).eq('id', id);
      if (error) throw error;
      if (estado === 'Aceptado' && presupuesto) await congelarTerminosCondiciones(presupuesto);
      if (presupuesto?.visita_id) {
        await notaSistema(
          presupuesto.visita_id,
          `Presupuesto ${presupuesto.numero} marcado como ${estado} por ${nombreUsuarioActual}`,
        );
      }
      await registrarEvento('presupuesto', id, `Marcado como ${estado}`);
      await registrarEtapaPresupuestoConBackfill(estado, id);
      return estado === 'Rechazado' && presupuesto
        ? cancelarFirmasPendientes([presupuesto], 'Presupuesto rechazado')
        : [];
    },
    onSuccess: (avisos) => {
      queryClient.invalidateQueries({ queryKey: ['presupuestos'] });
      queryClient.invalidateQueries({ queryKey: ['documento_eventos', 'presupuesto', id] });
      refetchPresupuesto();
      toast.success('Estado actualizado');
      avisarCancelacionFirma(avisos);
    },
    onError: (error) => toast.error(error.message),
  });

  // Cancela una petición de reseña programada por resena-automatica antes de que el cron la envíe
  // (la campana avisa con 24 h de margen). Solo visible mientras está 'programada'.
  const cancelarResenaAutoMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('facturas')
        .update({ resena_auto_estado: 'cancelada' })
        .eq('id', id);
      if (error) throw error;
      await registrarEvento('factura', id, 'Reseña automática cancelada');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['facturas'] });
      queryClient.invalidateQueries({ queryKey: ['documento_eventos', 'factura', id] });
      refetchFactura();
      toast.success('Reseña automática cancelada');
    },
    onError: (error) => toast.error(error.message),
  });

  // Recordatorios automáticos de pago (recordatorio-pago-automatico, 2026-11-03): el programado se
  // puede cancelar antes de que salga, y la factura entera puede quedarse sin recordatorios.
  const { data: recordatorioProgramado } = useQuery({
    queryKey: ['recordatorios_pago', 'factura', id],
    enabled: tipo === 'factura',
    queryFn: async () => {
      const { data, error } = await supabase
        .from('recordatorios_pago')
        .select('id, paso')
        .eq('factura_id', id)
        .eq('estado', 'programado')
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const recordatoriosMutation = useMutation({
    mutationFn: async (accion: 'cancelar' | 'desactivar' | 'reactivar') => {
      if (accion !== 'reactivar') {
        const { error } = await supabase
          .from('recordatorios_pago')
          .update({
            estado: 'cancelado',
            motivo_cancelacion:
              accion === 'cancelar'
                ? 'cancelado a mano'
                : 'recordatorios desactivados en la factura',
          })
          .eq('factura_id', id)
          .eq('estado', 'programado');
        if (error) throw error;
      }
      if (accion !== 'cancelar') {
        const { error } = await supabase
          .from('facturas')
          .update({ recordatorios_desactivados: accion === 'desactivar' })
          .eq('id', id);
        if (error) throw error;
      }
      await registrarEvento(
        'factura',
        id,
        accion === 'cancelar'
          ? 'Recordatorio de pago programado cancelado'
          : accion === 'desactivar'
            ? 'Recordatorios automáticos de pago desactivados'
            : 'Recordatorios automáticos de pago reactivados',
      );
      return accion;
    },
    onSuccess: (accion) => {
      queryClient.invalidateQueries({ queryKey: ['facturas'] });
      queryClient.invalidateQueries({ queryKey: ['recordatorios_pago'] });
      queryClient.invalidateQueries({ queryKey: ['documento_eventos', 'factura', id] });
      refetchFactura();
      toast.success(
        accion === 'cancelar'
          ? 'Recordatorio cancelado (el siguiente paso se programará en su fecha)'
          : accion === 'desactivar'
            ? 'Esta factura ya no recibirá recordatorios automáticos'
            : 'Recordatorios automáticos reactivados',
      );
    },
    onError: (error) => toast.error(error.message),
  });

  const quitarPagoMutation = useMutation({
    mutationFn: async () => {
      if (!factura) return;
      await vaciarPagosFactura([id], nombreUsuarioActual);
      await registrarEvento('factura', id, 'Pagos anulados — vuelve a Pendiente');
    },
    onSuccess: () => toast.success('Pagos anulados, la factura vuelve a Pendiente'),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['facturas'] });
      queryClient.invalidateQueries({ queryKey: ['pagos_factura'] });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
      queryClient.invalidateQueries({ queryKey: ['movimientos_banco'] });
      queryClient.invalidateQueries({ queryKey: ['documento_eventos', 'factura', id] });
      refetchFactura();
    },
    onError: (error) => toast.error(error.message),
  });

  const [notaInternaLocal, setNotaInternaLocal] = useState(presupuesto?.nota_interna ?? '');
  useEffect(() => {
    setNotaInternaLocal(presupuesto?.nota_interna ?? '');
  }, [presupuesto?.nota_interna]);

  const notaInternaMutation = useMutation({
    mutationFn: async (valor: string) => {
      const { error } = await supabase
        .from('presupuestos')
        .update({ nota_interna: valor || null })
        .eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['presupuesto', id] });
      refetchPresupuesto();
      toast.success('Nota interna guardada');
    },
    onError: (error) => toast.error(error.message),
  });

  const handleVerPdfTraducido = async () => {
    try {
      if (presupuesto) await conAvisoDescarga(() => verPdfPresupuestoTraducido(presupuesto), toast);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el PDF traducido'));
    }
  };

  const handleDescargarPdfTraducido = async () => {
    try {
      if (presupuesto)
        await conAvisoDescarga(() => generarPdfPresupuestoTraducido(presupuesto), toast);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el PDF traducido'));
    }
  };

  const [linkDocumensoModal, setLinkDocumensoModal] = useState<string | null>(null);

  const enviarDocumensoMutation = useMutation({
    mutationFn: async (regenerar: boolean = false) => {
      if (!presupuesto) throw new Error('Presupuesto no cargado');
      return enviarPresupuestoAFirmar(presupuesto, { regenerar });
    },
    onSuccess: async (resultado) => {
      setLinkDocumensoModal(resultado.signingUrl);
      if (presupuesto?.visita_id) {
        await notaSistema(
          presupuesto.visita_id,
          `Presupuesto ${presupuesto.numero} enviado a firmar con Documenso`,
        );
      }
      await registrarEvento('presupuesto', id, 'Enviado a firmar con Documenso');
      queryClient.invalidateQueries({ queryKey: ['presupuestos'] });
      queryClient.invalidateQueries({ queryKey: ['documento_eventos', 'presupuesto', id] });
      refetchPresupuesto();
    },
    onError: (error) => toast.error(error.message),
  });

  const handleObtenerFirma = () => {
    if (presupuesto?.documenso_signing_url) {
      setLinkDocumensoModal(presupuesto.documenso_signing_url);
    } else {
      enviarDocumensoMutation.mutate(false);
    }
  };

  const copiarLinkDocumenso = () => {
    if (!linkDocumensoModal) return;
    navigator.clipboard.writeText(linkDocumensoModal);
    toast.success('Enlace copiado');
  };

  const [descargandoFirmado, setDescargandoFirmado] = useState<'firmado' | 'certificado' | null>(
    null,
  );
  const handleDescargarFirmado = async (clase: 'firmado' | 'certificado') => {
    setDescargandoFirmado(clase);
    try {
      await descargarDocumentoFirmado(id, clase);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo descargar el documento firmado'));
    } finally {
      setDescargandoFirmado(null);
    }
  };

  // Enviar el presupuesto a Ricardo por WhatsApp (PDF + resumen en español), ver compartirWhatsapp.ts.
  const [enviandoRicardo, setEnviandoRicardo] = useState(false);
  const handleEnviarRicardo = async () => {
    if (!presupuesto) return;
    setEnviandoRicardo(true);
    try {
      const resultado = await compartirPresupuestoConRicardo(presupuesto);
      if (resultado === 'compartido') toast.success('Presupuesto compartido');
      if (resultado === 'wa_me')
        toast.warning('PDF descargado y chat de Ricardo abierto: adjunta el PDF al mensaje');
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo enviar el presupuesto a Ricardo'));
    } finally {
      setEnviandoRicardo(false);
    }
  };

  // «Preparar email» (2026-12-10): borrador en Gmail con el PDF adjunto; nunca envía nada.
  const [preparandoEmail, setPreparandoEmail] = useState(false);
  const handlePrepararEmail = async () => {
    const email = (tipo === 'presupuesto' ? presupuesto?.cliente_email : factura?.cliente_email)?.trim();
    if (!email) return toast.error('El cliente no tiene email en el CRM: añádelo antes de preparar el correo.');
    setPreparandoEmail(true);
    try {
      const r =
        tipo === 'presupuesto' && presupuesto
          ? await prepararEmailDocumento({ tipo: 'presupuesto', presupuesto })
          : await prepararEmailDocumento({ tipo: 'factura', factura: factura! });
      toast.success(
        `Borrador creado en Gmail para ${r.email}${r.avisoCuenta ? ' (con aviso de cambio de cuenta bancaria)' : ''}. Revísalo y envíalo desde Gmail.`,
      );
      if (r.avisos.length) toast.warning(`Borrador creado, pero no se registró todo: ${r.avisos.join(' · ')}`);
      queryClient.invalidateQueries({ queryKey: ['documento_eventos', tipo, id] });
      queryClient.invalidateQueries({ queryKey: ['notas_cliente'] });
      queryClient.invalidateQueries({ queryKey: ['funnel_eventos'] });
      if (tipo === 'factura') refetchFactura();
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo preparar el email'));
    } finally {
      setPreparandoEmail(false);
    }
  };

  const handleDescargarPdf = async () => {
    try {
      if (tipo === 'presupuesto' && presupuesto)
        await conAvisoDescarga(() => generarPdfPresupuesto(presupuesto), toast);
      if (tipo === 'factura' && factura) {
        // PDF congelado al emitirse (2026-12-10): la primera vez se guarda el de ahora.
        const aviso = await conAvisoDescarga(() => descargarPdfFactura(factura), toast);
        if (aviso) toast.warning(`PDF descargado, pero no se pudo guardar como emitido: ${aviso}`);
        refetchFactura();
      }
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el PDF'));
    }
  };

  const handleEliminar = async () => {
    if (
      !(await confirmar(
        `¿Eliminar ${tipo === 'presupuesto' ? 'el presupuesto' : 'la factura'} ${doc?.numero ?? ''}? Se moverá a la Papelera.${
          tipo === 'presupuesto' && presupuesto && tieneFirmaPendiente(presupuesto)
            ? ' Su enlace de firma pendiente se cancelará en Documenso.'
            : ''
        }`,
      ))
    )
      return;
    eliminarMutation.mutate();
  };

  const volver = () => (
    <button
      onClick={onClose}
      className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800 mb-3"
    >
      <ArrowLeft size={15} />
      Volver a {tipo === 'presupuesto' ? 'presupuestos' : 'facturas'}
    </button>
  );

  if (!doc) return volver();

  if (editando) {
    if (tipo === 'presupuesto') {
      return (
        <PresupuestoForm
          presupuesto={presupuesto}
          onClose={() => {
            setEditando(false);
            refetchPresupuesto();
          }}
        />
      );
    }
    return (
      <FacturaForm
        factura={factura}
        onClose={() => {
          setEditando(false);
          refetchFactura();
        }}
      />
    );
  }

  if (facturandoCompleta && presupuesto) {
    return (
      <FacturaForm
        desdePresupuesto={presupuestoParaFacturaFinal}
        onClose={() => {
          setFacturandoCompleta(false);
          queryClient.invalidateQueries({ queryKey: ['documento_relaciones'] });
          queryClient.invalidateQueries({ queryKey: ['documento_eventos'] });
        }}
      />
    );
  }

  if (acompteAConstruir && presupuesto) {
    return (
      <FacturaForm
        desdePresupuesto={presupuesto}
        lineaAcompte={acompteAConstruir.linea}
        fechaAcompte={acompteAConstruir.fecha}
        onClose={() => {
          setAcompteAConstruir(null);
          queryClient.invalidateQueries({ queryKey: ['documento_relaciones'] });
          queryClient.invalidateQueries({ queryKey: ['documento_eventos'] });
        }}
      />
    );
  }

  if (creandoAvenant && presupuesto) {
    return (
      <PresupuestoForm
        presupuesto={null}
        avenantDe={presupuesto}
        onClose={() => {
          setCreandoAvenant(false);
          queryClient.invalidateQueries({ queryKey: ['documento_relaciones'] });
          queryClient.invalidateQueries({ queryKey: ['presupuestos'] });
        }}
      />
    );
  }

  if (creandoNormalVinculado && presupuesto) {
    return (
      <PresupuestoForm
        presupuesto={null}
        desdeOrientativo={presupuesto}
        onClose={() => {
          setCreandoNormalVinculado(false);
          queryClient.invalidateQueries({ queryKey: ['documento_relaciones'] });
        }}
      />
    );
  }

  const numero = doc.numero ?? '—';
  const titulo = doc.titulo ?? '';
  const estado = tipo === 'presupuesto' ? presupuesto!.estado : factura!.estado_cobro;
  const fechas =
    tipo === 'presupuesto'
      ? `${fechaCorta(presupuesto!.fecha_emision)} → ${fechaCorta(presupuesto!.fecha_validez)}`
      : `${fechaCorta(factura!.fecha_factura)} → ${fechaCorta(factura!.fecha_vence)}`;

  return (
    <div className="animate-[scale-in_180ms_ease-out]">
      {volver()}
      <div className="flex items-start justify-between gap-3 flex-wrap mb-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-1">
            {tipo === 'presupuesto'
              ? presupuesto?.tipo === 'orientativo'
                ? 'Presupuesto orientativo'
                : 'Presupuesto'
              : 'Factura'}
          </p>
          <h1 className="text-lg font-semibold text-gray-900">
            {numero}
            {titulo && <span className="font-normal text-gray-500"> · {titulo}</span>}
          </h1>
          <div className="flex items-center gap-2 mt-1.5">
            {cobroPresupuesto === 'Pagado' ? (
              <Badge variant="pagado">Pagado</Badge>
            ) : cobroPresupuesto === 'Primer pago recibido' ? (
              <Badge variant="confirmada">Primer pago recibido</Badge>
            ) : (
              <Badge
                variant={
                  tipo === 'presupuesto' &&
                  estado === 'Aceptado' &&
                  presupuesto?.tipo === 'orientativo'
                    ? 'aceptado-orientativo'
                    : (VARIANTE_ESTADO[estado] ?? 'default')
                }
              >
                {estado}
              </Badge>
            )}
            <span className="text-xs text-gray-400">{fechas}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="secondary" onClick={handleDescargarPdf}>
            <span className="flex items-center gap-1.5">
              <Download size={14} />
              Descargar PDF
            </span>
          </Button>
          {doc?.numero && (
            <Button
              variant="secondary"
              onClick={handlePrepararEmail}
              disabled={preparandoEmail}
              title="Crea un borrador en Gmail con el PDF adjunto (no envía nada)"
            >
              <span className="flex items-center gap-1.5">
                <Mail size={14} />
                {preparandoEmail ? 'Preparando…' : 'Preparar email'}
              </span>
            </Button>
          )}
          {/* PDF firmado y certificado de firma de Documenso a la vista, no escondidos en el paso 7
              del formulario de edición (petición de Gabriel 2026-09-26). */}
          {tipo === 'presupuesto' && presupuesto?.firmado && (
            <Button
              variant="secondary"
              onClick={() => handleDescargarFirmado('firmado')}
              disabled={descargandoFirmado !== null}
            >
              <span className="flex items-center gap-1.5">
                <Download size={14} />
                {descargandoFirmado === 'firmado' ? 'Descargando…' : 'PDF firmado'}
              </span>
            </Button>
          )}
          {tipo === 'presupuesto' && presupuesto?.firmado && presupuesto.documenso_envelope_id && (
            <Button
              variant="secondary"
              onClick={() => handleDescargarFirmado('certificado')}
              disabled={descargandoFirmado !== null}
            >
              <span className="flex items-center gap-1.5">
                <FileSignature size={14} />
                {descargandoFirmado === 'certificado' ? 'Descargando…' : 'Certificado de firma'}
              </span>
            </Button>
          )}
          {tipo === 'presupuesto' && presupuesto && (
            <Button variant="secondary" onClick={handleEnviarRicardo} disabled={enviandoRicardo}>
              <span className="flex items-center gap-1.5">
                <MessageCircle size={14} />
                {enviandoRicardo ? 'Preparando…' : 'Enviar a Ricardo'}
              </span>
            </Button>
          )}
          <Button variant="primary" onClick={() => setEditando(true)}>
            <span className="flex items-center gap-1.5">
              <Pencil size={14} />
              Editar
            </span>
          </Button>
          {tipo === 'presupuesto' &&
            presupuesto &&
            presupuesto.tipo !== 'orientativo' &&
            !presupuesto.firmado && (
              <Button
                variant="secondary"
                onClick={handleObtenerFirma}
                disabled={enviarDocumensoMutation.isPending}
              >
                <span className="flex items-center gap-1.5">
                  <FileSignature size={14} />
                  {enviarDocumensoMutation.isPending
                    ? 'Generando…'
                    : presupuesto.documenso_signing_url
                      ? 'Ver enlace de firma'
                      : 'Obtener enlace de firma'}
                </span>
              </Button>
            )}
          <DropdownMenu
            acciones={[
              ...(tipo === 'presupuesto' && presupuesto
                ? ([
                    {
                      label: 'Marcar aceptado',
                      onClick: () => cambiarEstadoMutation.mutate('Aceptado'),
                      oculto: presupuesto.estado === 'Aceptado',
                    },
                    {
                      label: 'Marcar pendiente',
                      onClick: () => cambiarEstadoMutation.mutate('Pendiente'),
                      oculto:
                        presupuesto.estado === 'Pendiente' || presupuesto.estado === 'Aceptado',
                    },
                    {
                      label: 'Marcar rechazado',
                      onClick: () => cambiarEstadoMutation.mutate('Rechazado'),
                      oculto: presupuesto.estado === 'Rechazado',
                    },
                    {
                      label:
                        avenantsAceptados.length > 0
                          ? 'Crear factura final (con avenants)'
                          : 'Crear factura completa',
                      onClick: abrirFacturaFinal,
                      oculto: !(
                        presupuesto.estado === 'Aceptado' &&
                        presupuesto.tipo !== 'orientativo' &&
                        !presupuesto.avenant_de_id
                      ),
                    },
                    {
                      label: 'Crear anticipo (acompte)',
                      onClick: () => abrirAcompte(plazos.find((x) => !x.factura)?.indice ?? 0),
                      oculto: !(
                        presupuesto.estado === 'Aceptado' &&
                        presupuesto.tipo !== 'orientativo' &&
                        !presupuesto.avenant_de_id
                      ),
                    },
                    {
                      label: 'Crear avenant (trabajos añadidos)',
                      onClick: () => setCreandoAvenant(true),
                      oculto: !(
                        presupuesto.estado === 'Aceptado' &&
                        presupuesto.tipo !== 'orientativo' &&
                        !presupuesto.avenant_de_id
                      ),
                    },
                    {
                      label: 'Crear presupuesto normal vinculado',
                      onClick: () => setCreandoNormalVinculado(true),
                      oculto: !(
                        presupuesto.estado === 'Aceptado' && presupuesto.tipo === 'orientativo'
                      ),
                    },
                  ] satisfies AccionMenu[])
                : []),
              ...(tipo === 'factura' && factura
                ? ([
                    {
                      label:
                        factura.tipo === 'rectificativa'
                          ? 'Reembolsos al cliente'
                          : factura.estado_cobro === 'Cobrada'
                            ? 'Ver pagos'
                            : 'Registrar pago',
                      onClick: () => setRegistrandoPago(true),
                    },
                    {
                      label: 'Recordar pago (WhatsApp / email)',
                      onClick: () => setRecordandoPago(true),
                      oculto: factura.estado_cobro === 'Cobrada' || factura.tipo === 'rectificativa',
                    },
                    {
                      label: 'Anular todos los pagos',
                      onClick: () => quitarPagoMutation.mutate(),
                      oculto: !(factura.monto_pagado ?? 0),
                    },
                    {
                      label: 'Cancelar reseña automática',
                      onClick: () => cancelarResenaAutoMutation.mutate(),
                      oculto: factura.resena_auto_estado !== 'programada',
                    },
                    {
                      label: `Cancelar recordatorio de pago ${recordatorioProgramado?.paso ?? ''}/3`,
                      onClick: () => recordatoriosMutation.mutate('cancelar'),
                      oculto: !recordatorioProgramado,
                    },
                    {
                      label: 'No enviar recordatorios de pago',
                      onClick: () => recordatoriosMutation.mutate('desactivar'),
                      oculto:
                        !!factura.recordatorios_desactivados ||
                        factura.tipo === 'rectificativa' ||
                        factura.estado_cobro === 'Cobrada',
                    },
                    {
                      label: 'Reactivar recordatorios de pago',
                      onClick: () => recordatoriosMutation.mutate('reactivar'),
                      oculto: !factura.recordatorios_desactivados,
                    },
                  ] satisfies AccionMenu[])
                : []),
              { label: 'Eliminar', onClick: handleEliminar, destructivo: true },
            ]}
          />
        </div>
      </div>

      <Modal
        open={!!linkDocumensoModal}
        onClose={() => setLinkDocumensoModal(null)}
        title="Enlace de firma"
      >
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Input value={linkDocumensoModal ?? ''} readOnly className="flex-1" />
            <Button size="sm" variant="secondary" onClick={copiarLinkDocumenso}>
              <span className="flex items-center gap-1">
                <Copy size={13} />
                Copiar
              </span>
            </Button>
            <a
              href={linkDocumensoModal ?? '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="bg-white border border-gray-200 text-gray-700 px-3 py-1.5 rounded-sm text-sm flex items-center gap-1 hover:bg-brand-light"
            >
              <ExternalLink size={13} />
              Abrir
            </a>
          </div>
          <p className="text-xs text-gray-400">
            Comparte este enlace con el cliente para que firme. Al firmar, el presupuesto pasará a
            "Aceptado" automáticamente.
          </p>
          <Button
            size="sm"
            variant="secondary"
            onClick={() => enviarDocumensoMutation.mutate(true)}
            disabled={enviarDocumensoMutation.isPending}
            className="self-start"
          >
            {enviarDocumensoMutation.isPending ? 'Generando…' : 'Generar nuevo enlace'}
          </Button>
        </div>
      </Modal>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-5 items-start">
        <div>
          {tipo === 'presupuesto' ? (
            <PresupuestoPreview presupuesto={presupuesto!} />
          ) : (
            <FacturaPreview factura={factura!} />
          )}
        </div>

        <div className="flex flex-col gap-4">
          {tipo === 'presupuesto' && presupuesto && (
            <section className="bg-surface border border-gray-200 rounded-sm p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2 flex items-center gap-1.5">
                <StickyNote size={13} />
                Nota interna (no sale en el PDF)
              </p>
              <EditorTexto
                value={notaInternaLocal}
                onChange={setNotaInternaLocal}
                placeholder="Recordatorios, referencias a otros presupuestos, pendientes con Gabriel... nunca de cara al cliente."
                rows={3}
                idioma="es"
              />
              {notaInternaLocal !== (presupuesto.nota_interna ?? '') && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-2"
                  onClick={() => notaInternaMutation.mutate(notaInternaLocal)}
                  disabled={notaInternaMutation.isPending}
                >
                  {notaInternaMutation.isPending ? 'Guardando...' : 'Guardar nota interna'}
                </Button>
              )}
            </section>
          )}

          {tipo === 'presupuesto' && presupuesto?.avenant_de_id && (
            <section className="bg-brand-light border border-gray-200 rounded-sm p-3.5 text-sm text-gray-700">
              Avenant: se firma aparte y su importe se factura con la factura final del presupuesto
              original (sin acomptes propios). Ábrelo desde «Relaciones».
            </section>
          )}

          {plazos.length > 0 && (
            <section className="bg-surface border border-gray-200 rounded-sm p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">
                Plan de pago
              </p>
              <div className="flex flex-col gap-1.5">
                {plazos.map((e) => {
                  const primerPendiente = plazos.find((x) => !x.factura)?.indice === e.indice;
                  return (
                    <div
                      key={e.indice}
                      className="flex items-center justify-between gap-2 text-sm border border-gray-200 rounded-sm px-3 py-1.5"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-gray-800 truncate">{e.plazo.concepto}</p>
                        <p
                          className={`text-xs ${e.factura ? 'text-brand' : e.vencido ? 'text-amber-700' : 'text-gray-400'}`}
                        >
                          {e.factura
                            ? `Facturado · ${e.factura.numero ?? ''}`
                            : e.plazo.fecha_prevista
                              ? `${e.vencido ? 'Tocaba facturar el' : 'Previsto para el'} ${fechaCorta(e.plazo.fecha_prevista)}`
                              : e.esUltimo
                                ? 'Con la factura final'
                                : 'Pendiente de facturar'}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs text-gray-600">
                          {formatearPrecio(e.plazo.importe)}
                        </span>
                        {!e.factura && !e.esUltimo && primerPendiente && (
                          <Button
                            size="sm"
                            variant="secondary"
                            onClick={() => abrirAcompte(e.indice)}
                          >
                            Facturar
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="bg-surface border border-gray-200 rounded-sm p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">
              Relaciones
            </p>
            {!relaciones || relaciones.length === 0 ? (
              <p className="text-sm text-gray-400">No hay relaciones.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {relaciones.map((r) => (
                  <button
                    key={`${r.tipo}-${r.id}`}
                    onClick={() => onAbrirOtro(r.tipo, r.id)}
                    className="flex items-center justify-between gap-2 text-sm border border-gray-200 rounded-sm px-3 py-1.5 hover:border-brand hover:bg-brand-light text-left"
                  >
                    <span className="font-medium text-gray-800">{r.label}</span>
                    <span className="text-xs text-gray-400">{r.sublabel}</span>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className="bg-surface border border-gray-200 rounded-sm p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-3">
              Eventos
            </p>
            {!eventos || eventos.length === 0 ? (
              <p className="text-sm text-gray-400">Sin eventos registrados.</p>
            ) : (
              <ol className="flex flex-col gap-3">
                {eventos.map((e, i) => (
                  <li key={e.id} className="flex gap-2.5">
                    <div className="flex flex-col items-center shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-brand mt-1.5" />
                      {i < eventos.length - 1 && <span className="flex-1 w-px bg-gray-200 mt-1" />}
                    </div>
                    <div className="pb-1">
                      <p className="text-sm text-gray-800">{e.evento}</p>
                      <p className="text-xs text-gray-400">
                        {new Date(e.created_at).toLocaleString('es', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="bg-surface border border-gray-200 rounded-sm p-3.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2">
              Cliente
            </p>
            {cliente ? (
              <button
                onClick={() => setClienteAbierto(true)}
                className="w-full text-left border border-gray-200 rounded-sm px-3 py-2.5 hover:border-brand transition-colors"
              >
                <p className="text-sm font-semibold text-gray-900">{doc.cliente_nombre}</p>
                <p className="text-xs text-gray-500 mt-0.5">{doc.cliente_dir || '—'}</p>
                <p className="text-xs text-gray-500">
                  {[doc.cliente_tel, doc.cliente_email].filter(Boolean).join(' · ')}
                </p>
                <p className="text-xs text-brand mt-1.5">Ver ficha completa del cliente</p>
              </button>
            ) : (
              <div className="border border-gray-200 rounded-sm px-3 py-2.5">
                <p className="text-sm font-semibold text-gray-900">{doc.cliente_nombre || '—'}</p>
                <p className="text-xs text-gray-500 mt-0.5">{doc.cliente_dir || '—'}</p>
                <p className="text-xs text-gray-500">
                  {[doc.cliente_tel, doc.cliente_email].filter(Boolean).join(' · ')}
                </p>
              </div>
            )}
            {tipo === 'presupuesto' &&
              (() => {
                const faltantes = camposContactoFaltantes({
                  nombre: doc.cliente_nombre,
                  telefono: doc.cliente_tel,
                  direccion: doc.cliente_dir,
                  email: doc.cliente_email,
                });
                if (faltantes.length === 0) return null;
                return (
                  <p className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-sm px-2.5 py-1.5 mt-2 flex items-center gap-2">
                    <AlertTriangle size={13} className="shrink-0" />
                    Faltan datos de contacto: {faltantes.join(', ')}.
                  </p>
                );
              })()}
          </section>

          {tipo === 'presupuesto' && presupuesto && (
            <section className="bg-surface border border-gray-200 rounded-sm p-3.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mb-2 flex items-center gap-1.5">
                <Languages size={13} />
                Traducción (uso interno)
              </p>
              {presupuesto.traduccion ? (
                <div className="flex flex-col gap-2">
                  <p className="text-xs text-gray-500">
                    {presupuesto.traduccion.idioma} · generada{' '}
                    {fechaCorta(presupuesto.traduccion.generado_en?.slice(0, 10))}
                  </p>
                  {traduccionDesactualizada(presupuesto) && (
                    <p className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-sm px-2.5 py-1.5 flex items-center gap-2">
                      <AlertTriangle size={13} className="shrink-0" />
                      Desactualizada: el presupuesto ha cambiado desde que se generó la traducción.
                      El PDF traducido no reflejará el cambio hasta que se vuelva a generar
                      (pídeselo a Claude, o guarda el presupuesto desde «Editar»).
                    </p>
                  )}
                  <div className="flex gap-2 flex-wrap">
                    <Button size="sm" variant="secondary" onClick={handleVerPdfTraducido}>
                      <span className="flex items-center gap-1.5">
                        <Eye size={13} />
                        Ver PDF
                      </span>
                    </Button>
                    <Button size="sm" variant="secondary" onClick={handleDescargarPdfTraducido}>
                      <span className="flex items-center gap-1.5">
                        <Download size={13} />
                        Descargar
                      </span>
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-gray-400">
                  Sin traducción todavía — pídesela al agente creador de presupuestos, la genera él
                  mismo sin coste.
                </p>
              )}
            </section>
          )}
        </div>
      </div>

      {tipo === 'presupuesto' && (
        <CrearAcompteModal
          presupuesto={creandoAcompte ? presupuesto! : null}
          plazoInicial={plazoAcompte}
          onClose={() => setCreandoAcompte(false)}
          onCrear={(opts) => {
            setCreandoAcompte(false);
            setAcompteAConstruir(opts);
          }}
        />
      )}
      <ClienteFicha
        cliente={cliente}
        open={clienteAbierto}
        onClose={() => setClienteAbierto(false)}
      />
      {tipo === 'factura' && factura && (
        <RecordatorioPagoModal
          factura={recordandoPago ? factura : null}
          onClose={() => setRecordandoPago(false)}
        />
      )}
      {tipo === 'factura' && factura && (
        <RegistrarPagoModal
          factura={registrandoPago ? (factura ?? null) : null}
          onClose={() => {
            setRegistrandoPago(false);
            queryClient.invalidateQueries({ queryKey: ['documento_eventos', 'factura', id] });
            refetchFactura();
          }}
        />
      )}
    </div>
  );
}
