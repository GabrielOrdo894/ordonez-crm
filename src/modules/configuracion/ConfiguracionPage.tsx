import { Textarea } from '../../components/ui/Textarea';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Image as ImageIcon,
  Sliders,
  CalendarRange,
  FileImage,
  Check,
  Sun,
  Moon,
  SunMoon,
  Gauge,
  Lock,
  ChevronRight,
  Trash2,
} from 'lucide-react';
import { NavLink, useNavigate, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../hooks/useToast';
import { useConfirmar } from '../../hooks/useConfirm';
import { useAuth } from '../../hooks/useAuth';
import { useTema, TEMAS, ZONAS_HORARIAS_AUTO, type ZonaHorariaAuto } from '../../hooks/useTema';
import { Input } from '../../components/ui/Input';
import { EditorTexto } from '../../components/ui/EditorTexto';
import { Select } from '../../components/ui/Select';
import { Button } from '../../components/ui/Button';
import { PlantillasSection } from './PlantillasSection';
import { CatalogoLineasSection } from './CatalogoLineasSection';
import { DirectricesSection } from './DirectricesSection';
import { CatalogosVisitasSection } from './CatalogosVisitasSection';
import { CondicionesPagoEditor } from '../finanzas/CondicionesPagoEditor';
import { formatearPrecioEntero } from '../finanzas/lineas';
import { useFiscalConfig } from '../fiscalidad/useFiscalConfig';
import { notificarCambioConfig } from '../../lib/notificaciones';
import { registrarCambiosConfig, type ParCampo } from '../../lib/registroCambiosConfig';
import { guardarConfigDatos } from '../../lib/empresaConfig';
import { useHidratarUnaVez } from '../../hooks/useHidratarUnaVez';
import { pathEmpresaDesdeUrl } from './storagePaths';
import {
  ALIAS_SECCION,
  CENTRO_CONTROL,
  GRUPOS_AJUSTES,
  GRUPO_DE_SECCION,
  crearIndiceBusqueda,
  seccionPorId,
  type EntradaBusqueda,
} from './ajustesNav';
import { BUSQUEDA_DATOS_EMPRESA, ENTIDAD_VACIA, contarDatosQueFaltan, type EntidadPais } from './datosEmpresa';
import { DatosEmpresaFicha } from './DatosEmpresaFicha';
import { CentroControl } from './CentroControl';
import { RegistroCambiosSection } from './RegistroCambiosSection';
import { IntegracionesHub } from './IntegracionesHub';
import '../../styles/animaciones-contabilidad-ajustes-clientes.css';
import { BuscadorAjustes } from './BuscadorAjustes';
import { useBancoConectado, useEstadoIntegraciones, useGoogleConfig, useRecuentoPapelera } from './useEstadoAjustes';

const MESES_FISCAL = [
  { value: '1', label: 'Enero' }, { value: '2', label: 'Febrero' }, { value: '3', label: 'Marzo' },
  { value: '4', label: 'Abril' }, { value: '5', label: 'Mayo' }, { value: '6', label: 'Junio' },
  { value: '7', label: 'Julio' }, { value: '8', label: 'Agosto' }, { value: '9', label: 'Septiembre' },
  { value: '10', label: 'Octubre' }, { value: '11', label: 'Noviembre' }, { value: '12', label: 'Diciembre' },
];

const MODOS_TC = [
  { value: 'bilingue', label: 'Bilingüe (ES/FR según idioma del documento)' },
  { value: 'solo_es', label: 'Solo Español' },
  { value: 'solo_fr', label: 'Solo Français' },
];

const TAMANOS_TC = [
  { value: 'normal', label: 'Normal' },
  { value: 'grande', label: 'Grande' },
  { value: 'muy_grande', label: 'Muy grande' },
];

type DatosConfig = {
  logo_url?: string;
  es?: Partial<EntidadPais>;
  fr?: Partial<EntidadPais>;
  fidelidad?: { umbral?: number; porcentaje?: number; importeFijo?: number };
  resenas?: { activo?: boolean; diasEspera?: number; enlace?: string };
  referidos?: { activo?: boolean; descuentoReferente?: number; descuentoReferido?: number };
  condicionesPago?: {
    delaiEs?: string;
    delaiFr?: string;
    penalizacionEs?: string;
    penalizacionFr?: string;
    medioEs?: string;
    medioFr?: string;
  };
  notificaciones_visita_emails_extra?: string[];
  solicitudes_emails_excluidos?: string[];
  sincronizacionBanco?: { proveedor?: string; iban?: string; notas?: string };
};

const INDICE_BUSQUEDA = crearIndiceBusqueda(BUSQUEDA_DATOS_EMPRESA);
const CLASES_RESALTE = ['ring-2', 'ring-brand', 'ring-offset-4', 'ring-offset-app', 'rounded-sm', 'transition-shadow', 'anim-foco'];

export default function ConfiguracionPage() {
  const toast = useToast();
  const confirmar = useConfirmar();
  const { user } = useAuth();
  const { tema, modo, zonaHorariaAuto, setTema, setModo, setZonaHorariaAuto } = useTema();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const seccionPedida = params.get('seccion') ?? '';
  const seccionNormalizada = ALIAS_SECCION[seccionPedida] ?? seccionPedida;
  const bloqueActivo = seccionPorId(seccionNormalizada) ? seccionNormalizada : CENTRO_CONTROL;
  const [resalte, setResalte] = useState<{ seccion: string; ajuste?: string; n: number } | null>(null);
  const [emailsNotificacion, setEmailsNotificacion] = useState<string[]>([]);
  const [emailsExcluidos, setEmailsExcluidos] = useState<string[]>([]);
  const [logoUrl, setLogoUrl] = useState('');
  const [tcEs, setTcEs] = useState('');
  const [tcFr, setTcFr] = useState('');
  const [tcEsOrientativo, setTcEsOrientativo] = useState('');
  const [tcFrOrientativo, setTcFrOrientativo] = useState('');
  const [tcModo, setTcModo] = useState('bilingue');
  const [tcTamano, setTcTamano] = useState('normal');
  const [graciasEs, setGraciasEs] = useState('');
  const [graciasFr, setGraciasFr] = useState('');
  const [condPagoDelaiEs, setCondPagoDelaiEs] = useState('');
  const [condPagoDelaiFr, setCondPagoDelaiFr] = useState('');
  const [condPagoPenalizacionEs, setCondPagoPenalizacionEs] = useState('');
  const [condPagoPenalizacionFr, setCondPagoPenalizacionFr] = useState('');
  const [condPagoMedioEs, setCondPagoMedioEs] = useState('');
  const [condPagoMedioFr, setCondPagoMedioFr] = useState('');
  const [subiendoLogo, setSubiendoLogo] = useState(false);
  const [fidelidadUmbral, setFidelidadUmbral] = useState(10000);
  const [fidelidadPorcentaje, setFidelidadPorcentaje] = useState(10);
  const [fidelidadImporteFijo, setFidelidadImporteFijo] = useState(150);
  const [resenaActiva, setResenaActiva] = useState(false);
  const [resenaDiasEspera, setResenaDiasEspera] = useState(3);
  const [resenaEnlace, setResenaEnlace] = useState('');
  const [referidosActivo, setReferidosActivo] = useState(false);
  const [referidosDescuentoReferente, setReferidosDescuentoReferente] = useState(5);
  const [referidosDescuentoReferido, setReferidosDescuentoReferido] = useState(5);
  const [visitasDesde, setVisitasDesde] = useState('');
  const [iaPresupuestoMensual, setIaPresupuestoMensual] = useState(10);
  const [bancoSyncProveedor, setBancoSyncProveedor] = useState('');
  const [bancoSyncIban, setBancoSyncIban] = useState('');
  const [bancoSyncNotas, setBancoSyncNotas] = useState('');

  const { config: fiscalConfig, cargando: cargandoFiscal, guardar: guardarFiscal, guardando: guardandoFiscal } = useFiscalConfig();
  const [tvaDeadlineDia, setTvaDeadlineDia] = useState(21);
  const [acompteIsDia, setAcompteIsDia] = useState(15);
  const [cfeDia, setCfeDia] = useState(15);
  const [soldeIsMes, setSoldeIsMes] = useState(5);
  const [soldeIsDia, setSoldeIsDia] = useState(15);

  const { data: config, isLoading, error: errorConfig } = useQuery({
    queryKey: ['empresa_config'],
    queryFn: async () => {
      const { data, error } = await supabase.from('empresa_config').select('*').eq('id', 1).single();
      if (error) throw error;
      return data;
    },
  });

  const { data: bancoConectado } = useBancoConectado();
  const { refetch: refetchGoogleConfig, error: errorGoogleConfig } = useGoogleConfig();
  const { caidas: integracionesCaidas, avisos: integracionesAviso } = useEstadoIntegraciones();
  const { data: enPapelera } = useRecuentoPapelera();

  // Sin esto, un fallo al cargar dejaba la pantalla con valores por defecto/vacíos sin ningún
  // aviso — riesgo real de pulsar "Guardar" sobre un formulario vacío y sobrescribir datos reales
  // de empresa (bug real corregido 2026-08-18, contradice CLAUDE.md §1).
  useEffect(() => {
    if (errorConfig) toast.error(`No se pudo cargar la configuración de empresa: ${errorConfig.message}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorConfig]);
  useEffect(() => {
    if (errorGoogleConfig) toast.error(`No se pudo cargar la configuración de Google: ${errorGoogleConfig.message}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [errorGoogleConfig]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const gcal = params.get('gcal');
    if (!gcal) return;
    const purpose = params.get('purpose');
    const nombre = purpose === 'gmail' ? 'Gmail' : 'Google Calendar';
    if (gcal === 'connected') {
      toast.success(`${nombre} conectado — ya no hará falta volver a iniciar sesión`);
      refetchGoogleConfig();
    } else {
      toast.error(`No se pudo conectar ${nombre}. Revisa las credenciales en Supabase.`);
    }
    params.delete('gcal');
    params.delete('purpose');
    window.history.replaceState({}, '', `${window.location.pathname}${params.toString() ? `?${params}` : ''}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (cargandoFiscal) return;
    setTvaDeadlineDia(fiscalConfig('tva_deadline_dia', 21));
    setAcompteIsDia(fiscalConfig('acompte_is_dia', 15));
    setCfeDia(fiscalConfig('cfe_dia', 15));
    setSoldeIsMes(fiscalConfig('solde_is_mes', 5));
    setSoldeIsDia(fiscalConfig('solde_is_dia', 15));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargandoFiscal]);

  const mesFiscal = (m: number) => MESES_FISCAL.find((x) => x.value === String(m))?.label ?? String(m);
  const guardarFechasFiscales = () => {
    const paresFiscales: ParCampo[] = [
      { ajuste: 'TVA — día límite mensual', antes: fiscalConfig('tva_deadline_dia', 21), despues: tvaDeadlineDia },
      { ajuste: 'Acomptes IS — día límite', antes: fiscalConfig('acompte_is_dia', 15), despues: acompteIsDia },
      { ajuste: 'CFE — día límite', antes: fiscalConfig('cfe_dia', 15), despues: cfeDia },
      { ajuste: 'Solde IS — mes', antes: mesFiscal(fiscalConfig('solde_is_mes', 5)), despues: mesFiscal(soldeIsMes) },
      { ajuste: 'Solde IS — día', antes: fiscalConfig('solde_is_dia', 15), despues: soldeIsDia },
    ];
    guardarFiscal(
      [
        { clave: 'tva_deadline_dia', valor: tvaDeadlineDia, descripcion: 'Día del mes deadline CA3 (ajustar según SIREN)' },
        { clave: 'acompte_is_dia', valor: acompteIsDia, descripcion: 'Día del mes deadline de los acomptes IS trimestrales' },
        { clave: 'cfe_dia', valor: cfeDia, descripcion: 'Día del mes deadline de la CFE' },
        { clave: 'solde_is_mes', valor: soldeIsMes, descripcion: 'Mes de la declaración anual de sociedades (Solde IS)' },
        { clave: 'solde_is_dia', valor: soldeIsDia, descripcion: 'Día del mes de la declaración anual de sociedades (Solde IS)' },
      ],
      {
        onSuccess: () => {
          toast.success('Fechas fiscales guardadas');
          notificarCambioConfig(user, 'actualizó las fechas fiscales en Configuración.');
          registrarCambiosConfig(user, 'bloque-fiscal', paresFiscales).then(() =>
            queryClient.invalidateQueries({ queryKey: ['config_cambios'] }),
          );
        },
        onError: (error: Error) => toast.error(error.message),
      },
    );
  };

  // Solo se hidrata una vez con los datos del servidor. Con el polling de 'empresa_config' (para
  // que los cambios de otros usuarios lleguen sin recargar), sin esta guarda cada refetch de fondo
  // pisaría lo que el usuario esté escribiendo ahora mismo en estos formularios.
  useHidratarUnaVez(config, (config) => {
    const datos = (config.datos ?? {}) as DatosConfig;
    setLogoUrl(datos.logo_url ?? '');
    setTcEs(config.tc_es ?? '');
    setTcFr(config.tc_fr ?? '');
    setTcEsOrientativo(config.tc_es_orientativo ?? '');
    setTcFrOrientativo(config.tc_fr_orientativo ?? '');
    setTcModo(config.tc_modo ?? 'bilingue');
    setTcTamano(config.tc_tamano ?? 'normal');
    setGraciasEs(config.mensaje_gracias_es ?? '');
    setGraciasFr(config.mensaje_gracias_fr ?? '');
    setCondPagoDelaiEs(datos.condicionesPago?.delaiEs ?? '');
    setCondPagoDelaiFr(datos.condicionesPago?.delaiFr ?? '');
    setCondPagoPenalizacionEs(datos.condicionesPago?.penalizacionEs ?? '');
    setCondPagoPenalizacionFr(datos.condicionesPago?.penalizacionFr ?? '');
    setCondPagoMedioEs(datos.condicionesPago?.medioEs ?? '');
    setCondPagoMedioFr(datos.condicionesPago?.medioFr ?? '');
    setFidelidadUmbral(datos.fidelidad?.umbral ?? 10000);
    setFidelidadPorcentaje(datos.fidelidad?.porcentaje ?? 10);
    setFidelidadImporteFijo(datos.fidelidad?.importeFijo ?? 150);
    setResenaActiva(datos.resenas?.activo ?? false);
    setResenaDiasEspera(datos.resenas?.diasEspera ?? 3);
    setResenaEnlace(datos.resenas?.enlace ?? '');
    setReferidosActivo(datos.referidos?.activo ?? false);
    setReferidosDescuentoReferente(datos.referidos?.descuentoReferente ?? 5);
    setReferidosDescuentoReferido(datos.referidos?.descuentoReferido ?? 5);
    setEmailsNotificacion(datos.notificaciones_visita_emails_extra ?? []);
    setEmailsExcluidos(datos.solicitudes_emails_excluidos ?? []);
    setVisitasDesde(config.visitas_disponibles_desde ?? '');
    setIaPresupuestoMensual((config.ia_presupuesto_mensual_usd as number | null) ?? 10);
    setBancoSyncProveedor(datos.sincronizacionBanco?.proveedor ?? '');
    setBancoSyncIban(datos.sincronizacionBanco?.iban ?? '');
    setBancoSyncNotas(datos.sincronizacionBanco?.notas ?? '');
  });

  const guardarDatos = guardarConfigDatos;
  // Valores guardados en el servidor: el «antes» del registro de cambios.
  const ds = (config?.datos ?? {}) as DatosConfig;
  const anotar = (seccion: string, pares: ParCampo[]) => registrarCambiosConfig(user, seccion, pares);
  const etiquetaDe = (opciones: { value: string; label: string }[], v: string | null | undefined) =>
    opciones.find((o) => o.value === v)?.label ?? v;

  const alGuardar = (mensajeToast: string, mensajeNotificacion: string) => ({
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['empresa_config'] });
      queryClient.invalidateQueries({ queryKey: ['config_cambios'] });
      toast.success(mensajeToast);
      notificarCambioConfig(user, mensajeNotificacion);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  // Logo guardado en el servidor: no se borra del bucket hasta que se guarda el nuevo (antes se
  // borraba al subir el nuevo y, si no se pulsaba Guardar, el CRM se quedaba sin logo — auditoría
  // 2026-10-01; el mismo fallo ya se corrigió en la portada).
  const logoGuardado = ((config?.datos ?? {}) as { logo_url?: string }).logo_url ?? '';
  const guardarLogoMutation = useMutation({
    mutationFn: async () => {
      const anterior = logoGuardado;
      await guardarDatos({ logo_url: logoUrl });
      if (anterior !== logoUrl) {
        await anotar('bloque-logo', [{ ajuste: 'Logo del CRM', antes: anterior ? 'Logo anterior' : '', despues: logoUrl ? 'Logo nuevo' : '' }]);
      }
      const pathAnterior = anterior && anterior !== logoUrl ? pathEmpresaDesdeUrl(anterior) : null;
      if (pathAnterior) {
        const { error: errorBorrado } = await supabase.storage.from('empresa').remove([pathAnterior]);
        if (errorBorrado) console.warn('No se pudo borrar el logo anterior en Storage:', errorBorrado.message);
      }
    },
    ...alGuardar('Logo guardado', 'actualizó el logo del CRM en Configuración.'),
  });

  const guardarTcMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('empresa_config')
        .update({
          tc_es: tcEs,
          tc_fr: tcFr,
          tc_es_orientativo: tcEsOrientativo,
          tc_fr_orientativo: tcFrOrientativo,
          tc_modo: tcModo,
          tc_tamano: tcTamano,
        })
        .eq('id', 1);
      if (error) throw error;
      await anotar('bloque-tc', [
        { ajuste: 'Modo de los T&C', antes: etiquetaDe(MODOS_TC, config?.tc_modo ?? 'bilingue'), despues: etiquetaDe(MODOS_TC, tcModo) },
        { ajuste: 'Tamaño de letra de los T&C', antes: etiquetaDe(TAMANOS_TC, config?.tc_tamano ?? 'normal'), despues: etiquetaDe(TAMANOS_TC, tcTamano) },
        { ajuste: 'T&C (español)', antes: config?.tc_es, despues: tcEs, tipo: 'texto-largo' },
        { ajuste: 'T&C (français)', antes: config?.tc_fr, despues: tcFr, tipo: 'texto-largo' },
        { ajuste: 'T&C orientativos (español)', antes: config?.tc_es_orientativo, despues: tcEsOrientativo, tipo: 'texto-largo' },
        { ajuste: 'T&C orientativos (français)', antes: config?.tc_fr_orientativo, despues: tcFrOrientativo, tipo: 'texto-largo' },
      ]);
    },
    ...alGuardar('Términos y condiciones guardados', 'actualizó los términos y condiciones en Configuración.'),
  });

  const guardarGraciasMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('empresa_config')
        .update({ mensaje_gracias_es: graciasEs, mensaje_gracias_fr: graciasFr })
        .eq('id', 1);
      if (error) throw error;
      await anotar('bloque-gracias', [
        { ajuste: 'Mensaje de agradecimiento (español)', antes: config?.mensaje_gracias_es, despues: graciasEs },
        { ajuste: 'Mensaje de agradecimiento (français)', antes: config?.mensaje_gracias_fr, despues: graciasFr },
      ]);
    },
    ...alGuardar('Mensaje de agradecimiento guardado', 'actualizó el mensaje de agradecimiento en Configuración.'),
  });

  const guardarCondicionesPagoMutation = useMutation({
    mutationFn: async () => {
      const cp = ds.condicionesPago ?? {};
      await guardarDatos({
        condicionesPago: {
          delaiEs: condPagoDelaiEs,
          delaiFr: condPagoDelaiFr,
          penalizacionEs: condPagoPenalizacionEs,
          penalizacionFr: condPagoPenalizacionFr,
          medioEs: condPagoMedioEs,
          medioFr: condPagoMedioFr,
        },
      });
      await anotar('bloque-condiciones-pago', [
        { ajuste: 'Plazo de pago (español)', antes: cp.delaiEs, despues: condPagoDelaiEs },
        { ajuste: 'Plazo de pago (français)', antes: cp.delaiFr, despues: condPagoDelaiFr },
        { ajuste: 'Penalización por retraso (español)', antes: cp.penalizacionEs, despues: condPagoPenalizacionEs },
        { ajuste: 'Penalización por retraso (français)', antes: cp.penalizacionFr, despues: condPagoPenalizacionFr },
        { ajuste: 'Medio de pago (español)', antes: cp.medioEs, despues: condPagoMedioEs },
        { ajuste: 'Medio de pago (français)', antes: cp.medioFr, despues: condPagoMedioFr },
      ]);
    },
    ...alGuardar('Condiciones de pago guardadas', 'actualizó las condiciones de pago en Configuración.'),
  });

  const guardarFidelidadMutation = useMutation({
    mutationFn: async () => {
      await guardarDatos({ fidelidad: { umbral: fidelidadUmbral, porcentaje: fidelidadPorcentaje, importeFijo: fidelidadImporteFijo } });
      const f = ds.fidelidad ?? {};
      await anotar('bloque-fidelidad', [
        { ajuste: 'Umbral de fidelidad', antes: formatearPrecioEntero(f.umbral ?? 10000), despues: formatearPrecioEntero(fidelidadUmbral) },
        { ajuste: 'Descuento de fidelidad', antes: `${f.porcentaje ?? 10} %`, despues: `${fidelidadPorcentaje} %` },
        { ajuste: 'Descuento fijo de fidelidad', antes: formatearPrecioEntero(f.importeFijo ?? 150), despues: formatearPrecioEntero(fidelidadImporteFijo) },
      ]);
    },
    ...alGuardar('Descuento por fidelidad guardado', 'actualizó el descuento por fidelidad en Configuración.'),
  });

  const guardarResenasMutation = useMutation({
    mutationFn: async () => {
      await guardarDatos({ resenas: { activo: resenaActiva, diasEspera: resenaDiasEspera, enlace: resenaEnlace } });
      const r = ds.resenas ?? {};
      await anotar('bloque-resenas', [
        { ajuste: 'Recordatorio de reseña', antes: r.activo ?? false, despues: resenaActiva },
        { ajuste: 'Días de espera de la reseña', antes: `${r.diasEspera ?? 3} días`, despues: `${resenaDiasEspera} días` },
        { ajuste: 'Enlace a Google Reviews', antes: r.enlace, despues: resenaEnlace },
      ]);
    },
    ...alGuardar('Recordatorio de reseña guardado', 'actualizó el recordatorio de reseña en Configuración.'),
  });

  const guardarReferidosMutation = useMutation({
    mutationFn: async () => {
      const r = ds.referidos ?? {};
      await guardarDatos({
        referidos: {
          activo: referidosActivo,
          descuentoReferente: referidosDescuentoReferente,
          descuentoReferido: referidosDescuentoReferido,
        },
      });
      await anotar('bloque-referidos', [
        { ajuste: 'Programa de referidos', antes: r.activo ?? false, despues: referidosActivo },
        { ajuste: 'Descuento al referente', antes: `${r.descuentoReferente ?? 5} %`, despues: `${referidosDescuentoReferente} %` },
        { ajuste: 'Descuento al referido', antes: `${r.descuentoReferido ?? 5} %`, despues: `${referidosDescuentoReferido} %` },
      ]);
    },
    ...alGuardar('Programa de referidos guardado', 'actualizó el programa de referidos en Configuración.'),
  });

  const guardarBancoSyncMutation = useMutation({
    mutationFn: async () => {
      await guardarDatos({ sincronizacionBanco: { proveedor: bancoSyncProveedor, iban: bancoSyncIban, notas: bancoSyncNotas } });
      const b = ds.sincronizacionBanco ?? {};
      await anotar('bloque-banco', [
        { ajuste: 'Proveedor de sincronización bancaria', antes: b.proveedor, despues: bancoSyncProveedor },
        { ajuste: 'IBAN de la cuenta profesional', antes: b.iban, despues: bancoSyncIban, tipo: 'iban' },
        { ajuste: 'Notas de la sincronización bancaria', antes: b.notas, despues: bancoSyncNotas },
      ]);
    },
    ...alGuardar('Datos de sincronización bancaria guardados', 'actualizó los datos de sincronización bancaria en Configuración.'),
  });

  const guardarVisitasDesdeMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('empresa_config')
        .update({ visitas_disponibles_desde: visitasDesde || null })
        .eq('id', 1);
      if (error) throw error;
      await anotar('bloque-disponibilidad', [{ ajuste: 'No ofrecer visitas antes de', antes: config?.visitas_disponibles_desde, despues: visitasDesde }]);
    },
    ...alGuardar('Disponibilidad de visitas guardada', 'actualizó la fecha desde la que se ofrecen visitas en Configuración.'),
  });

  const guardarIaPresupuestoMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from('empresa_config')
        .update({ ia_presupuesto_mensual_usd: iaPresupuestoMensual })
        .eq('id', 1);
      if (error) throw error;
      await anotar('bloque-uso-ia', [
        { ajuste: 'Presupuesto mensual de IA', antes: `${(config?.ia_presupuesto_mensual_usd as number | null) ?? 10} USD`, despues: `${iaPresupuestoMensual} USD` },
      ]);
    },
    ...alGuardar('Presupuesto de IA guardado', 'actualizó el presupuesto mensual de IA en Configuración.'),
  });

  const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  // La lista negra admite email completo o dominio entero con "@dominio.com" (ver estaExcluido()
  // en revisar-gmail/index.ts) — el formato válido es distinto al de notificaciones de visitas.
  // Bug real corregido 2026-09-08: la regex anterior (/^@?[^\s@]+\.[^\s@]+$/) nunca aceptaba un
  // email completo (el "@?" solo cubre una arroba al principio, no una en medio de la cadena como
  // "contacto@aseguradora.com") — pese a que el texto de ayuda decía explícitamente que sí se
  // podía. Se necesitan dos alternativas: "@dominio.com" o "local@dominio.com".
  const ENTRADA_LISTA_NEGRA_VALIDA = /^(@[^\s@]+\.[^\s@]+|[^\s@]+@[^\s@]+\.[^\s@]+)$/;

  const guardarNotificacionesMutation = useMutation({
    mutationFn: async () => {
      const emails = emailsNotificacion.map((e) => e.trim()).filter(Boolean);
      // Antes se guardaba cualquier texto tal cual — un email mal escrito simplemente no llegaba
      // nunca a recibir el aviso de visita, sin ningún indicio del porqué (bug real corregido
      // 2026-08-18).
      const invalido = emails.find((e) => !EMAIL_VALIDO.test(e));
      if (invalido) throw new Error(`"${invalido}" no parece un email válido — corrígelo antes de guardar.`);
      await guardarDatos({ notificaciones_visita_emails_extra: emails });
      await anotar('bloque-notificaciones', [
        { ajuste: 'Emails que reciben el aviso de visita', antes: (ds.notificaciones_visita_emails_extra ?? []).join(', '), despues: emails.join(', ') },
      ]);
    },
    ...alGuardar('Emails de notificación guardados', 'actualizó los emails de notificación de visitas en Configuración.'),
  });

  // Borra (y su funnel_eventos) toda solicitud que coincida con la lista negra completa — no solo
  // la entrada que se acaba de añadir — cada vez que se guarda, para que quede siempre limpio sin
  // depender de comparar contra la lista anterior. Antes de esto, una solicitud de un email ya en
  // la lista negra se quedaba para siempre en /solicitudes (hallazgo real de Gabriel 2026-09-11:
  // sie.pays-basque@dgfip.finances.gouv.fr, ya en la lista negra, seguía "Nueva").
  const borrarSolicitudesListaNegra = async (listaNegra: string[]) => {
    if (listaNegra.length === 0) return;
    // Nunca las que ya llevan a una visita o un presupuesto, y siempre confirmando cuántas se borran:
    // un dominio como "@gmail.com" borraba de golpe y sin aviso solicitudes reales (auditoría
    // 2026-10-01).
    const { data: solicitudesExistentes, error: errorSolicitudes } = await supabase
      .from('solicitudes')
      .select('id, email')
      .is('visita_id', null)
      .is('presupuesto_vinculado_id', null);
    if (errorSolicitudes) throw errorSolicitudes;
    const coincide = (email: string | null) => {
      if (!email) return false;
      const e = email.trim().toLowerCase();
      return listaNegra.some((entry) => (entry.startsWith('@') ? e.endsWith(entry) : e === entry));
    };
    const ids = (solicitudesExistentes ?? []).filter((s) => coincide(s.email)).map((s) => s.id);
    if (ids.length === 0) return;
    const seguir = await confirmar({
      titulo: 'Borrar solicitudes de la lista negra',
      mensaje: `${ids.length} solicitud(es) sin visita ni presupuesto coinciden con la lista negra y se borrarán definitivamente. ¿Continuar?`,
      textoConfirmar: `Borrar ${ids.length}`,
      peligroso: true,
    });
    if (!seguir) return;
    const { error: errorFunnel } = await supabase.from('funnel_eventos').delete().in('solicitud_id', ids);
    if (errorFunnel) throw errorFunnel;
    const { error: errorBorrado } = await supabase.from('solicitudes').delete().in('id', ids);
    if (errorBorrado) throw errorBorrado;
  };

  const guardarListaNegraMutation = useMutation({
    mutationFn: async () => {
      const emails = emailsExcluidos.map((e) => e.trim().toLowerCase()).filter(Boolean);
      const invalido = emails.find((e) => !ENTRADA_LISTA_NEGRA_VALIDA.test(e));
      if (invalido) {
        throw new Error(`"${invalido}" no parece un email o dominio válido (usa "nombre@dominio.com" o "@dominio.com") — corrígelo antes de guardar.`);
      }
      await guardarDatos({ solicitudes_emails_excluidos: emails });
      await anotar('bloque-lista-negra', [
        { ajuste: 'Emails o dominios excluidos', antes: (ds.solicitudes_emails_excluidos ?? []).join(', '), despues: emails.join(', ') },
      ]);
      await borrarSolicitudesListaNegra(emails);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['empresa_config'] });
      queryClient.invalidateQueries({ queryKey: ['solicitudes'] });
      queryClient.invalidateQueries({ queryKey: ['funnel_eventos'] });
      queryClient.invalidateQueries({ queryKey: ['config_cambios'] });
      toast.success('Lista negra guardada');
      notificarCambioConfig(user, 'actualizó la lista negra de emails de Solicitudes en Configuración.');
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const handleSubirLogo = async (file: File) => {
    setSubiendoLogo(true);
    const logoAnteriorUrl = logoUrl;
    const extension = file.name.split('.').pop() ?? 'png';
    const path = `logo_${Date.now()}.${extension}`;
    const { error } = await supabase.storage.from('empresa').upload(path, file, {
      contentType: file.type,
      upsert: true,
    });
    setSubiendoLogo(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    const { data } = supabase.storage.from('empresa').getPublicUrl(path);
    setLogoUrl(data.publicUrl);
    toast.success('Logo subido — pulsa Guardar para confirmar');
    // Solo se borra aquí un logo subido en esta edición y sin guardar; el guardado se borra al
    // guardar el nuevo (guardarLogoMutation).
    const pathAnterior = logoAnteriorUrl !== logoGuardado ? pathEmpresaDesdeUrl(logoAnteriorUrl) : null;
    if (pathAnterior) {
      const { error: errorBorrado } = await supabase.storage.from('empresa').remove([pathAnterior]);
      if (errorBorrado) console.warn('No se pudo borrar el logo anterior en Storage:', errorBorrado.message);
    }
  };

  const datosEs: EntidadPais = { ...ENTIDAD_VACIA, ...(ds.es ?? {}) };
  const datosFr: EntidadPais = { ...ENTIDAD_VACIA, ...(ds.fr ?? {}) };

  // Ir a una sección (y, si se indica, resaltar un ajuste concreto un momento): búsqueda, Centro de control y
  // Registro de cambios. La sección vive en la URL (?seccion=) para poder enlazarla y volver atrás.
  const irA = (seccion: string, ajuste?: string) => {
    setParams(seccion === CENTRO_CONTROL ? {} : { seccion });
    setResalte({ seccion, ajuste, n: Date.now() });
  };
  useEffect(() => {
    if (!resalte) return;
    const t = window.setTimeout(() => {
      const objetivo = resalte.ajuste ? document.querySelector<HTMLElement>(`[data-ajuste="${resalte.ajuste}"]`) : null;
      const el = objetivo && ['INPUT', 'SELECT', 'TEXTAREA'].includes(objetivo.tagName) ? objetivo.parentElement : objetivo;
      if (!el) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.classList.add(...CLASES_RESALTE);
      window.setTimeout(() => el.classList.remove(...CLASES_RESALTE), 1600);
    }, 80);
    return () => window.clearTimeout(t);
  }, [resalte]);

  // Al cambiar de sección, la nueva entra deslizándose (propuesta 9). Se reinicia la animación por clase
  // para no remontar las secciones, que guardan formularios a medio editar.
  useEffect(() => {
    const el = document.getElementById(bloqueActivo);
    if (!el) return;
    el.classList.remove('anim-entra');
    void el.offsetWidth;
    el.classList.add('anim-entra');
  }, [bloqueActivo, isLoading]);

  const elegirBusqueda = (e: EntradaBusqueda) => irA(e.seccion, e.ajuste);

  if (isLoading) {
    return <div className="h-96 bg-surface border border-gray-200 rounded-sm animate-pulse" />;
  }

  const grupoActivo = bloqueActivo === CENTRO_CONTROL ? null : GRUPO_DE_SECCION[bloqueActivo];
  const seccionActiva = seccionPorId(bloqueActivo);
  const ver = (id: string) => (bloqueActivo === id ? undefined : 'none');
  const fechaBloqueo = (config?.fecha_bloqueo_contable as string | null | undefined) ?? null;

  const constructores = [
    { to: '/configuracion/plantillas', icon: Sliders, titulo: 'Presupuestos y facturas', texto: 'Colores, encabezados, títulos y pie' },
    { to: '/configuracion/portada', icon: FileImage, titulo: 'Portada del presupuesto', texto: 'Logo oficial, foto, filtro y frase de la franja' },
    { to: '/configuracion/planning', icon: CalendarRange, titulo: 'Planning de obra', texto: 'Cronograma imprimible: título y pie' },
  ];

  const claseGrupo = (activo: boolean) =>
    `flex items-center gap-2.5 w-full md:w-auto shrink-0 text-left px-2.5 py-2 rounded-sm text-sm font-medium whitespace-nowrap ${
      activo ? 'bg-surface text-brand-dark shadow-sm ring-1 ring-gray-200' : 'text-gray-600 hover:bg-gray-200/60'
    }`;

  return (
    <div className="flex flex-col md:flex-row gap-4 md:gap-7 items-start">
      <nav aria-label="Grupos de ajustes" className="w-full md:w-56 shrink-0 md:sticky md:top-4 self-start">
        <p className="hidden md:block text-[11px] font-semibold uppercase tracking-wider text-gray-400 mx-2.5 mt-1 mb-3">Configuración</p>
        <BuscadorAjustes indice={INDICE_BUSQUEDA} onElegir={elegirBusqueda} />
        <div className="flex md:flex-col gap-1 md:gap-px overflow-x-auto md:overflow-visible pb-1 md:pb-0">
          <button
            type="button"
            onClick={() => irA(CENTRO_CONTROL)}
            aria-current={bloqueActivo === CENTRO_CONTROL ? 'page' : undefined}
            className={`${claseGrupo(bloqueActivo === CENTRO_CONTROL)} font-semibold`}
          >
            <Gauge size={16} className={bloqueActivo === CENTRO_CONTROL ? 'text-brand' : ''} />
            Centro de control
            {integracionesCaidas > 0 && (
              <span
                title={`${integracionesCaidas} integración(es) caída(s)`}
                className="ml-auto text-[10.5px] font-semibold rounded-full px-1.5 bg-red-50 text-red-800"
              >
                {integracionesCaidas}
              </span>
            )}
          </button>
          <div className="hidden md:block h-px bg-gray-200 my-2 mx-2.5" />
          <p className="hidden md:block text-[10.5px] font-semibold uppercase tracking-wider text-gray-400 mx-2.5 mt-1 mb-1">Grupos</p>
          {GRUPOS_AJUSTES.map((g) => {
            const Icono = g.icon;
            const activo = grupoActivo?.id === g.id;
            const alerta = g.id === 'integraciones' && (integracionesCaidas > 0 || integracionesAviso > 0);
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => irA(g.secciones[0].id)}
                aria-current={activo ? 'page' : undefined}
                className={claseGrupo(activo)}
              >
                <Icono size={16} className={activo ? 'text-brand' : ''} />
                {g.label}
                {alerta ? (
                  <i
                    title="Revisar integraciones"
                    className={`ml-auto w-[7px] h-[7px] rounded-full ${integracionesCaidas > 0 ? 'bg-red-700' : 'bg-amber-500'}`}
                  />
                ) : (
                  <small className="hidden md:inline ml-auto text-[11px] text-gray-400">{g.secciones.length}</small>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      <div className="flex-1 min-w-0 w-full">
        <header className="border-b border-gray-200 mb-6">
          <p className="flex items-center gap-1.5 text-xs text-gray-400">
            Configuración <ChevronRight size={12} />
            {grupoActivo && (
              <>
                {grupoActivo.label} <ChevronRight size={12} />
              </>
            )}
            <b className="font-medium text-gray-900">{seccionActiva?.label ?? 'Centro de control'}</b>
          </p>
          <h2 className="text-xl font-semibold text-gray-900 mt-1">{seccionActiva?.label ?? 'Centro de control'}</h2>
          <p className="text-sm text-gray-600 mt-1 mb-3 max-w-3xl">
            {seccionActiva?.descripcion ?? 'Todo lo configurado, de un vistazo. Cada tarjeta lleva a su sección.'}
          </p>
          {grupoActivo && grupoActivo.secciones.length > 1 && (
            <div role="tablist" className="flex gap-0.5 overflow-x-auto -mb-px">
              {grupoActivo.secciones.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="tab"
                  aria-selected={s.id === bloqueActivo}
                  onClick={() => irA(s.id)}
                  className={`px-3 py-2 text-sm font-medium whitespace-nowrap border-b-2 ${
                    s.id === bloqueActivo ? 'text-brand border-brand' : 'text-gray-600 border-transparent hover:text-gray-900'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          )}
        </header>

        <div id={CENTRO_CONTROL} style={{ display: ver(CENTRO_CONTROL) }}>
          {bloqueActivo === CENTRO_CONTROL && (
            <CentroControl
              fechaBloqueoContable={fechaBloqueo}
              iaPresupuestoMensual={(config?.ia_presupuesto_mensual_usd as number | null) ?? 10}
              datosQueFaltan={contarDatosQueFaltan(datosEs, datosFr)}
              onIr={irA}
            />
          )}
        </div>

        <div id="bloque-datos" style={{ display: ver('bloque-datos') }}>
          <DatosEmpresaFicha es={datosEs} fr={datosFr} logoUrl={logoGuardado} />
        </div>

        <div id="bloque-integraciones" style={{ display: ver('bloque-integraciones') }}>
          <IntegracionesHub onIr={irA} />
        </div>

        <div id="bloque-registro" style={{ display: ver('bloque-registro') }}>
          {bloqueActivo === 'bloque-registro' && <RegistroCambiosSection onIr={irA} />}
        </div>

        <section id="bloque-papelera" style={{ display: ver('bloque-papelera') }} className="max-w-3xl">
          <div className="flex flex-wrap items-center gap-4 bg-surface border border-gray-200 rounded-sm p-4 sm:p-5">
            <span className="w-10 h-10 rounded-sm bg-brand-light text-brand grid place-items-center shrink-0">
              <Trash2 size={18} />
            </span>
            <span className="min-w-0">
              <span className="block text-2xl font-semibold text-gray-900 leading-tight">
                {enPapelera ?? '—'} <small className="text-sm font-medium text-gray-500">{enPapelera === 1 ? 'elemento' : 'elementos'} en la papelera</small>
              </span>
              <span className="block text-sm text-gray-500 mt-0.5">Visitas, presupuestos y facturas enviados a la papelera.</span>
            </span>
            <Button className="sm:ml-auto" onClick={() => navigate('/papelera')}>
              Abrir papelera
            </Button>
          </div>
        </section>

      <div className="max-w-3xl flex flex-col gap-4">
      <section
        id="bloque-apariencia"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-apariencia') }}
      >
        <div className="border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Apariencia</p>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Preferencia personal de este navegador — cada usuario puede elegir la suya sin afectar a los demás. Se aplica
          al momento, sin necesidad de guardar.
        </p>

        <p className="text-xs font-semibold text-gray-700 mb-2">Modo</p>
        <div data-ajuste="modo" className="flex gap-2 mb-4">
          <button
            onClick={() => setModo('claro')}
            className={`flex items-center gap-2 px-3 py-1.5 text-sm rounded-sm border ${
              modo === 'claro' ? 'border-brand text-brand bg-brand-light' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            <Sun size={14} />
            Claro
          </button>
          <button
            onClick={() => setModo('oscuro')}
            className={`flex items-center gap-2 px-3 py-1.5 text-sm rounded-sm border ${
              modo === 'oscuro' ? 'border-brand text-brand bg-brand-light' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            <Moon size={14} />
            Oscuro
          </button>
          <button
            onClick={() => setModo('auto')}
            title="Claro de día y oscuro de noche según la salida/puesta de sol real de la zona horaria elegida abajo"
            className={`flex items-center gap-2 px-3 py-1.5 text-sm rounded-sm border ${
              modo === 'auto' ? 'border-brand text-brand bg-brand-light' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            <SunMoon size={14} />
            Automático
          </button>
        </div>

        {modo === 'auto' && (
          <div className="mb-4">
            <p className="text-xs font-semibold text-gray-700 mb-2">Selecciona tu zona horaria</p>
            <div className="flex gap-2">
              {(Object.entries(ZONAS_HORARIAS_AUTO) as [ZonaHorariaAuto, (typeof ZONAS_HORARIAS_AUTO)[ZonaHorariaAuto]][]).map(
                ([id, z]) => (
                  <button
                    key={id}
                    onClick={() => setZonaHorariaAuto(id)}
                    className={`px-3 py-1.5 text-sm rounded-sm border ${
                      zonaHorariaAuto === id ? 'border-brand text-brand bg-brand-light' : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {z.label}
                  </button>
                ),
              )}
            </div>
          </div>
        )}

        <p className="text-xs font-semibold text-gray-700 mb-2">Color</p>
        <div data-ajuste="color" className="flex flex-wrap gap-3">
          {TEMAS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTema(t.id)}
              title={t.label}
              className="flex flex-col items-center gap-1.5"
            >
              <span
                className="w-9 h-9 rounded-full flex items-center justify-center border-2"
                style={{
                  backgroundColor: t.swatch,
                  borderColor: tema === t.id ? t.swatch : 'transparent',
                  boxShadow: tema === t.id ? `0 0 0 2px rgb(var(--color-surface)), 0 0 0 4px ${t.swatch}` : undefined,
                }}
              >
                {tema === t.id && <Check size={15} className="text-white" />}
              </span>
              <span className="text-xs text-gray-600">{t.label}</span>
            </button>
          ))}
        </div>
      </section>

      <section
        id="bloque-logo"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-logo') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Logo</p>
          <Button size="sm" onClick={() => guardarLogoMutation.mutate()} disabled={guardarLogoMutation.isPending}>
            {guardarLogoMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <div data-ajuste="logo" className="flex items-center gap-4">
          <div className="w-20 h-20 border border-gray-200 rounded-sm flex items-center justify-center bg-gray-50 shrink-0 overflow-hidden">
            {logoUrl ? (
              <img src={logoUrl} alt="Logo" className="max-w-full max-h-full object-contain" />
            ) : (
              <ImageIcon size={22} className="text-gray-300" />
            )}
          </div>
          <div>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => e.target.files?.[0] && handleSubirLogo(e.target.files[0])}
              disabled={subiendoLogo}
              className="text-sm"
            />
            <p className="text-xs text-gray-400 mt-1">
              Solo se usa dentro del CRM (barra lateral) — no aparece en presupuestos, facturas ni plannings. Para el
              logo de esos documentos, ve a Constructor de portadas.
            </p>
          </div>
        </div>
      </section>

      <div id="bloque-plantillas" className="flex flex-col gap-4" style={{ display: ver('bloque-plantillas') }}>
        <div data-ajuste="constructores" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {constructores.map(({ to, icon: Icono, titulo, texto }) => (
            <NavLink
              key={to}
              to={to}
              className="flex flex-col gap-2 bg-surface border border-gray-200 rounded-sm p-3.5 transition-colors hover:border-brand"
            >
              <span className="w-8 h-8 rounded-sm bg-brand-light text-brand grid place-items-center">
                <Icono size={16} />
              </span>
              <span>
                <b className="block text-sm font-semibold text-gray-900">{titulo}</b>
                <small className="block text-xs text-gray-500">{texto}</small>
              </span>
              <span className="mt-auto inline-flex items-center gap-1 text-[12.5px] font-semibold text-brand">
                Abrir constructor <ChevronRight size={14} />
              </span>
            </NavLink>
          ))}
        </div>
        <PlantillasSection config={config} />
      </div>

      <section
        id="bloque-condiciones-pago"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-condiciones-pago') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Condiciones de pago</p>
          <Button size="sm" onClick={() => guardarCondicionesPagoMutation.mutate()} disabled={guardarCondicionesPagoMutation.isPending}>
            {guardarCondicionesPagoMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Valor por defecto de empresa — aparece en presupuestos y facturas, encima del bloque de seguro/garantía décennale,
          según el idioma del documento. Se puede anular para un presupuesto concreto desde su propio formulario.
        </p>
        <CondicionesPagoEditor
          valor={{
            delaiEs: condPagoDelaiEs,
            delaiFr: condPagoDelaiFr,
            penalizacionEs: condPagoPenalizacionEs,
            penalizacionFr: condPagoPenalizacionFr,
            medioEs: condPagoMedioEs,
            medioFr: condPagoMedioFr,
          }}
          onChange={(v) => {
            setCondPagoDelaiEs(v.delaiEs);
            setCondPagoDelaiFr(v.delaiFr);
            setCondPagoPenalizacionEs(v.penalizacionEs);
            setCondPagoPenalizacionFr(v.penalizacionFr);
            setCondPagoMedioEs(v.medioEs);
            setCondPagoMedioFr(v.medioFr);
          }}
        />
      </section>

      <section
        id="bloque-tc"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-tc') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Términos y condiciones</p>
          <Button size="sm" onClick={() => guardarTcMutation.mutate()} disabled={guardarTcMutation.isPending}>
            {guardarTcMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <div data-ajuste="tc-modo">
            <Select label="Modo" options={MODOS_TC} value={tcModo} onChange={(e) => setTcModo(e.target.value)} />
          </div>
          <div data-ajuste="tc-tamano">
            <Select
              label="Tamaño de letra"
              options={TAMANOS_TC}
              value={tcTamano}
              onChange={(e) => setTcTamano(e.target.value)}
            />
          </div>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Escribe <code className="bg-gray-100 px-1 rounded-sm">{'{PLAN_PAGO}'}</code> donde quieras que aparezca el plan de
          pago del presupuesto (se sustituye automáticamente por "50% al inicio, 50% al finalizar", etc. según cada caso). Puedes usar{' '}
          <code className="bg-gray-100 px-1 rounded-sm">{'{FECHA_EMISION}'}</code>,{' '}
          <code className="bg-gray-100 px-1 rounded-sm">{'{FECHA_VALIDEZ}'}</code> y{' '}
          <code className="bg-gray-100 px-1 rounded-sm">{'{DIAS_VALIDEZ}'}</code> para que las fechas coincidan con cada presupuesto.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <EditorTexto label="Español" value={tcEs} onChange={setTcEs} rows={8} />
          <EditorTexto label="Français" value={tcFr} onChange={setTcFr} rows={8} />
        </div>

        <p className="text-xs font-semibold uppercase tracking-wide text-gray-400 mt-4 mb-2 border-t border-gray-200 pt-3">
          Presupuestos orientativos — T&C específicos
        </p>
        <p className="text-xs text-gray-400 mb-3">
          Si se dejan vacíos, los presupuestos orientativos usarán los T&C generales de arriba.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <EditorTexto label="Español" value={tcEsOrientativo} onChange={setTcEsOrientativo} rows={6} />
          <EditorTexto label="Français" value={tcFrOrientativo} onChange={setTcFrOrientativo} rows={6} />
        </div>
      </section>

      <section
        id="bloque-gracias"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-gracias') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Mensaje de agradecimiento</p>
          <Button size="sm" onClick={() => guardarGraciasMutation.mutate()} disabled={guardarGraciasMutation.isPending}>
            {guardarGraciasMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">Aparece al final de presupuestos y facturas, según el idioma del documento.</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <Textarea
              label="Español"
              value={graciasEs}
              onChange={(e) => setGraciasEs(e.target.value)}
              placeholder="Gracias por confiar en Reformas Ordoñez."
            />
          </div>
          <div>
            <Textarea
              label="Français"
              value={graciasFr}
              onChange={(e) => setGraciasFr(e.target.value)}
              placeholder="Merci de votre confiance envers Reformas Ordoñez."
            />
          </div>
        </div>
      </section>

      <section
        id="bloque-catalogo-lineas"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-catalogo-lineas') }}
      >
        <CatalogoLineasSection />
      </section>

      <section
        id="bloque-fidelidad"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-fidelidad') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Descuento por fidelidad</p>
          <Button size="sm" onClick={() => guardarFidelidadMutation.mutate()} disabled={guardarFidelidadMutation.isPending}>
            {guardarFidelidadMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Se propone automáticamente al crear un presupuesto para un cliente con más de una obra registrada.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input
            label="Umbral (€)"
            data-ajuste="fidelidad-umbral"
            type="number"
            value={fidelidadUmbral}
            onChange={(e) => setFidelidadUmbral(Number(e.target.value))}
            hint="Si el presupuesto supera este importe..."
          />
          <Input
            label="Descuento (%)"
            type="number"
            value={fidelidadPorcentaje}
            onChange={(e) => setFidelidadPorcentaje(Number(e.target.value))}
            hint="...se propone este % de descuento"
          />
          <Input
            label="Descuento fijo (€)"
            type="number"
            value={fidelidadImporteFijo}
            onChange={(e) => setFidelidadImporteFijo(Number(e.target.value))}
            hint="Si no supera el umbral, este importe fijo"
          />
        </div>
      </section>

      <section
        id="bloque-resenas"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-resenas') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Recordatorio de reseña Google</p>
          <Button size="sm" onClick={() => guardarResenasMutation.mutate()} disabled={guardarResenasMutation.isPending}>
            {guardarResenasMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Cuando una factura se marca como Cobrada (trabajo acabado y pagado), se propone enviar un recordatorio de reseña
          pasados los días configurados.
        </p>
        <label className="flex items-center gap-2 text-sm text-gray-700 mb-3">
          <input type="checkbox" checked={resenaActiva} onChange={(e) => setResenaActiva(e.target.checked)} />
          Activar recordatorios de reseña
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Días de espera"
            data-ajuste="resena-dias"
            type="number"
            value={resenaDiasEspera}
            onChange={(e) => setResenaDiasEspera(Number(e.target.value))}
            hint="Días desde que la factura se marca Cobrada"
          />
          <Input
            label="Enlace a Google Reviews"
            data-ajuste="resena-enlace"
            value={resenaEnlace}
            onChange={(e) => setResenaEnlace(e.target.value)}
            placeholder="https://g.page/r/..."
          />
        </div>
      </section>

      <section
        id="bloque-referidos"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-referidos') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Programa de referidos</p>
          <Button size="sm" onClick={() => guardarReferidosMutation.mutate()} disabled={guardarReferidosMutation.isPending}>
            {guardarReferidosMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Incentivo doble: el cliente que refiere recibe un descuento en su próxima obra, y la persona referida un
          descuento de bienvenida en la suya. Estos porcentajes se usan tanto en el mensaje de invitación (banner de
          cierre de obra en Inicio) como en el descuento sugerido al crear el presupuesto del referido.
        </p>
        <label className="flex items-center gap-2 text-sm text-gray-700 mb-3">
          <input type="checkbox" checked={referidosActivo} onChange={(e) => setReferidosActivo(e.target.checked)} />
          Activar programa de referidos
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            label="Descuento al referente (%)"
            type="number"
            value={referidosDescuentoReferente}
            onChange={(e) => setReferidosDescuentoReferente(Number(e.target.value))}
            hint="Cliente que trae al referido, en su próxima obra"
          />
          <Input
            label="Descuento al referido (%)"
            type="number"
            value={referidosDescuentoReferido}
            onChange={(e) => setReferidosDescuentoReferido(Number(e.target.value))}
            hint="Cliente nuevo, descuento de bienvenida en su primera obra"
          />
        </div>
      </section>

      <section
        id="bloque-notificaciones"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-notificaciones') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Notificaciones de visitas</p>
          <Button size="sm" onClick={() => guardarNotificacionesMutation.mutate()} disabled={guardarNotificacionesMutation.isPending}>
            {guardarNotificacionesMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Cuando se agenda una visita (fecha y hora), se manda un email de confirmación con los datos de la visita a{' '}
          <span className="font-medium text-gray-600">reformasordonezeus@gmail.com</span> y a estos emails adicionales.
        </p>
        <div data-ajuste="notif-emails" className="space-y-2 mb-3">
          {emailsNotificacion.length === 0 && <p className="text-xs text-gray-400">No hay emails adicionales configurados.</p>}
          {emailsNotificacion.map((email, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                value={email}
                onChange={(e) =>
                  setEmailsNotificacion((arr) => arr.map((v, idx) => (idx === i ? e.target.value : v)))
                }
                placeholder="nombre@ejemplo.com"
                className="flex-1"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setEmailsNotificacion((arr) => arr.filter((_, idx) => idx !== i))}
              >
                Quitar
              </Button>
            </div>
          ))}
        </div>
        <Button size="sm" variant="secondary" onClick={() => setEmailsNotificacion((arr) => [...arr, ''])}>
          + Añadir email
        </Button>
      </section>

      <div
        id="bloque-catalogos-visitas"
        style={{ display: ver('bloque-catalogos-visitas') }}
      >
        <CatalogosVisitasSection />
      </div>

      <section
        id="bloque-banco"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-banco') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Sincronización bancaria</p>
          <Button size="sm" onClick={() => guardarBancoSyncMutation.mutate()} disabled={guardarBancoSyncMutation.isPending}>
            {guardarBancoSyncMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Proveedor elegido: <span className="font-medium text-gray-600">open-banking.io</span> (3 €/mes; el modo
          gratuito de Enable Banking no admite cuentas de empresa). Preparado pero sin activar. Para activarlo:
          crear la cuenta en open-banking.io, conectar allí la cuenta de Crédit Agricole Pyrénées Gascogne,
          exportar el fichero credentials.json desde su app y pegar su contenido completo como secreto
          OPENBANKING_IO_CREDENTIALS en Supabase → Edge Functions → Secrets. Después, en{' '}
          <NavLink to="/contabilidad/banco" className="text-brand underline">
            Contabilidad → Movimientos bancarios
          </NavLink>
          , pulsar "Sincronizar ahora"; a partir de ahí se descarga solo cada mañana. La autorización del banco
          se renueva cada ~90 días en la web de open-banking.io (avisan por email).
        </p>
        <div className="flex items-center gap-2 text-sm text-gray-500 mb-3">
          <span className={`w-2 h-2 rounded-full ${bancoConectado ? 'bg-brand' : 'bg-gray-300'}`} />
          {bancoConectado ? 'Conectada — sincronización diaria activa' : 'No conectada — usando importación manual OFX'}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <Input
            label="Banco / proveedor de sincronización previsto"
            value={bancoSyncProveedor}
            onChange={(e) => setBancoSyncProveedor(e.target.value)}
            placeholder="Ej. Qonto, Bridge, N26..."
          />
          <Input
            label="IBAN de la cuenta profesional"
            data-ajuste="banco-iban"
            value={bancoSyncIban}
            onChange={(e) => setBancoSyncIban(e.target.value)}
            placeholder="Cuando esté abierta la cuenta"
          />
        </div>
        <Input
          label="Notas"
          value={bancoSyncNotas}
          onChange={(e) => setBancoSyncNotas(e.target.value)}
          placeholder="Cualquier detalle a recordar sobre la futura conexión"
        />
      </section>

      <section
        id="bloque-fiscal"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-fiscal') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Fechas fiscales</p>
          <Button size="sm" onClick={guardarFechasFiscales} disabled={guardandoFiscal}>
            {guardandoFiscal ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Días y fecha exacta de los principales vencimientos fiscales — se usan al generar el calendario fiscal
          (pestaña Fiscalidad → Calendario) y aparecen también en el calendario de Inicio.
        </p>

        <div data-ajuste="bloqueo" className="mb-4 pb-4 border-b border-gray-100">
          <p className="text-xs font-semibold text-gray-700 mb-1.5">Periodo bloqueado hasta</p>
          <div className="flex flex-wrap items-center gap-2 text-sm text-gray-900">
            <Lock size={15} className="text-gray-500" />
            <b className="font-semibold">
              {fechaBloqueo
                ? new Date(`${fechaBloqueo}T00:00:00`).toLocaleDateString('es', { day: '2-digit', month: 'short', year: '2-digit' })
                : 'Sin bloquear'}
            </b>
            <span className="rounded-full px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-500">Solo lectura</span>
          </div>
          <p className="text-xs text-gray-400 mt-1">
            Se fija al declarar una CA3 o al aprobar las cuentas. Hasta esa fecha no se crea, cambia ni anula nada con efecto contable.
          </p>
        </div>

        <div data-ajuste="solde-is" className="mb-4 pb-4 border-b border-gray-100">
          <p className="text-xs font-semibold text-gray-700 mb-2">Declaración anual de sociedades (Solde IS)</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Select
              label="Mes"
              options={MESES_FISCAL}
              value={String(soldeIsMes)}
              onChange={(e) => setSoldeIsMes(Number(e.target.value))}
            />
            <Input
              label="Día"
              type="number"
              min={1}
              max={31}
              value={soldeIsDia}
              onChange={(e) => setSoldeIsDia(Number(e.target.value))}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Input
            label="TVA — día límite mensual"
            data-ajuste="tva-dia"
            type="number"
            min={1}
            max={31}
            value={tvaDeadlineDia}
            onChange={(e) => setTvaDeadlineDia(Number(e.target.value))}
          />
          <Input
            label="Acomptes IS — día límite"
            data-ajuste="acompte-is"
            type="number"
            min={1}
            max={31}
            value={acompteIsDia}
            onChange={(e) => setAcompteIsDia(Number(e.target.value))}
          />
          <Input
            label="CFE — día límite"
            data-ajuste="cfe"
            type="number"
            min={1}
            max={31}
            value={cfeDia}
            onChange={(e) => setCfeDia(Number(e.target.value))}
          />
        </div>
      </section>

      <div id="bloque-directrices" style={{ display: ver('bloque-directrices') }}>
        <DirectricesSection />
      </div>

      <section
        id="bloque-uso-ia"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-uso-ia') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Presupuesto mensual de IA</p>
          <Button size="sm" onClick={() => guardarIaPresupuestoMutation.mutate()} disabled={guardarIaPresupuestoMutation.isPending}>
            {guardarIaPresupuestoMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Tope de gasto mensual en llamadas a la IA (generación de mensajes de respuesta a
          solicitudes/seguimiento). Se usa solo para el indicador de "% usado este mes" en la ficha
          de cada solicitud — no bloquea la generación si se supera.
        </p>
        <Input
          label="Presupuesto mensual (USD)"
          data-ajuste="ia-presupuesto"
          type="number"
          min={0}
          step={0.5}
          value={iaPresupuestoMensual}
          onChange={(e) => setIaPresupuestoMensual(Number(e.target.value))}
          className="w-40"
        />
      </section>

      <section
        id="bloque-disponibilidad"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-disponibilidad') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Disponibilidad de visitas</p>
          <Button size="sm" onClick={() => guardarVisitasDesdeMutation.mutate()} disabled={guardarVisitasDesdeMutation.isPending}>
            {guardarVisitasDesdeMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          La IA nunca ofrece una visita técnica antes de esta fecha al redactar mensajes a clientes (cierres de
          temporada, vacaciones, etc.). Déjalo vacío para no aplicar ningún límite.
        </p>
        <Input
          label="No ofrecer visitas antes de"
          data-ajuste="visitas-desde"
          type="date"
          value={visitasDesde}
          onChange={(e) => setVisitasDesde(e.target.value)}
          className="w-52"
        />
      </section>

      <section
        id="bloque-lista-negra"
        className="bg-surface border border-gray-200 rounded-sm p-4"
        style={{ display: ver('bloque-lista-negra') }}
      >
        <div className="flex items-center justify-between border-b border-gray-200 pb-2 mb-3">
          <p className="text-xs font-semibold uppercase tracking-widest text-gray-400">Lista negra de emails</p>
          <Button size="sm" onClick={() => guardarListaNegraMutation.mutate()} disabled={guardarListaNegraMutation.isPending}>
            {guardarListaNegraMutation.isPending ? 'Guardando...' : 'Guardar'}
          </Button>
        </div>
        <p className="text-xs text-gray-400 mb-3">
          Al comprobar Gmail, el CRM detecta como solicitud nueva cualquier hilo donde escribiste y la otra persona
          respondió. Añade aquí emails que no son clientes (aseguradora, proveedores, gestoría, etc.) para que esas
          conversaciones se ignoren. Puedes poner un email completo (<span className="font-mono">contacto@aseguradora.com</span>)
          o un dominio entero empezando por arroba (<span className="font-mono">@aseguradora.com</span>).
        </p>
        <div data-ajuste="lista-negra" className="space-y-2 mb-3">
          {emailsExcluidos.length === 0 && <p className="text-xs text-gray-400">No hay emails excluidos configurados.</p>}
          {emailsExcluidos.map((email, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                value={email}
                onChange={(e) => setEmailsExcluidos((arr) => arr.map((v, idx) => (idx === i ? e.target.value : v)))}
                placeholder="contacto@aseguradora.com o @aseguradora.com"
                className="flex-1"
              />
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setEmailsExcluidos((arr) => arr.filter((_, idx) => idx !== i))}
              >
                Quitar
              </Button>
            </div>
          ))}
        </div>
        <Button size="sm" variant="secondary" onClick={() => setEmailsExcluidos((arr) => [...arr, ''])}>
          + Añadir email
        </Button>
      </section>
      </div>
      </div>
    </div>
  );
}
