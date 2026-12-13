import { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { notaSistema } from '../../../lib/notaSistema';
import { sincronizarPipelineCliente } from '../../../lib/pipelineSync';
import { registrarEvento } from '../../../lib/eventos';
import { registrarEventoFunnel } from '../../../lib/funnelTracking';
import { congelarTerminosCondicionesPorId } from '../../../lib/terminos';
import { recontabilizarFactura, cargarAcomptesDeducibles, pagosActivosDe } from '../../../lib/pagosFactura';
import { notasLegales } from '../../../lib/generarPdfFactura';
import { descargarPdfFactura, congelarPdfFacturaEmitida } from '../../../lib/pdfFacturaCongelado';
import { conAvisoDescarga } from '../../../lib/conAvisoDescarga';
import { mensajeError } from '../../../lib/mensajeError';
import { cargarEntidad, cargarConfigCompleta } from '../../../lib/pdfEmpresa';
import { renderizarTC } from '../../../lib/terminos';
import { useAuth } from '../../../hooks/useAuth';
import { useToast } from '../../../hooks/useToast';
import { Input } from '../../../components/ui/Input';
import { EditorTexto } from '../../../components/ui/EditorTexto';
import { Select } from '../../../components/ui/Select';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { ImporteInput } from '../../../components/ui/ImporteInput';
import { ClienteForm } from '../../clientes/ClienteForm';
import { agruparClientes } from '../../clientes/types';
import type { Visita } from '../../visitas/types';
import { LineasEditor } from '../LineasEditor';
import { enfocarLinea } from '../../../lib/enfocarError';
import { DocumentoPreview, configPlantillaDesde } from '../DocumentoPreview';
import { SelectorIva } from '../SelectorIva';
import { tipoIvaPorDefecto, mencionIvaReducida } from '../iva';
import { claseColorEstado } from '../estadoColor';
import {
  METODOS_PAGO,
  lineaVacia,
  calcularLinea,
  calcularTotales,
  porcentajeIva,
  paisDesdeTipoIva,
  validarLineas,
  lineasDeduccionAcomptes,
  lineasRectificativa,
  totalConIvaFactura,
  fraccionTvaExigibleRectificativa,
  tituloDocumentoFactura,
  textoEstadoDocumentoFactura,
} from './types';
import type { Factura, NuevaFactura, Linea, TipoFactura } from './types';
import type { Presupuesto } from '../presupuestos/types';
import { hoyLocalIso, sumarDiasIso, diasEntreIso, opcionesPlazoConActual } from '../../../lib/fechas';
import { marcarVersionEnCursoAceptada } from '../presupuestos/versionesAcciones';
import { formatearPrecio, admitePrecioNegativo, lineaInvalida } from '../lineas';
import {
  pendientePorLinea,
  seleccionCompleta,
  lineasRectificativaParcial,
  validarRectificacionParcial,
  type ModoRectificacion,
  type SeleccionRectificacion,
} from './rectificativaParcial';

type FilaRectificacion = { activa: boolean; modo: ModoRectificacion; valor: number };

// Fechas en hora local y aritmética de días sin zona horaria (src/lib/fechas.ts): la versión local
// anterior restaba un día al vencimiento — "7 días" guardaba 6 y el selector salía vacío
// (hallazgo real de Gabriel, auditoría 2026-09-26).
const fechaHoy = hoyLocalIso;
const sumarDias = sumarDiasIso;
const diasEntre = diasEntreIso;

const OPCIONES_VENCIMIENTO = [
  { value: '0', label: 'El mismo día' },
  { value: '1', label: '1 día' },
  { value: '7', label: '7 días' },
];

type FormState = {
  titulo: string;
  tipo: TipoFactura;
  factura_original_id: string | null;
  presupuesto_id: string | null;
  visita_id: string | null;
  pais: string;
  cliente_nombre: string;
  cliente_dir: string;
  cliente_email: string;
  cliente_tel: string;
  idioma: string;
  fecha_factura: string;
  fecha_vence: string;
  tipo_iva: string;
  lineas: Linea[];
  metodo_pago: string;
  nota: string;
  estado_cobro: string;
  estructura_anterior: boolean;
};

function vacio(): FormState {
  return {
    titulo: '',
    tipo: 'normal',
    factura_original_id: null,
    presupuesto_id: null,
    visita_id: null,
    pais: 'España',
    cliente_nombre: '',
    cliente_dir: '',
    cliente_email: '',
    cliente_tel: '',
    idioma: 'Español',
    fecha_factura: fechaHoy(),
    fecha_vence: sumarDias(fechaHoy(), 7),
    tipo_iva: 'IVA_21',
    lineas: [lineaVacia()],
    metodo_pago: 'Transferencia',
    nota: '',
    estado_cobro: 'Pendiente',
    estructura_anterior: false,
  };
}

type FacturaFormProps = {
  onClose: () => void;
  factura?: Factura | null;
  desdePresupuesto?: Presupuesto | null;
  lineaAcompte?: Linea | null;
  fechaAcompte?: string | null;
  facturaOriginal?: Factura | null;
  clienteInicialId?: string;
  idiomaInicial?: string;
};

export function FacturaForm({
  onClose,
  factura,
  desdePresupuesto,
  lineaAcompte,
  fechaAcompte,
  facturaOriginal,
  clienteInicialId,
  idiomaInicial,
}: FacturaFormProps) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState<FormState>(vacio());
  const [clienteSeleccionado, setClienteSeleccionado] = useState('');
  const [creandoCliente, setCreandoCliente] = useState(false);
  const [notaActivada, setNotaActivada] = useState(false);
  const [erroresVisibles, setErroresVisibles] = useState(false);

  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';
  const esManual = !factura && !desdePresupuesto && !facturaOriginal;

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
    enabled: esManual,
  });

  const clientes = useMemo(() => agruparClientes(visitas ?? []), [visitas]);

  // Anticipos (acompte) ya facturados de este mismo presupuesto — para mostrar el resumen
  // "Acomptes versés / Reste à payer" en la vista previa de la factura final (Total HT/TTC intactos,
  // el descuento se muestra como resumen, no como línea negativa en la tabla de conceptos).
  // Incluye las rectificativas de esos acomptes (restan lo ya anulado) y su estructura_anterior.
  const { data: acomptesPrevios } = useQuery({
    queryKey: ['facturas', 'acomptes_previos', form.presupuesto_id, factura?.id],
    queryFn: () => cargarAcomptesDeducibles(form.presupuesto_id!, factura?.id ?? null),
    enabled: !!form.presupuesto_id && form.tipo === 'normal',
  });

  // Nada impedía crear dos facturas 'normal' del mismo presupuesto — cada una descontaría sus
  // propios acomptes, así que un error humano podía descontar el mismo anticipo dos veces (bug
  // real, corregido 2026-09-10). Solo se comprueba al CREAR (no al editar la que ya existe).
  const { data: facturaNormalExistente } = useQuery({
    queryKey: ['facturas', 'normal-existente', form.presupuesto_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('facturas')
        .select('id, numero')
        .eq('presupuesto_id', form.presupuesto_id!)
        .eq('tipo', 'normal')
        .is('eliminado_en', null)
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as { id: string; numero: string | null } | null;
    },
    enabled: !!form.presupuesto_id && form.tipo === 'normal' && !factura,
  });

  const { data: presupuestoOrigen } = useQuery({
    queryKey: ['presupuesto', 'numero', form.presupuesto_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos')
        .select('numero, condiciones_pago')
        .eq('id', form.presupuesto_id!)
        .single();
      if (error) throw error;
      return data as { numero: string | null; condiciones_pago: Record<string, string> | null };
    },
    enabled: !!form.presupuesto_id && !desdePresupuesto,
  });

  // Rectificativas previas sobre esta misma factura original: una segunda rectificativa podía
  // duplicar sin darse cuenta la corrección ya hecha por la primera (bug real, corregido
  // 2026-09-10). Desde 2026-12-10 lo ya rectificado se descuenta solo (pendientePorLinea) y no deja
  // rectificar más de lo pendiente.
  const { data: rectificativasPrevias } = useQuery({
    queryKey: ['facturas', 'rectificativas-de', facturaOriginal?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('facturas')
        .select('id, numero, lineas')
        .eq('factura_original_id', facturaOriginal!.id)
        .eq('tipo', 'rectificativa')
        .is('eliminado_en', null);
      if (error) throw error;
      return data as { id: string; numero: string | null; lineas: Linea[] }[];
    },
    enabled: !!facturaOriginal,
  });

  // Rectificativa parcial (2026-12-10): se eligen las líneas y la cantidad o el importe de cada una;
  // por defecto, todo lo que queda por rectificar descontando las rectificativas anteriores.
  const previasLineas = useMemo(
    () => (rectificativasPrevias ?? []).map((r) => r.lineas),
    [rectificativasPrevias],
  );
  const pendientesRect = useMemo(
    () => (facturaOriginal ? pendientePorLinea(facturaOriginal.lineas, previasLineas) : []),
    [facturaOriginal, previasLineas],
  );
  const [filasRect, setFilasRect] = useState<Record<number, FilaRectificacion> | null>(null);
  useEffect(() => {
    if (!facturaOriginal || !rectificativasPrevias) return;
    const porDefecto = seleccionCompleta(facturaOriginal.lineas, previasLineas);
    setFilasRect(
      Object.fromEntries(
        porDefecto.map((x) => [x.indice, { activa: true, modo: x.modo, valor: x.valor }]),
      ),
    );
  }, [facturaOriginal, rectificativasPrevias, previasLineas]);
  const seleccionRect = useMemo<SeleccionRectificacion[]>(
    () =>
      Object.entries(filasRect ?? {})
        .filter(([, f]) => f.activa)
        .map(([indice, f]) => ({ indice: Number(indice), modo: f.modo, valor: f.valor })),
    [filasRect],
  );
  useEffect(() => {
    if (!facturaOriginal || !filasRect) return;
    setForm((f) => ({
      ...f,
      lineas: lineasRectificativaParcial(
        facturaOriginal.lineas,
        seleccionRect.filter((x) => x.valor > 0),
        f.tipo_iva,
      ),
    }));
  }, [facturaOriginal, filasRect, seleccionRect]);
  const cambiarFilaRect = (indice: number, cambios: Partial<FilaRectificacion>) =>
    setFilasRect((actual) => {
      const pendiente = pendientesRect[indice];
      const linea = facturaOriginal?.lineas[indice];
      const base: FilaRectificacion = actual?.[indice] ?? {
        activa: false,
        modo: 'cantidad',
        valor: Math.abs(pendiente?.cantidad ?? linea?.cantidad ?? 0),
      };
      const fila = { ...base, ...cambios };
      // Al cambiar de modo se propone el máximo pendiente en el nuevo modo.
      if (cambios.modo && cambios.modo !== base.modo && pendiente)
        fila.valor = Math.abs(cambios.modo === 'cantidad' ? pendiente.cantidad : pendiente.importe);
      return { ...(actual ?? {}), [indice]: fila };
    });

  useEffect(() => {
    if (factura) {
      setForm({
        titulo: factura.titulo ?? '',
        tipo: factura.tipo ?? 'normal',
        factura_original_id: factura.factura_original_id ?? null,
        presupuesto_id: factura.presupuesto_id,
        visita_id: factura.visita_id,
        pais: factura.pais ?? paisDesdeTipoIva(factura.tipo_iva) ?? 'España',
        cliente_nombre: factura.cliente_nombre ?? '',
        cliente_dir: factura.cliente_dir ?? '',
        cliente_email: factura.cliente_email ?? '',
        cliente_tel: factura.cliente_tel ?? '',
        idioma: factura.idioma,
        fecha_factura: factura.fecha_factura ?? fechaHoy(),
        fecha_vence: factura.fecha_vence ?? sumarDias(fechaHoy(), 7),
        tipo_iva: factura.tipo_iva ?? 'IVA_21',
        lineas: factura.lineas.length > 0 ? factura.lineas : [lineaVacia()],
        metodo_pago: factura.metodo_pago ?? 'Transferencia',
        nota: factura.nota ?? '',
        estado_cobro: factura.estado_cobro,
        estructura_anterior: factura.estructura_anterior ?? false,
      });
      setNotaActivada(!!factura.nota);
    } else if (desdePresupuesto) {
      setForm({
        titulo: desdePresupuesto.titulo ?? '',
        tipo: lineaAcompte ? 'acompte' : 'normal',
        factura_original_id: null,
        presupuesto_id: desdePresupuesto.id,
        visita_id: desdePresupuesto.visita_id,
        pais: desdePresupuesto.pais ?? paisDesdeTipoIva(desdePresupuesto.tipo_iva) ?? 'España',
        cliente_nombre: desdePresupuesto.cliente_nombre ?? '',
        cliente_dir: desdePresupuesto.cliente_dir ?? '',
        cliente_email: desdePresupuesto.cliente_email ?? '',
        cliente_tel: desdePresupuesto.cliente_tel ?? '',
        idioma: desdePresupuesto.idioma,
        fecha_factura: lineaAcompte ? (fechaAcompte ?? fechaHoy()) : fechaHoy(),
        fecha_vence: sumarDias(lineaAcompte ? (fechaAcompte ?? fechaHoy()) : fechaHoy(), 7),
        tipo_iva: desdePresupuesto.tipo_iva ?? 'IVA_21',
        lineas: lineaAcompte ? [lineaAcompte] : desdePresupuesto.lineas.length > 0 ? desdePresupuesto.lineas : [lineaVacia()],
        metodo_pago: 'Transferencia',
        nota: '',
        estado_cobro: 'Pendiente',
        estructura_anterior: false,
      });
      setNotaActivada(false);
    } else if (facturaOriginal) {
      const notaRectificativa =
        facturaOriginal.idioma === 'Français'
          ? `Facture rectificative de la facture n° ${facturaOriginal.numero ?? '—'} du ${facturaOriginal.fecha_factura ?? '—'}.`
          : `Rectificativa de la factura n.º ${facturaOriginal.numero ?? '—'} de fecha ${facturaOriginal.fecha_factura ?? '—'}.`;
      setForm({
        titulo: facturaOriginal.titulo ?? '',
        tipo: 'rectificativa',
        factura_original_id: facturaOriginal.id,
        presupuesto_id: facturaOriginal.presupuesto_id,
        visita_id: facturaOriginal.visita_id,
        pais: facturaOriginal.pais ?? paisDesdeTipoIva(facturaOriginal.tipo_iva) ?? 'España',
        cliente_nombre: facturaOriginal.cliente_nombre ?? '',
        cliente_dir: facturaOriginal.cliente_dir ?? '',
        cliente_email: facturaOriginal.cliente_email ?? '',
        cliente_tel: facturaOriginal.cliente_tel ?? '',
        idioma: facturaOriginal.idioma,
        fecha_factura: fechaHoy(),
        fecha_vence: sumarDias(fechaHoy(), 7),
        tipo_iva: facturaOriginal.tipo_iva ?? 'IVA_21',
        lineas: lineasRectificativa(facturaOriginal.lineas, facturaOriginal.tipo_iva),
        metodo_pago: facturaOriginal.metodo_pago ?? 'Transferencia',
        nota: notaRectificativa,
        estado_cobro: 'Pendiente',
        estructura_anterior: facturaOriginal.estructura_anterior ?? false,
      });
      setNotaActivada(true);
    } else {
      setForm(vacio());
      setClienteSeleccionado('');
      setNotaActivada(false);
    }
  }, [factura, desdePresupuesto, lineaAcompte, fechaAcompte, facturaOriginal]);

  // "Facturar completo" desde un presupuesto con anticipos ya cobrados: sin esto, la factura final
  // vuelve a cobrar el importe íntegro del presupuesto en vez de solo lo que falta por pagar (los
  // anticipos quedarían pagados dos veces a efectos de estado_cobro/monto_pagado e ingresos). Se
  // añade una única vez, cuando termina de cargar acomptesPrevios — si el usuario la borra a mano
  // después, no se vuelve a insertar.
  const deduccionAcomptesAgregadaRef = useRef(false);
  useEffect(() => {
    deduccionAcomptesAgregadaRef.current = false;
  }, [desdePresupuesto?.id, lineaAcompte]);

  useEffect(() => {
    if (factura || !desdePresupuesto || lineaAcompte) return; // solo "Facturar completo", no edición ni acompte
    if (!acomptesPrevios || acomptesPrevios.length === 0) return;
    if (deduccionAcomptesAgregadaRef.current) return;
    deduccionAcomptesAgregadaRef.current = true;
    setForm((f) => {
      if (f.lineas.some((l) => admitePrecioNegativo(l.referencia))) return f;
      return { ...f, lineas: [...f.lineas, ...lineasDeduccionAcomptes(acomptesPrevios, f.tipo_iva, f.idioma)] };
    });
  }, [acomptesPrevios, factura, desdePresupuesto, lineaAcompte]);

  const handleSeleccionarCliente = (clienteId: string) => {
    setClienteSeleccionado(clienteId);
    const cliente = clientes.find((c) => c.id === clienteId);
    if (!cliente) return;
    const ultima = cliente.visitas[0];
    const nuevoPais = cliente.pais === 'Francia' ? 'Francia' : 'España';
    const nuevoTipo = tipoIvaPorDefecto(nuevoPais);
    setForm((f) => ({
      ...f,
      visita_id: ultima.id,
      pais: nuevoPais,
      cliente_nombre: `${cliente.nombre} ${cliente.apellidos}`,
      cliente_dir: ultima.direccion ?? '',
      cliente_email: cliente.email ?? '',
      cliente_tel: cliente.telefono,
      idioma: ultima.idioma === 'Français' ? 'Français' : 'Español',
      tipo_iva: nuevoTipo,
      lineas: f.lineas.map((l) => calcularLinea(l, porcentajeIva(nuevoTipo))),
    }));
  };

  // Precarga el cliente y el idioma elegidos en el asistente "Nueva factura" (IniciarFacturaPage), solo una vez.
  const clienteInicialAplicadoRef = useRef(false);
  useEffect(() => {
    if (!esManual || !clienteInicialId || clienteInicialAplicadoRef.current || clientes.length === 0) return;
    clienteInicialAplicadoRef.current = true;
    handleSeleccionarCliente(clienteInicialId);
    if (idiomaInicial) setForm((f) => ({ ...f, idioma: idiomaInicial }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esManual, clienteInicialId, idiomaInicial, clientes]);

  const handleClienteCreado = (cliente: Visita) => {
    setCreandoCliente(false);
    setClienteSeleccionado(cliente.id);
    setForm((f) => ({
      ...f,
      visita_id: cliente.id,
      pais: cliente.pais === 'Francia' ? 'Francia' : 'España',
      cliente_nombre: `${cliente.nombre} ${cliente.apellidos}`,
      cliente_dir: cliente.direccion ?? '',
      cliente_email: cliente.email ?? '',
      cliente_tel: cliente.telefono,
      idioma: cliente.idioma === 'Français' ? 'Français' : 'Español',
    }));
  };

  const porcentaje = porcentajeIva(form.tipo_iva);
  const { totalConIva, totalSinIva } = useMemo(() => calcularTotales(form.lineas), [form.lineas]);

  // Factura ya numerada: importes, fecha, IVA, país, cliente y tipo quedan fijos (también en la base
  // de datos, trigger proteger_factura_emitida). Se corrige con una rectificativa — art. 242 nonies A
  // ann. II CGI / RD 1619/2012 (auditoría 2026-10-01: antes se podía reescribir entera).
  const emitida = !!factura?.numero;

  const avisar = (texto: string, error: unknown) => toast.warning(`${texto}: ${(error as Error).message}`);

  const guardarMutation = useMutation({
    mutationFn: async () => {
      if (factura) {
        // Solo campos sin efecto fiscal. Los derivados (estado/monto/fecha de pago) y los de reseñas
        // los mantienen otros procesos: reenviarlos desde aquí pisaba cambios hechos mientras el
        // formulario estaba abierto.
        const { error } = await supabase
          .from('facturas')
          .update({
            titulo: form.titulo || null,
            cliente_email: form.cliente_email || null,
            cliente_tel: form.cliente_tel || null,
            fecha_vence: form.fecha_vence,
            metodo_pago: form.metodo_pago,
            nota: notaActivada ? form.nota || null : null,
          })
          .eq('id', factura.id);
        if (error) throw error;
        return { id: factura.id, numero: factura.numero, esNueva: false };
      }

      // Rectificativa: parte de su TVA que corrige TVA ya cobrada de la original (fijada al emitirla).
      let fraccion_tva_exigible: number | null = null;
      if (form.tipo === 'rectificativa' && facturaOriginal) {
        const cobradoOriginal = (await pagosActivosDe(facturaOriginal.id))
          .filter((p) => p.fecha <= form.fecha_factura)
          .reduce((s, p) => s + p.monto, 0);
        fraccion_tva_exigible = fraccionTvaExigibleRectificativa(
          calcularTotales(form.lineas).totalConIva,
          totalConIvaFactura(facturaOriginal),
          cobradoOriginal,
          (rectificativasPrevias ?? []).reduce((s, r) => s + Math.abs(totalConIvaFactura(r)), 0),
        );
      }

      const nueva: NuevaFactura = {
        // El número lo asigna la base de datos en el mismo INSERT (trigger asignar_numero_factura):
        // serie por emisor y tipo, orden cronológico y sin huecos si el guardado falla.
        numero: null,
        titulo: form.titulo || null,
        tipo: form.tipo,
        factura_original_id: form.factura_original_id,
        presupuesto_id: form.presupuesto_id,
        visita_id: form.visita_id,
        pais: form.pais,
        cliente_nombre: form.cliente_nombre || null,
        cliente_dir: form.cliente_dir || null,
        cliente_email: form.cliente_email || null,
        cliente_tel: form.cliente_tel || null,
        idioma: form.idioma,
        fecha_factura: form.fecha_factura,
        fecha_vence: form.fecha_vence,
        tipo_iva: form.tipo_iva,
        lineas: form.lineas,
        metodo_pago: form.metodo_pago,
        nota: notaActivada ? form.nota || null : null,
        estado_cobro: form.tipo === 'rectificativa' ? 'Aplicada' : 'Pendiente',
        estructura_anterior: form.estructura_anterior,
        fraccion_tva_exigible,
        fecha_pago: null,
        monto_pagado: null,
        resena_canal: null,
        resena_token: null,
        resena_enviado_en: null,
        resena_clic_en: null,
        resena_cortesia_enviada_en: null,
        resena_auto_estado: null,
        resena_auto_programada_en: null,
      };
      const { data, error } = await supabase.from('facturas').insert(nueva).select().single();
      if (error) throw error;
      const creada = data as Factura;
      const numero = creada.numero ?? '';

      // El asiento va justo después del INSERT y antes de todo lo accesorio: si algo de lo accesorio
      // falla, la factura no se queda sin contabilizar (así se perdió el de AC-2026-0021).
      try {
        await recontabilizarFactura(creada);
      } catch (error) {
        avisar(`Factura ${numero} creada, pero no se pudo registrar en el libro diario (aparecerá en el aviso de documentos sin asiento)`, error);
      }

      // PDF congelado tal como se emite (2026-12-10): lo que se descargue después es este fichero.
      try {
        await congelarPdfFacturaEmitida(creada);
      } catch (error) {
        avisar(`Factura ${numero} creada, pero no se pudo guardar su PDF emitido (se guardará la primera vez que se abra)`, error);
      }

      try {
        if (form.visita_id) {
          await notaSistema(form.visita_id, `Factura ${numero} creada por ${nombreUsuarioActual}`);
        }
        await registrarEvento('factura', creada.id, 'Factura creada');
        if (form.factura_original_id) {
          await registrarEvento('factura', form.factura_original_id, `Rectificada por la factura ${numero}`);
        }
      } catch (error) {
        avisar(`Factura ${numero} creada, pero falló la nota o el historial`, error);
      }
      if (form.presupuesto_id) {
        try {
          const tipoTexto = form.tipo === 'acompte' ? 'anticipo' : form.tipo === 'rectificativa' ? 'rectificativa' : 'completa/final';
          await registrarEvento('presupuesto', form.presupuesto_id, `Factura ${numero} generada (${tipoTexto})`);
          // Tener una factura implica que el presupuesto se aceptó, aunque nadie lo marcara a mano —
          // filtro .eq('estado','Pendiente') para no reactivar uno Rechazado (bug corregido 2026-08-18).
          const { data: aceptado, error: errorAceptar } = await supabase
            .from('presupuestos')
            .update({ estado: 'Aceptado' })
            .eq('id', form.presupuesto_id)
            .eq('estado', 'Pendiente')
            .select('id')
            .maybeSingle();
          if (errorAceptar) throw errorAceptar;
          if (aceptado) {
            await registrarEventoFunnel('presupuesto_aceptado', { presupuestoId: form.presupuesto_id });
            await congelarTerminosCondicionesPorId(form.presupuesto_id);
            await marcarVersionEnCursoAceptada(form.presupuesto_id);
          }
        } catch (error) {
          avisar(`Factura ${numero} creada, pero no se pudo actualizar el presupuesto`, error);
        }
      }
      try {
        await sincronizarPipelineCliente(form.cliente_tel);
      } catch (error) {
        avisar(`Factura ${numero} creada, pero no se pudo actualizar el pipeline`, error);
      }
      return { id: creada.id, numero, esNueva: true };
    },
    onSuccess: () => {
      toast.success(factura ? 'Factura actualizada' : 'Factura creada');
      onClose();
    },
    onError: (error) => toast.error(error.message),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['facturas'] });
      queryClient.invalidateQueries({ queryKey: ['factura'] });
      queryClient.invalidateQueries({ queryKey: ['presupuestos'] });
      queryClient.invalidateQueries({ queryKey: ['visitas'] });
      queryClient.invalidateQueries({ queryKey: ['asientos_contables'] });
    },
  });

  const handleGuardar = () => {
    if (!factura && form.tipo === 'normal' && facturaNormalExistente) {
      toast.error(
        `Este presupuesto ya tiene una factura normal (${facturaNormalExistente.numero ?? 'S/N'}) — no se puede crear otra, descontaría los mismos acomptes dos veces.`,
      );
      return;
    }
    if (form.tipo === 'rectificativa' && facturaOriginal) {
      if (!rectificativasPrevias || !filasRect)
        return toast.error('Cargando las rectificativas anteriores, vuelve a intentarlo en un momento.');
      const errorRect = validarRectificacionParcial(facturaOriginal.lineas, previasLineas, seleccionRect);
      if (errorRect) return toast.error(errorRect);
    }
    if (!emitida) {
      // Datos mínimos de una factura (FR y ES): fecha, cliente y su dirección.
      if (!form.fecha_factura) return toast.error('Falta la fecha de la factura.');
      if (!form.cliente_nombre.trim()) return toast.error('Falta el nombre del cliente.');
      if (!form.cliente_dir.trim()) return toast.error('Falta la dirección del cliente (obligatoria en la factura).');
      const mensaje = validarLineas(form.lineas, form.tipo === 'rectificativa');
      if (mensaje) {
        toast.error(mensaje);
        setErroresVisibles(true);
        enfocarLinea(form.lineas.findIndex(lineaInvalida));
        return;
      }
    }
    guardarMutation.mutate();
  };

  const handleDescargarPdf = async () => {
    if (!factura) return;
    try {
      const aviso = await conAvisoDescarga(() => descargarPdfFactura(factura), toast);
      if (aviso) toast.warning(`PDF descargado, pero no se pudo guardar como emitido: ${aviso}`);
    } catch (err) {
      toast.error(mensajeError(err, 'No se pudo generar el PDF'));
    }
  };

  const idiomaCorto = form.idioma === 'Français' ? 'fr' : 'es';

  const { data: entidadInfo } = useQuery({
    queryKey: ['empresa_config', 'entidad', form.pais],
    queryFn: () => cargarEntidad(form.pais),
  });

  const { data: config } = useQuery({
    queryKey: ['empresa_config', 'completa'],
    queryFn: cargarConfigCompleta,
  });

  const configPlantilla = useMemo(() => configPlantillaDesde((config?.datos as { plantilla_documento?: unknown })?.plantilla_documento), [config]);

  const tcRenderizado = useMemo(() => {
    const tcCrudo = idiomaCorto === 'fr' ? config?.tc_fr : config?.tc_es;
    if (!tcCrudo) return undefined;
    return renderizarTC(tcCrudo, undefined, idiomaCorto);
  }, [config, idiomaCorto]);

  const mensajeGracias = idiomaCorto === 'fr' ? config?.mensaje_gracias_fr : config?.mensaje_gracias_es;
  const notas = useMemo(() => notasLegales(idiomaCorto, form.tipo_iva), [idiomaCorto, form.tipo_iva]);

  const condPagoDocumento = desdePresupuesto?.condiciones_pago ?? presupuestoOrigen?.condiciones_pago ?? null;
  const condPago = condPagoDocumento ?? (config?.datos as { condicionesPago?: Record<string, string> })?.condicionesPago;
  const condicionesPago = condPago
    ? {
        delai: idiomaCorto === 'fr' ? condPago.delaiFr : condPago.delaiEs,
        penalizacion: idiomaCorto === 'fr' ? condPago.penalizacionFr : condPago.penalizacionEs,
        medio: idiomaCorto === 'fr' ? condPago.medioFr : condPago.medioEs,
      }
    : undefined;

  const acomptes =
    acomptesPrevios && acomptesPrevios.length > 0
      ? {
          itemizado: acomptesPrevios.map((f) => ({
            numero: f.numero ?? '—',
            total: f.lineas.reduce((s, l) => s + (l.es_incluido ? 0 : l.total_con_iva), 0),
          })),
        }
      : null;

  const devisAsociadoNumero = desdePresupuesto?.numero ?? presupuestoOrigen?.numero ?? null;

  const estadoCanonico = form.estado_cobro === 'Cobrada' ? 'Pagado' : 'Borrador';
  const estadoDocumento = textoEstadoDocumentoFactura(form.estado_cobro, idiomaCorto);

  return (
    <div>
      <div className="flex items-center justify-between gap-2 flex-wrap mb-4">
        <button onClick={onClose} className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800">
          <ArrowLeft size={15} />
          Volver a facturas
        </button>
        <div className="flex gap-2">
          {factura && (
            <Button variant="secondary" onClick={handleDescargarPdf}>
              Descargar PDF
            </Button>
          )}
          <Button onClick={handleGuardar} disabled={guardarMutation.isPending}>
            {guardarMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-5 items-start">
        <div className="flex-1 min-w-0 w-full bg-surface border border-gray-200 rounded-sm p-4 space-y-5">
          {emitida && (
            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-sm px-3 py-2">
              Factura ya emitida: los importes, la fecha, el IVA, el país y el cliente no se pueden cambiar. Para
              corregirlos, crea una factura rectificativa desde el menú de la factura.
            </p>
          )}

          {esManual && (
            <div>
              <Select
                label="Cliente existente (opcional)"
                options={[
                  { value: '', label: '— Entrada manual —' },
                  ...clientes.map((c) => ({ value: c.id, label: `${c.nombre} ${c.apellidos} · ${c.telefono}` })),
                ]}
                value={clienteSeleccionado}
                onChange={(e) => handleSeleccionarCliente(e.target.value)}
              />
              <button
                type="button"
                onClick={() => setCreandoCliente(true)}
                className="text-xs text-brand hover:underline mt-1.5"
              >
                + Crear cliente nuevo
              </button>
            </div>
          )}

          <section>
            <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-1 mb-3">
              Título del trabajo
            </p>
            <Input
              label="Título (aparece en la cabecera de la factura)"
              value={form.titulo}
              onChange={(e) => setForm((f) => ({ ...f, titulo: e.target.value }))}
              placeholder="Ej. Reforma integral de baño"
            />
          </section>

          <section>
            <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-1 mb-3">
              Cliente
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Nombre" disabled={emitida} value={form.cliente_nombre} onChange={(e) => setForm((f) => ({ ...f, cliente_nombre: e.target.value }))} />
              <Input label="Teléfono" value={form.cliente_tel} onChange={(e) => setForm((f) => ({ ...f, cliente_tel: e.target.value }))} />
              <div className="sm:col-span-2">
                <Input label="Dirección" disabled={emitida} value={form.cliente_dir} onChange={(e) => setForm((f) => ({ ...f, cliente_dir: e.target.value }))} />
              </div>
              <Input label="Email" value={form.cliente_email} onChange={(e) => setForm((f) => ({ ...f, cliente_email: e.target.value }))} />
              <Select
                label="Idioma del documento"
                disabled={emitida}
                options={[{ value: 'Español', label: 'Español' }, { value: 'Français', label: 'Français' }]}
                value={form.idioma}
                onChange={(e) => setForm((f) => ({ ...f, idioma: e.target.value }))}
              />
              <Select
                label="País (datos de empresa a mostrar)"
                disabled={emitida}
                options={[{ value: 'España', label: 'España' }, { value: 'Francia', label: 'Francia' }]}
                value={form.pais}
                onChange={(e) => {
                  const nuevoPais = e.target.value;
                  const nuevoTipo = tipoIvaPorDefecto(nuevoPais);
                  setForm((f) => ({
                    ...f,
                    pais: nuevoPais,
                    tipo_iva: nuevoTipo,
                    lineas: f.lineas.map((l) => calcularLinea(l, porcentajeIva(nuevoTipo))),
                  }));
                }}
              />
            </div>
          </section>

          <section>
            <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-1 mb-3">
              Condiciones
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Input label="Fecha factura" type="date" disabled={emitida} value={form.fecha_factura} onChange={(e) => setForm((f) => ({ ...f, fecha_factura: e.target.value }))} />
              <div>
                <Select
                  label="Vencimiento"
                  options={opcionesPlazoConActual(OPCIONES_VENCIMIENTO, diasEntre(form.fecha_factura, form.fecha_vence))}
                  value={String(diasEntre(form.fecha_factura, form.fecha_vence))}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, fecha_vence: sumarDias(f.fecha_factura, Number(e.target.value)) }))
                  }
                />
                <p className="text-xs text-gray-400 mt-1">→ {form.fecha_vence}</p>
              </div>
              <SelectorIva
                disabled={emitida}
                pais={form.pais}
                value={form.tipo_iva}
                onChange={(nuevoTipo) =>
                  setForm((f) => ({
                    ...f,
                    tipo_iva: nuevoTipo,
                    lineas: f.lineas.map((l) => calcularLinea(l, porcentajeIva(nuevoTipo))),
                  }))
                }
              />
              <Select
                label="Método de pago"
                options={METODOS_PAGO.map((m) => ({ value: m, label: m }))}
                value={form.metodo_pago}
                onChange={(e) => setForm((f) => ({ ...f, metodo_pago: e.target.value }))}
              />
              {/* Solo lectura (2026-09-29): el estado sale de los pagos registrados ("Registrar pago"),
                  que son los que generan el asiento de cobro y la TVA del mes. Marcar "Cobrada" a
                  mano dejaba la factura cobrada fuera del libro diario y de la CA3. */}
              <div>
                <p className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">Estado de cobro</p>
                <p className="text-sm text-gray-700 py-1.5">{form.estado_cobro}</p>
                <p className="text-xs text-gray-400">Se actualiza al registrar los pagos desde la lista de facturas.</p>
              </div>
            </div>
            {factura?.monto_pagado != null && (
              <p className="text-xs text-gray-500 mt-3">
                Pagado: {formatearPrecio(factura.monto_pagado)} el {factura.fecha_pago?.slice(0, 10)}
              </p>
            )}
            {form.pais === 'Francia' && (
              <label className="flex items-center gap-2 text-sm text-gray-700 mt-3">
                <input
                  type="checkbox"
                  disabled={emitida}
                  checked={form.estructura_anterior}
                  onChange={(e) => setForm((f) => ({ ...f, estructura_anterior: e.target.checked }))}
                />
                Cobro de una estructura anterior a la EURL actual (no cuenta como ingreso real — no entra en TVA,
                Resultado, Libro Mayor ni dashboards)
              </label>
            )}
            <div className="mt-3 border-t border-gray-200 pt-3">
              <label className="flex items-center gap-2 text-sm text-gray-700 mb-3">
                <input type="checkbox" checked={notaActivada} onChange={(e) => setNotaActivada(e.target.checked)} />
                Añadir una nota al documento (aparece tras el resumen de pago y el seguro y garantía)
              </label>
              {notaActivada && (
                <EditorTexto
                idioma={form.idioma === 'Français' ? 'fr' : 'es'}
                  value={form.nota}
                  onChange={(v) => setForm((f) => ({ ...f, nota: v }))}
                  placeholder="Observaciones, acuerdos verbales, cosas que nos ha dicho el cliente..."
                  rows={4}
                />
              )}
            </div>
          </section>

          {form.tipo === 'rectificativa' && rectificativasPrevias && rectificativasPrevias.length > 0 && (
            <section className="border border-amber-300 bg-amber-50 rounded-sm p-3">
              <p className="text-sm font-semibold text-amber-800 mb-1">
                Esta factura ya tiene {rectificativasPrevias.length} rectificativa(s) previa(s):{' '}
                {rectificativasPrevias.map((r) => r.numero ?? 'S/N').join(', ')}
              </p>
              <p className="text-xs text-amber-700">
                Lo que ya corrigieron está descontado: abajo solo se puede rectificar lo que queda pendiente de cada
                línea.
              </p>
            </section>
          )}

          <section>
            <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 border-b border-gray-200 pb-1 mb-3">
              Líneas
            </p>
            {emitida ? (
              <p className="text-sm text-gray-500">Las líneas de una factura emitida no se pueden modificar (se ven en la vista previa).</p>
            ) : facturaOriginal ? (
              <div className="flex flex-col gap-2">
                <p className="text-xs text-gray-500">
                  Marca las líneas que se rectifican y cuánto: una cantidad, o un importe sin IVA (sale como rebaja de
                  esa partida). Por defecto, todo lo pendiente.
                </p>
                {!filasRect && <p className="text-sm text-gray-400">Cargando…</p>}
                {filasRect &&
                  facturaOriginal.lineas.map((l, indice) => {
                    const pendiente = pendientesRect[indice];
                    if (!pendiente?.rectificable) return null;
                    const fila = filasRect[indice];
                    return (
                      <div
                        key={indice}
                        className="border border-gray-200 rounded-sm px-3 py-2 flex flex-wrap items-end gap-3"
                      >
                        <label className="flex items-start gap-2 flex-1 min-w-[200px] text-sm text-gray-800">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={!!fila?.activa}
                            onChange={(e) => cambiarFilaRect(indice, { activa: e.target.checked })}
                          />
                          <span className="min-w-0">
                            <span className="block font-medium truncate">{l.designacion || `Línea ${indice + 1}`}</span>
                            <span className="block text-xs text-gray-400">
                              Pendiente: {pendiente.cantidad} × {formatearPrecio(l.precio_unit)} ={' '}
                              {formatearPrecio(pendiente.importe)} sin IVA
                            </span>
                          </span>
                        </label>
                        {fila?.activa && (
                          <>
                            <Select
                              label="Rectificar"
                              options={[
                                { value: 'cantidad', label: 'Cantidad' },
                                { value: 'importe', label: 'Importe sin IVA' },
                              ]}
                              value={fila.modo}
                              onChange={(e) => cambiarFilaRect(indice, { modo: e.target.value as ModoRectificacion })}
                              className="w-40"
                            />
                            <ImporteInput
                              label={fila.modo === 'cantidad' ? 'Cantidad' : 'Importe (€)'}
                              value={fila.valor}
                              onChange={(valor) => cambiarFilaRect(indice, { valor })}
                              className="w-32"
                            />
                          </>
                        )}
                      </div>
                    );
                  })}
                {filasRect && pendientesRect.every((x) => !x.rectificable) && (
                  <p className="text-sm text-gray-500">Esta factura ya está rectificada del todo.</p>
                )}
              </div>
            ) : (
            <LineasEditor
              lineas={form.lineas}
              porcentajeIva={porcentaje}
              onChange={(lineas) => setForm((f) => ({ ...f, lineas }))}
              erroresVisibles={erroresVisibles}
              idioma={idiomaCorto}
              permitirCantidadNegativa={form.tipo === 'rectificativa'}
            />
            )}
          </section>
        </div>

        <div className="w-full lg:w-[420px] shrink-0 lg:sticky lg:top-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400 mb-2">Vista previa</p>
          <DocumentoPreview
            plantilla={configPlantilla.estructura}
            colorPrimario={configPlantilla.colorPrimario}
            colorSecundario={configPlantilla.colorSecundario}
            mostrarLogo={configPlantilla.mostrarLogo}
            empresaClienteIzquierda={configPlantilla.empresaClienteIzquierda}
            tamanoTituloDocumento={configPlantilla.tamanoTituloDocumento}
            tamanoTituloReforma={configPlantilla.tamanoTituloReforma}
            tabla={configPlantilla.tabla}
            columnasExtra={configPlantilla.columnas}
            piePagina={configPlantilla.piePagina}
            idioma={idiomaCorto}
            tituloDocumento={tituloDocumentoFactura(form.tipo, idiomaCorto)}
            titulo={form.titulo || undefined}
            numero={factura?.numero ?? null}
            entidad={entidadInfo?.entidad ?? {}}
            logoUrl={entidadInfo?.logoUrl}
            pais={form.pais}
            clienteNombre={form.cliente_nombre}
            clienteDir={form.cliente_dir}
            clienteContacto={[form.cliente_tel, form.cliente_email].filter(Boolean).join(' · ')}
            labelCif={form.pais === 'Francia' ? 'SIRET' : 'NIF'}
            camposDocumento={[
              { label: idiomaCorto === 'fr' ? 'Date facture' : 'Fecha factura', valor: form.fecha_factura },
              { label: idiomaCorto === 'fr' ? 'Échéance' : 'Vencimiento', valor: form.fecha_vence },
              ...(devisAsociadoNumero
                ? [{ label: idiomaCorto === 'fr' ? 'Devis associé' : 'Presupuesto asociado', valor: devisAsociadoNumero }]
                : []),
              {
                label: idiomaCorto === 'fr' ? 'État' : 'Estado',
                valor: estadoDocumento,
                claseColor: claseColorEstado(estadoCanonico),
              },
            ]}
            columnasTabla={
              idiomaCorto === 'fr'
                ? ['Nº', 'Désignation', 'Qt', 'Prix unit. (HT)', 'Total', 'Total TTC']
                : ['Nº', 'Designación', 'Cant.', 'Precio unit. (s/IVA)', 'Total', 'Total con Impuestos']
            }
            lineas={form.lineas}
            totalSinIva={totalSinIva}
            totalConIva={totalConIva}
            porcentajeIva={porcentaje}
            labelBase={idiomaCorto === 'fr' ? 'Base HT' : 'Base imponible'}
            labelIva={idiomaCorto === 'fr' ? 'TVA' : 'IVA'}
            mencionIva={mencionIvaReducida(form.tipo_iva)}
            condicionesPago={condicionesPago}
            acomptes={acomptes}
            notasLegales={notas}
            mensajeGracias={mensajeGracias ?? undefined}
            tc={tcRenderizado}
            labelTyc={idiomaCorto === 'fr' ? 'Conditions générales' : 'Términos y condiciones'}
            nota={notaActivada ? form.nota || undefined : undefined}
            labelNota={idiomaCorto === 'fr' ? 'Note' : 'Nota'}
          />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 flex-wrap mt-4 pt-4 border-t border-gray-200">
        <Button variant="secondary" onClick={onClose}>
          Cancelar
        </Button>
        <Button onClick={handleGuardar} disabled={guardarMutation.isPending}>
          {guardarMutation.isPending ? 'Guardando...' : 'Guardar'}
        </Button>
      </div>

      <Modal open={creandoCliente} onClose={() => setCreandoCliente(false)} title="Crear cliente nuevo" size="lg">
        <ClienteForm onClose={() => setCreandoCliente(false)} onCreado={handleClienteCreado} />
      </Modal>
    </div>
  );
}
