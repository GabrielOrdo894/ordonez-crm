import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ClipboardList,
  Download,
  FileText,
  FolderOpen,
  History,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Receipt,
  Shield,
  Star,
  StickyNote,
  User,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { camposContactoFaltantes } from '../../lib/datosContacto';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { Badge } from '../../components/ui/Badge';
import { calcularTotales, formatearPrecio } from '../finanzas/lineas';
import { direccionEnDosLineas, urlGoogleMaps } from '../../lib/direcciones';
import { RecordatorioPagoModal } from '../finanzas/facturas/RecordatorioPagoModal';
import type { Factura } from '../finanzas/facturas/types';
import { cargarObrasDisponibles, encontrarObraPorContacto, abrirOCrearFichaGaleria } from '../galeria/obras';
import type { ObraGaleria } from '../galeria/obras';
import { ClientePrivacidadTab } from './ClientePrivacidadTab';
import { ClienteDatosVista } from './ClienteDatosVista';
import { ClienteObraVista, type AmbitoFicha } from './ClienteObraVista';
import { fechaVisitaCorta } from '../../lib/fechas';
import { generarPdfFichaCliente } from '../../lib/generarPdfFichaCliente';
import { conAvisoDescarga } from '../../lib/conAvisoDescarga';
import { mensajeError } from '../../lib/mensajeError';
import { iniciales } from '../perfil/avatares';
import { useEtiquetasClientes } from './useEtiquetasClientes';
import { agruparObrasCliente, resumenObra } from './obrasCliente';
import { formatearTelefonoVisual, normalizarTelefono, tieneCodigoPais } from './types';
import type { Cliente, GaleriaFicha, NotaCliente, PagoFicha, PresupuestoFicha } from './types';
import type { Proyecto } from '../planning/PlanningObraPage';
import '../../styles/animaciones-contabilidad-ajustes-clientes.css';

// Vistas de la ficha (columna izquierda, debajo de las obras). Las antiguas pestañas se reparten así:
// Resumen, Finanzas y Notas → «Obras y documentos» (filtradas por obra); Datos y Pipeline → «Datos y
// etiquetas»; Historial y Privacidad siguen como vistas propias.
export const VISTAS = [
  { key: 'obra', label: 'Obras y documentos', icono: FolderOpen },
  { key: 'datos', label: 'Datos y etiquetas', icono: User },
  { key: 'historial', label: 'Historial', icono: History },
  { key: 'privacidad', label: 'Privacidad', icono: Shield },
] as const;

export type TabKey = (typeof VISTAS)[number]['key'];

const TODO = 'todo';

type ClienteDetalleContenidoProps = {
  cliente: Cliente;
  tabInicial?: TabKey;
  onPurgado: () => void;
  // Dentro del modal (ClienteFicha) no caben dos columnas: las obras van encima del contenido.
  compacto?: boolean;
};

// Ficha de cliente «por obra» (propuesta 8, elegida por Gabriel el 2026-12-12): a la izquierda el
// cliente y sus obras; al elegir una obra, todo se filtra a esa obra. Se muestra a página completa
// (ClienteDetallePage.tsx, desde Clientes) o dentro de un modal (ClienteFicha.tsx, desde Pipeline,
// Planning y el detalle de un presupuesto/factura).
export function ClienteDetalleContenido({ cliente, tabInicial, onPurgado, compacto = false }: ClienteDetalleContenidoProps) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const { etiquetasDe } = useEtiquetasClientes();
  const [vista, setVista] = useState<TabKey>(tabInicial ?? 'obra');
  const [obraElegida, setObraElegida] = useState<string>(TODO);
  const [notaTexto, setNotaTexto] = useState('');
  const [notaFechaSeguimiento, setNotaFechaSeguimiento] = useState('');
  const [recordandoPago, setRecordandoPago] = useState<Factura | null>(null);
  // Contenido saliendo hacia la derecha mientras se cambia de obra (propuesta 8): solo animación.
  const [cambiandoObra, setCambiandoObra] = useState(false);

  useEffect(() => {
    setVista(tabInicial ?? 'obra');
    setObraElegida(TODO);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cliente.telefono]);

  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';
  const ultimaVisita = cliente.visitas[0] ?? null;
  const visitaIds = useMemo(() => cliente.visitas.map((v) => v.id), [cliente]);
  const telefonoCliente = normalizarTelefono(cliente.telefono);

  const { data: notas, isLoading: cargandoNotas } = useQuery({
    queryKey: ['notas_cliente', visitaIds],
    enabled: visitaIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('notas_cliente')
        .select('*')
        .in('visita_id', visitaIds)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data as NotaCliente[];
    },
  });

  // Clave propia: este select (con los vínculos de obra) no coincide con el de ninguna otra pantalla.
  const { data: presupuestos, isLoading: cargandoPresupuestos } = useQuery({
    queryKey: ['presupuestos', 'ficha_cliente'],
    enabled: !!telefonoCliente,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('presupuestos')
        .select(
          'id, numero, titulo, visita_id, presupuesto_origen_id, avenant_de_id, cliente_dir, fecha_emision, estado, tipo, cliente_tel, lineas',
        )
        .is('eliminado_en', null)
        .not('cliente_tel', 'is', null);
      if (error) throw error;
      return data as PresupuestoFicha[];
    },
  });

  const { data: facturas, isLoading: cargandoFacturas } = useQuery({
    queryKey: ['facturas', 'cliente_tel'],
    enabled: !!telefonoCliente,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('facturas')
        .select('*')
        .is('eliminado_en', null)
        .not('cliente_tel', 'is', null);
      if (error) throw error;
      return data as Factura[];
    },
  });

  const { data: proyectos, isLoading: cargandoProyectos } = useQuery({
    queryKey: ['proyectos', 'cliente', visitaIds],
    enabled: visitaIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase.from('proyectos').select('*').in('visita_id', visitaIds);
      if (error) throw error;
      return data as Proyecto[];
    },
  });

  const presupuestosCliente = useMemo(
    () => (presupuestos ?? []).filter((p) => p.cliente_tel && normalizarTelefono(p.cliente_tel) === telefonoCliente),
    [presupuestos, telefonoCliente],
  );

  const facturasCliente = useMemo(
    () => (facturas ?? []).filter((f) => f.cliente_tel && normalizarTelefono(f.cliente_tel) === telefonoCliente),
    [facturas, telefonoCliente],
  );

  const facturaIds = useMemo(() => facturasCliente.map((f) => f.id), [facturasCliente]);
  const presupuestoIds = useMemo(() => presupuestosCliente.map((p) => p.id), [presupuestosCliente]);

  const { data: pagos } = useQuery({
    queryKey: ['pagos_factura', 'cliente', facturaIds],
    enabled: facturaIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('pagos_factura')
        .select('id, factura_id, fecha, monto')
        .in('factura_id', facturaIds)
        .is('anulado_en', null);
      if (error) throw error;
      return (data ?? [])
        .map((p) => ({ ...p, monto: Number(p.monto) }) as PagoFicha)
        .sort((a, b) => b.fecha.localeCompare(a.fecha));
    },
  });

  const { data: galerias } = useQuery({
    queryKey: ['galeria', 'cliente', visitaIds, presupuestoIds, facturaIds],
    enabled: !cargandoPresupuestos && !cargandoFacturas && visitaIds.length > 0,
    queryFn: async () => {
      const filtros = [`visita_id.in.(${visitaIds.join(',')})`];
      if (presupuestoIds.length) filtros.push(`presupuesto_id.in.(${presupuestoIds.join(',')})`);
      if (facturaIds.length) filtros.push(`factura_id.in.(${facturaIds.join(',')})`);
      const { data, error } = await supabase
        .from('galeria')
        .select('id, visita_id, proyecto_id, presupuesto_id, factura_id, titulo, fotos')
        .or(filtros.join(','));
      if (error) throw error;
      return data as GaleriaFicha[];
    },
  });

  const obras = useMemo(
    () =>
      agruparObrasCliente({
        visitas: cliente.visitas,
        presupuestos: presupuestosCliente,
        facturas: facturasCliente,
        proyectos: proyectos ?? [],
        galerias: galerias ?? [],
      }),
    [cliente.visitas, presupuestosCliente, facturasCliente, proyectos, galerias],
  );
  const resumenPorObra = useMemo(() => new Map(obras.map((o) => [o.clave, resumenObra(o)])), [obras]);
  // Si la obra elegida desaparece (p. ej. al cargar un documento que la une con otra), se vuelve a «Todo».
  const obraActual = obras.find((o) => o.clave === obraElegida) ?? null;

  const ambito: AmbitoFicha = useMemo(() => {
    const base = obraActual ?? {
      titulo: 'Todo el cliente',
      direccion: ultimaVisita?.direccion ?? null,
      fechaInicio: null,
      fechaUltima: null,
      visitas: cliente.visitas,
      presupuestos: presupuestosCliente,
      facturas: facturasCliente,
      proyectos: proyectos ?? [],
      galerias: galerias ?? [],
    };
    const idsVisitas = new Set(base.visitas.map((v) => v.id));
    const idsFacturas = new Set(base.facturas.map((f) => f.id));
    return {
      esObra: !!obraActual,
      titulo: base.titulo,
      direccion: base.direccion,
      fechaInicio: base.fechaInicio,
      fechaUltima: base.fechaUltima,
      visitas: base.visitas,
      presupuestos: base.presupuestos,
      facturas: base.facturas,
      proyectos: base.proyectos,
      galerias: base.galerias,
      notas: obraActual ? (notas ?? []).filter((n) => idsVisitas.has(n.visita_id)) : (notas ?? []),
      pagos: (pagos ?? []).filter((p) => idsFacturas.has(p.factura_id)),
    };
  }, [obraActual, ultimaVisita, cliente.visitas, presupuestosCliente, facturasCliente, proyectos, galerias, notas, pagos]);

  const resumen = useMemo(() => resumenObra(ambito), [ambito]);

  // "Facturado" solo puede significar que existe una factura real vinculada (facturas.presupuesto_id)
  // Y que ese dinero está confirmado — no basta con que la factura exista (podría seguir Pendiente
  // o Vencida, sin cobrar un céntimo todavía). Antes esta cifra sumaba presupuestos Aceptado y se
  // etiquetaba "Total facturado", así que un orientativo aceptado (que por diseño nunca se factura,
  // ver PresupuestosPage.tsx) aparecía como si estuviera facturado (bug real reportado por Gabriel
  // 2026-08-28, caso Xabier Urtizbere: P-2026-0042 orientativo/Aceptado, 0 facturas reales).
  // `monto_pagado` solo se rellena al registrar un cobro real — es la única constancia fiable de que
  // el dinero ha entrado, independiente del texto exacto de estado_cobro.
  const presupuestoIdsFacturados = useMemo(
    () =>
      new Set(
        facturasCliente
          .filter((f) => (f.monto_pagado ?? 0) > 0)
          .map((f) => f.presupuesto_id)
          .filter((id): id is string => !!id),
      ),
    [facturasCliente],
  );

  const agregarNotaMutation = useMutation({
    mutationFn: async ({ texto, fechaSeguimiento }: { texto: string; fechaSeguimiento: string }) => {
      // La nota se cuelga de la visita más reciente de la obra elegida (notas_cliente solo tiene
      // visita_id); sin obra, o si la obra no tiene visita, de la última visita del cliente.
      const visitaId = obraActual?.visitas[0]?.id ?? ultimaVisita?.id;
      if (!visitaId) throw new Error('Sin visita de referencia');
      const { error } = await supabase.from('notas_cliente').insert({
        visita_id: visitaId,
        tipo: 'manual',
        texto,
        autor: nombreUsuarioActual,
        fecha_seguimiento: fechaSeguimiento || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setNotaTexto('');
      setNotaFechaSeguimiento('');
      queryClient.invalidateQueries({ queryKey: ['notas_cliente', visitaIds] });
      toast.success('Nota añadida');
    },
    onError: (error) => toast.error(error.message),
  });

  // Galería: si la obra ya tiene ficha se abre; si no, se busca la obra verificada (presupuesto
  // Aceptado / factura / acompte) y se crea su ficha (2026-09-09). Con una obra elegida se busca por
  // sus documentos; con «Todo el cliente», por contacto como antes.
  const irAGaleriaMutation = useMutation({
    mutationFn: async () => {
      if (ambito.galerias.length > 0) return ambito.galerias[0].id;
      let obra: ObraGaleria | null;
      if (obraActual) {
        const idsP = new Set(obraActual.presupuestos.map((p) => p.id));
        const idsF = new Set(obraActual.facturas.map((f) => f.id));
        const disponibles = await cargarObrasDisponibles();
        obra =
          disponibles.find(
            (o) => (o.presupuestoId && idsP.has(o.presupuestoId)) || (o.facturaId && idsF.has(o.facturaId)),
          ) ?? null;
      } else {
        obra = await encontrarObraPorContacto({
          visitaId: ultimaVisita?.id ?? null,
          telefono: cliente.telefono,
          email: cliente.email,
        });
      }
      if (!obra) return null;
      return abrirOCrearFichaGaleria(obra);
    },
    onSuccess: (id) => {
      if (!id) {
        toast.warning(
          obraActual
            ? 'Esta obra todavía no tiene presupuesto aceptado ni factura — la Galería solo admite obras verificadas'
            : 'Este cliente todavía no tiene presupuesto aceptado ni factura — la Galería solo admite obras verificadas',
        );
        return;
      }
      navigate(`/galeria/${id}`);
    },
    onError: (error) => toast.error(mensajeError(error, 'No se pudo abrir la galería')),
  });

  // Intercala visitas, notas, presupuestos, facturas y fases de planning por fecha en una sola
  // lista (auditoría de Clientes 2026-08-18), ahora limitada a la obra elegida.
  const historial = useMemo(() => {
    type Entrada = { fecha: string; icono: LucideIcon; titulo: string; detalle?: string };
    const entradas: Entrada[] = [];
    for (const v of ambito.visitas) {
      if (!v.fecha_visita) continue;
      entradas.push({
        fecha: v.fecha_visita,
        icono: Wrench,
        titulo: `Visita — ${v.tipo ?? 'Sin tipo'}`,
        detalle: `${v.estado ?? ''}${v.hora_visita ? ` · ${v.hora_visita.slice(0, 5)}` : ''}`,
      });
    }
    for (const n of ambito.notas) {
      entradas.push({
        fecha: n.created_at.slice(0, 10),
        icono: StickyNote,
        titulo: n.tipo === 'sistema' ? 'Nota del sistema' : 'Nota',
        detalle: n.texto,
      });
    }
    for (const p of ambito.presupuestos) {
      if (!p.fecha_emision) continue;
      entradas.push({
        fecha: p.fecha_emision,
        icono: FileText,
        titulo: `Presupuesto ${p.numero ?? ''} — ${p.estado}`,
        detalle: formatearPrecio(calcularTotales(p.lineas).totalConIva),
      });
    }
    for (const f of ambito.facturas) {
      if (!f.fecha_factura) continue;
      entradas.push({
        fecha: f.fecha_factura,
        icono: Receipt,
        titulo: `Factura ${f.numero ?? ''} — ${f.estado_cobro}`,
        detalle: formatearPrecio(calcularTotales(f.lineas).totalConIva),
      });
    }
    for (const p of ambito.proyectos) {
      for (const fase of p.fases) {
        const fecha = fase.fecha_fin ?? fase.fecha_inicio;
        if (!fecha) continue;
        entradas.push({
          fecha,
          icono: ClipboardList,
          titulo: `${p.nombre_obra} — ${fase.nombre}`,
          detalle: fase.completada ? 'Fase completada' : 'Fase programada',
        });
      }
    }
    return entradas.sort((a, b) => b.fecha.localeCompare(a.fecha));
  }, [ambito]);

  // Fetch propio en vez de reutilizar las consultas de la pantalla: el botón de descarga necesita los
  // datos completos del cliente aunque la ficha esté filtrada por obra (auditoría de Clientes 2026-08-18).
  const descargarFicha = async () => {
    if (!ultimaVisita) return;
    try {
      await conAvisoDescarga(async () => {
        const [
          { data: notasFrescas, error: errorNotas },
          { data: presFrescos, error: errorPres },
          { data: factFrescas, error: errorFact },
        ] = await Promise.all([
          supabase.from('notas_cliente').select('*').in('visita_id', visitaIds).order('created_at', { ascending: false }),
          supabase
            .from('presupuestos')
            .select('id, numero, fecha_emision, estado, tipo, cliente_tel, lineas')
            .is('eliminado_en', null)
            .eq('cliente_tel', cliente.telefono),
          supabase.from('facturas').select('*').is('eliminado_en', null).eq('cliente_tel', cliente.telefono),
        ]);
        if (errorNotas) throw errorNotas;
        if (errorPres) throw errorPres;
        if (errorFact) throw errorFact;
        const totalFacturadoFresco = ((factFrescas ?? []) as Factura[]).reduce(
          (s, f) => s + calcularTotales(f.lineas).totalConIva,
          0,
        );
        await generarPdfFichaCliente({
          nombre: cliente.nombre,
          apellidos: cliente.apellidos,
          telefono: cliente.telefono,
          email: cliente.email,
          zona: cliente.zona,
          pais: cliente.pais,
          clienteDesde: cliente.visitas[cliente.visitas.length - 1]?.fecha_visita ?? null,
          etapaPipeline: ultimaVisita.estado_pipeline,
          etiquetas: etiquetasDe(cliente.id),
          visitas: cliente.visitas.map((v) => ({
            fecha: v.fecha_visita,
            hora: v.hora_visita,
            tipo: v.tipo,
            estado: v.estado,
          })),
          presupuestos: ((presFrescos ?? []) as PresupuestoFicha[]).map((p) => ({
            numero: p.numero,
            fecha: p.fecha_emision,
            estado: p.estado,
            total: calcularTotales(p.lineas).totalConIva,
          })),
          facturas: ((factFrescas ?? []) as Factura[]).map((f) => ({
            numero: f.numero,
            fecha: f.fecha_factura,
            estado: f.estado_cobro,
            total: calcularTotales(f.lineas).totalConIva,
          })),
          totalFacturado: totalFacturadoFresco,
          notas: ((notasFrescas ?? []) as NotaCliente[]).map((n) => ({
            fecha: n.created_at.slice(0, 10),
            texto: n.texto,
            autor: n.autor,
          })),
        });
      }, toast);
    } catch (error) {
      toast.error(mensajeError(error));
    }
  };

  if (!ultimaVisita) return null;

  const camposFaltantes = camposContactoFaltantes({
    nombre: cliente.nombre,
    telefono: cliente.telefono,
    direccion: ultimaVisita.direccion,
    email: cliente.email,
  });
  if (!cliente.apellidos?.trim()) camposFaltantes.splice(1, 0, 'apellidos');

  const etiquetas = etiquetasDe(cliente.id);
  const telefonoVisual = formatearTelefonoVisual(cliente.telefono);
  const numDocumentos = presupuestosCliente.length + facturasCliente.length;
  const elegirObra = (clave: string) => {
    const aplicar = () => {
      setObraElegida(clave);
      setVista('obra');
      setCambiandoObra(false);
    };
    if (clave === obraElegida || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      aplicar();
      return;
    }
    setCambiandoObra(true);
    window.setTimeout(aplicar, 200);
  };

  const columnaCliente = (
    <aside
      className={`flex flex-col gap-4 ${compacto ? 'pb-4 mb-4 border-b border-gray-200' : 'p-4 lg:border-r border-b lg:border-b-0 border-gray-200'}`}
    >
      {!compacto && (
        <div className="flex gap-3 items-center">
          <span className="w-14 h-14 rounded-full bg-brand-light text-brand text-lg font-bold flex items-center justify-center shrink-0">
            {iniciales(`${cliente.nombre} ${cliente.apellidos}`)}
          </span>
          <div className="min-w-0">
            <h1 className="text-lg font-semibold text-gray-900 leading-tight break-words">
              {cliente.nombre} {cliente.apellidos}
            </h1>
            <p className="text-xs text-gray-500">
              {[cliente.zona, ultimaVisita.idioma, ...etiquetas].filter(Boolean).join(' · ')}
            </p>
            {cliente.visitas.length > 1 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-amber-50 text-amber-700 rounded-full px-2 py-0.5 mt-1">
                <Star size={10} />
                Fidelizado
              </span>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1 text-[13px] text-gray-600">
        {telefonoVisual && (
          <a href={`tel:${telefonoVisual.replace(/\s+/g, '')}`} className="flex gap-2 items-center hover:text-brand">
            <Phone size={14} className="text-gray-400 shrink-0" />
            {telefonoVisual}
          </a>
        )}
        {ultimaVisita.telefono_extra && (
          <span className="flex gap-2 items-center text-xs text-gray-500 pl-6">
            {formatearTelefonoVisual(ultimaVisita.telefono_extra)}
            {ultimaVisita.telefono_extra_titular && ` · ${ultimaVisita.telefono_extra_titular}`}
          </span>
        )}
        {cliente.email && (
          <a href={`mailto:${cliente.email}`} className="flex gap-2 items-center hover:text-brand break-all">
            <Mail size={14} className="text-gray-400 shrink-0" />
            {cliente.email}
          </a>
        )}
        {ultimaVisita.direccion && (
          <a
            href={urlGoogleMaps(ultimaVisita.direccion)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex gap-2 items-start hover:text-brand hover:underline"
            title="Abrir en Google Maps"
          >
            <MapPin size={14} className="text-gray-400 shrink-0 mt-0.5" />
            <span>{direccionEnDosLineas(ultimaVisita.direccion).filter(Boolean).join(', ')}</span>
          </a>
        )}
      </div>

      <div className="flex gap-1.5">
        {telefonoVisual && (
          <AccionRapida href={`tel:${telefonoVisual.replace(/\s+/g, '')}`} etiqueta="Llamar" icono={Phone} />
        )}
        {tieneCodigoPais(cliente.telefono) && (
          <AccionRapida
            href={`https://wa.me/${telefonoVisual.replace(/\D/g, '')}`}
            etiqueta="WhatsApp"
            icono={MessageCircle}
            externo
          />
        )}
        {cliente.email && <AccionRapida href={`mailto:${cliente.email}`} etiqueta="Email" icono={Mail} />}
        <button
          onClick={descargarFicha}
          aria-label="Descargar ficha"
          title="Descargar ficha"
          className="w-9 h-9 flex items-center justify-center border border-gray-200 rounded-sm bg-surface text-gray-600 hover:border-brand hover:text-brand"
        >
          <Download size={15} />
        </button>
      </div>

      <div className={compacto ? 'flex flex-wrap gap-1.5' : 'flex flex-col gap-1'}>
        <p className={`text-xs uppercase tracking-wide text-gray-400 font-semibold flex justify-between ${compacto ? 'w-full' : 'mx-1.5 mb-0.5'}`}>
          Obras <span>{obras.length}</span>
        </p>
        <BotonObra
          activa={obraElegida === TODO || !obraActual}
          onClick={() => elegirObra(TODO)}
          titulo="Todo el cliente"
          detalle={`${obras.length} obra${obras.length === 1 ? '' : 's'} · ${numDocumentos} documento${numDocumentos === 1 ? '' : 's'}`}
          compacto={compacto}
        />
        {obras.map((o) => {
          const r = resumenPorObra.get(o.clave);
          const calle = o.direccion ? direccionEnDosLineas(o.direccion)[0] : null;
          return (
            <BotonObra
              key={o.clave}
              activa={obraActual?.clave === o.clave}
              onClick={() => elegirObra(o.clave)}
              titulo={o.titulo}
              estado={r?.estado ?? null}
              detalle={[
                calle,
                o.fechaUltima ? fechaVisitaCorta(o.fechaUltima) : null,
                r && r.aceptado > 0 ? formatearPrecio(r.aceptado) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
              compacto={compacto}
            />
          );
        })}
      </div>

      <div
        role="group"
        aria-label="Secciones de la ficha"
        className={compacto ? 'flex flex-wrap gap-1' : 'flex flex-col gap-0.5 border-t border-gray-200 pt-2.5 mt-auto'}
      >
        {VISTAS.map((v) => {
          const Icono = v.icono;
          return (
            <button
              key={v.key}
              onClick={() => setVista(v.key)}
              aria-pressed={vista === v.key}
              className={`flex items-center gap-2.5 px-2.5 py-2 rounded-sm text-[13px] ${
                vista === v.key ? 'bg-gray-100 text-gray-900 font-medium' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Icono size={14} />
              {v.label}
            </button>
          );
        })}
      </div>
    </aside>
  );

  return (
    <div className={compacto ? '' : 'grid grid-cols-1 lg:grid-cols-[290px_minmax(0,1fr)] min-h-[calc(100vh-10rem)]'}>
      {columnaCliente}
      <div
        className={`anim-cambio-obra ${cambiandoObra ? 'anim-cambio-obra-fuera' : ''} ${compacto ? 'min-w-0' : 'min-w-0 p-5 lg:p-6'}`}
      >
        {camposFaltantes.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-sm px-3 py-2 mb-4 flex items-center gap-2 flex-wrap">
            <AlertTriangle size={14} className="shrink-0" />
            Faltan datos de contacto: {camposFaltantes.join(', ')} —
            <button onClick={() => setVista('datos')} className="underline font-medium">
              complétalos en «Datos y etiquetas»
            </button>
          </div>
        )}

        {vista === 'obra' && (
          <ClienteObraVista
            ambito={ambito}
            resumen={resumen}
            clienteDesde={cliente.visitas[cliente.visitas.length - 1]?.fecha_visita ?? null}
            compacto={compacto}
            cargando={{
              presupuestos: cargandoPresupuestos,
              facturas: cargandoFacturas,
              notas: cargandoNotas,
              proyectos: cargandoProyectos,
            }}
            presupuestoIdsFacturados={presupuestoIdsFacturados}
            nota={{
              texto: notaTexto,
              fecha: notaFechaSeguimiento,
              setTexto: setNotaTexto,
              setFecha: setNotaFechaSeguimiento,
              enviar: () =>
                agregarNotaMutation.mutate({ texto: notaTexto.trim(), fechaSeguimiento: notaFechaSeguimiento }),
              enviando: agregarNotaMutation.isPending,
              sinVisitaEnObra: !!obraActual && obraActual.visitas.length === 0,
            }}
            galeria={{ abrir: () => irAGaleriaMutation.mutate(), abriendo: irAGaleriaMutation.isPending }}
            onRecordarPago={setRecordandoPago}
          />
        )}

        {vista === 'datos' && <ClienteDatosVista cliente={cliente} nombreUsuarioActual={nombreUsuarioActual} />}

        {vista === 'historial' && (
          <div>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">
              Historial{obraActual ? ` · ${obraActual.titulo}` : ''}
            </h2>
            {(cargandoNotas || cargandoPresupuestos || cargandoFacturas || cargandoProyectos) && (
              <p className="text-sm text-gray-400">Cargando...</p>
            )}
            {historial.length === 0 && <p className="text-sm text-gray-400">Sin actividad registrada</p>}
            <div className="flex flex-col gap-3">
              {historial.map((e, i) => {
                const Icono = e.icono;
                return (
                  <div key={i} className="flex items-start gap-3">
                    <div className="w-7 h-7 rounded-full bg-brand-light text-brand flex items-center justify-center shrink-0 mt-0.5">
                      <Icono size={13} />
                    </div>
                    <div className="flex-1 min-w-0 border-b border-gray-100 pb-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-medium text-gray-900">{e.titulo}</p>
                        <p className="text-xs text-gray-400">{fechaVisitaCorta(e.fecha)}</p>
                      </div>
                      {e.detalle && <p className="text-xs text-gray-500 mt-0.5">{e.detalle}</p>}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {vista === 'privacidad' && (
          <ClientePrivacidadTab cliente={cliente} visitaIds={visitaIds} onPurgado={onPurgado} />
        )}
      </div>

      <RecordatorioPagoModal factura={recordandoPago} onClose={() => setRecordandoPago(null)} />
    </div>
  );
}

function AccionRapida({
  href,
  etiqueta,
  icono: Icono,
  externo,
}: {
  href: string;
  etiqueta: string;
  icono: LucideIcon;
  externo?: boolean;
}) {
  return (
    <a
      href={href}
      aria-label={etiqueta}
      title={etiqueta}
      {...(externo ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
      className="w-9 h-9 flex items-center justify-center border border-gray-200 rounded-sm bg-surface text-gray-600 hover:border-brand hover:text-brand"
    >
      <Icono size={15} />
    </a>
  );
}

function BotonObra({
  activa,
  onClick,
  titulo,
  detalle,
  estado,
  compacto,
}: {
  activa: boolean;
  onClick: () => void;
  titulo: string;
  detalle: string;
  estado?: { texto: string; variante: 'pendiente' | 'confirmada' | 'realizada' | 'cancelada' | 'vencida' | 'default' } | null;
  compacto: boolean;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={activa}
      className={`text-left rounded-sm border px-3 py-2.5 anim-boton-obra ${compacto ? '' : 'w-full'} ${
        activa ? 'bg-brand-light border-brand-hover' : 'border-transparent hover:bg-gray-50'
      }`}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="font-medium text-gray-900 break-words">{titulo}</span>
        {estado && (
          <span className="shrink-0">
            <Badge variant={estado.variante}>{estado.texto}</Badge>
          </span>
        )}
      </span>
      {detalle && <span className="block text-xs text-gray-500 mt-0.5">{detalle}</span>}
    </button>
  );
}
