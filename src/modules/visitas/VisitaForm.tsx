import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Star, User, MapPin, Hammer, CalendarClock, UserPlus, Camera, FileText, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { notaSistema } from '../../lib/notaSistema';
import { enfocarPrimerError } from '../../lib/enfocarError';
import { sincronizarPipelineCliente } from '../../lib/pipelineSync';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { useConfirmar } from '../../hooks/useConfirm';
import { Input } from '../../components/ui/Input';
import { TelefonoInput } from '../../components/ui/TelefonoInput';
import { Select } from '../../components/ui/Select';
import { Button } from '../../components/ui/Button';
import { EditorTexto } from '../../components/ui/EditorTexto';
import { MapsAutocomplete } from '../google/MapsAutocomplete';
import { CalendarPicker } from '../google/CalendarPicker';
import { sincronizarGoogleCalendarVisita, eliminarEventoVisita } from '../../lib/googleCalendar';
import { crearGastoKilometricoPendiente } from '../../lib/gastoKilometrico';
import { sumarMinutos, minutosEntre } from '../../lib/horas';
import { SelectorClienteInline } from '../clientes/SelectorClienteInline';
import { usePotencialesCliente } from '../clientes/usePotencialesCliente';
import {
  agruparClientes,
  dividirNombreCompleto,
  formatearTelefonoVisual,
  type Cliente,
  type ClientePotencial,
} from '../clientes/types';
import { useCatalogosVisitas } from './useCatalogosVisitas';
import { esSabado, DURACIONES_MIN, etiquetaDuracion, OTRO_HORARIO } from './horarioVisita';
import {
  avisoContactoIncompleto,
  conHoraInicio,
  conLugar,
  construirVisita,
  CONTACTOS_VISITA,
  estadoFiscal,
  validarVisita,
  VISITA_VACIA as EMPTY,
  zonaDefault,
  type DatosVisita as FormState,
  type ErroresVisita,
} from './datosVisita';
import { registrarVisita } from './registrarVisita';
import { subirFotoPrevia } from './fotosPrevias';
import { buscarClienteRepetido, type ClienteRepetido } from '../clientes/clienteRepetido';
import type { Visita, EstadoVisita, PrefillVisita, ArchivoPrevio } from './types';

function Seccion({
  numero,
  titulo,
  icono: Icono,
  children,
}: {
  numero: number;
  titulo: string;
  icono: typeof User;
  children: ReactNode;
}) {
  return (
    <section className="bg-surface border border-gray-200 rounded-sm p-4">
      <div className="flex items-center gap-2 border-b border-gray-200 pb-2.5 mb-4">
        <span className="w-6 h-6 rounded-full bg-brand text-white text-xs font-bold flex items-center justify-center shrink-0">
          {numero}
        </span>
        <Icono size={14} className="text-brand" />
        <p className="text-sm font-semibold text-gray-900">{titulo}</p>
      </div>
      {children}
    </section>
  );
}

const ESTADOS: EstadoVisita[] = ['Pendiente', 'Realizada', 'Cancelada'];

function formDesdeVisita(visita: Visita): FormState {
  return {
    nombre: visita.nombre,
    apellidos: visita.apellidos,
    telefono: visita.telefono,
    email: visita.email ?? '',
    idioma: visita.idioma ?? 'Español',
    contacto: visita.contacto ?? 'Llamada',
    referido_por: visita.referido_por ?? '',
    direccion: visita.direccion ?? '',
    direccion_extra: visita.direccion_extra ?? '',
    lat: visita.lat,
    lng: visita.lng,
    pais: visita.pais ?? 'España',
    zona: visita.zona ?? '',
    tipo: visita.tipo ?? '',
    descripcion: visita.descripcion ?? '',
    fecha_visita: visita.fecha_visita ?? '',
    hora_visita: visita.hora_visita?.slice(0, 5) ?? '12:00',
    hora_fin_visita:
      visita.hora_fin_visita?.slice(0, 5) ??
      sumarMinutos(visita.hora_visita?.slice(0, 5) ?? '12:00', 60),
    empleado: visita.empleado ?? '',
    estado: visita.estado ?? 'Pendiente',
    notas: visita.notas ?? '',
  };
}

type VisitaFormProps = {
  onClose: () => void;
  visita?: Visita | null;
  prefill?: PrefillVisita;
};

export function VisitaForm({ onClose, visita, prefill }: VisitaFormProps) {
  const { user } = useAuth();
  const toast = useToast();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const nombreUsuarioActual = (user?.user_metadata?.nombre as string) || user?.email || 'Sistema';
  const catalogos = useCatalogosVisitas();
  const [form, setForm] = useState<FormState>(() => {
    if (visita) return formDesdeVisita(visita);
    const pais = prefill?.pais ?? EMPTY.pais;
    // Un prefill con nombre (solicitud, planning...) trae el nombre completo en un único campo,
    // igual que un potencial — se divide con la misma regla que aplicarPotencial() más abajo, en
    // vez de dejar los apellidos vacíos y obligar a rellenarlos a mano.
    const { nombre: prefillNombre, apellidos: prefillApellidos } = prefill?.nombre
      ? dividirNombreCompleto(prefill.nombre)
      : { nombre: EMPTY.nombre, apellidos: EMPTY.apellidos };
    return {
      ...EMPTY,
      fecha_visita: prefill?.fecha ?? '',
      nombre: prefillNombre,
      apellidos: prefillApellidos,
      telefono: prefill?.telefono ?? EMPTY.telefono,
      email: prefill?.email ?? EMPTY.email,
      idioma: prefill?.idioma ?? EMPTY.idioma,
      contacto: prefill?.contacto ?? EMPTY.contacto,
      tipo: prefill?.tipo ?? EMPTY.tipo,
      descripcion: prefill?.descripcion ?? EMPTY.descripcion,
      direccion: prefill?.direccion ?? EMPTY.direccion,
      direccion_extra: prefill?.direccionExtra ?? EMPTY.direccion_extra,
      pais,
      zona: pais !== EMPTY.pais ? zonaDefault(pais) : EMPTY.zona,
      empleado: EMPTY.empleado,
    };
  });
  const [errors, setErrors] = useState<ErroresVisita>({});
  const raizForm = useRef<HTMLDivElement>(null);
  const [clienteRepetidor, setClienteRepetidor] = useState<ClienteRepetido | null>(null);
  // Mismo patrón que IniciarPresupuestoPage.tsx (2026-08-26, a petición de Gabriel): buscar primero
  // en vez de rellenar celdas directamente al elegir un cliente/potencial — mientras no se elige
  // nada se muestra el buscador, al elegir se muestra un recuadro (con botón "Cambiar"), y "crear
  // cliente nuevo" pasa a los campos de texto libre de siempre. Si ya viene de un prefill con
  // nombre (Solicitud/Planning) o se está editando una visita ya existente, se salta el buscador —
  // el contacto ya se conoce, no hace falta buscarlo. Elegir aquí NUNCA registra un cliente real
  // (no existe tabla `clientes` propia — ver [[project_cliente_confirmado_solo_aceptado]]): solo
  // cuenta como "confirmado" cuando se acepta un presupuesto, esta pantalla no cambia eso.
  const [estadoCliente, setEstadoCliente] = useState<'buscar' | 'manual' | 'cliente' | 'potencial'>(
    () => (visita || prefill?.nombre ? 'manual' : 'buscar'),
  );
  const [clienteElegido, setClienteElegido] = useState<Cliente | null>(null);
  const [potencialElegido, setPotencialElegido] = useState<ClientePotencial | null>(null);
  // Permite corregir a mano el nombre/apellidos/teléfono/email de un cliente o potencial ya
  // elegido sin tener que pulsar "Cambiar" (que borra la selección entera) — antes solo se podía
  // editar el campo que faltase por rellenar (petición de Gabriel 2026-09-02). Pulsar "Modificar"
  // pide confirmación primero porque el cambio se guarda de forma permanente en esta visita.
  const [editandoDatosCliente, setEditandoDatosCliente] = useState(false);
  const confirmar = useConfirmar();

  // Fotos y PDFs del estado preliminar que el cliente manda antes de la visita (WhatsApp/email) —
  // se suben a mano al bucket privado `fotos-visita` y se enlazan luego, numerados ("Imagen 1",
  // "Documento 1"...), en el email de confirmación y en la descripción del evento de Calendar
  // (2026-08-28, ampliado a PDF 2026-09-01 — antes solo se distinguía por el nombre de archivo
  // real en el enlace, imposible de leer en Calendar con varios seguidos). Mismo patrón que el
  // adjunto de GastoForm.tsx: se sube al elegir el archivo, no al guardar el formulario.
  const [fotos, setFotos] = useState<ArchivoPrevio[]>(visita?.fotos_previas ?? []);
  const [fotoUrls, setFotoUrls] = useState<Record<string, string>>({});
  const [subiendoFoto, setSubiendoFoto] = useState(false);

  useEffect(() => {
    const faltantes = fotos.filter((a) => !fotoUrls[a.path]);
    if (faltantes.length === 0) return;
    Promise.all(
      faltantes.map((a) => supabase.storage.from('fotos-visita').createSignedUrl(a.path, 3600)),
    ).then((resultados) => {
      setFotoUrls((prev) => {
        const next = { ...prev };
        resultados.forEach(({ data }, i) => {
          if (data) next[faltantes[i].path] = data.signedUrl;
        });
        return next;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fotos]);

  const handleSubirFotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setSubiendoFoto(true);
    for (const file of Array.from(files)) {
      try {
        const foto = await subirFotoPrevia(file);
        setFotos((f) => [...f, foto]);
      } catch (error) {
        toast.error((error as Error).message);
      }
    }
    setSubiendoFoto(false);
  };

  const handleRenombrarFoto = (path: string, etiqueta: string) => {
    setFotos((f) => f.map((a) => (a.path === path ? { ...a, etiqueta: etiqueta || null } : a)));
  };

  const { data: visitasParaClientes } = useQuery({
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
    enabled: !visita,
  });
  const clientesExistentes = useMemo(
    () => agruparClientes(visitasParaClientes ?? []),
    [visitasParaClientes],
  );
  const potenciales = usePotencialesCliente(clientesExistentes, !visita);

  const handleSeleccionarCliente = (cliente: Cliente) => {
    const ultima = cliente.visitas[0];
    setForm((f) => ({
      ...f,
      nombre: cliente.nombre,
      apellidos: cliente.apellidos,
      telefono: cliente.telefono,
      email: cliente.email ?? '',
      idioma: ultima?.idioma ?? f.idioma,
      direccion: ultima?.direccion ?? f.direccion,
      direccion_extra: ultima?.direccion_extra ?? f.direccion_extra,
      lat: ultima?.lat ?? f.lat,
      lng: ultima?.lng ?? f.lng,
      pais: ultima?.pais ?? f.pais,
      zona: ultima?.zona ?? f.zona,
    }));
    setClienteElegido(cliente);
    setEstadoCliente('cliente');
    setClienteRepetidor(null);
    setEditandoDatosCliente(false);
  };

  // Un "potencial" (solicitud/orientativo/visita previa sin cliente real) nunca trae apellidos —
  // ClientePotencial no tiene ese campo, siempre hay que rellenarlo a mano — y muchas veces
  // tampoco nombre real ni email — agruparPotenciales() rellena el nombre con el email (o "Sin
  // nombre") cuando no lo tiene. Por eso "datos obligatorios" aquí se refiere solo a lo que un
  // potencial SÍ podría traer completo (nombre real, teléfono, email) — si falta algo de eso se
  // avisa con un pop up en vez de abrir directamente el formulario (corrección de Gabriel
  // 2026-09-01: el primer intento abría siempre el formulario completo, que no le parecía
  // intuitivo); si está completo se muestra el recuadro resumen de siempre, igual que al elegir un
  // cliente real.
  const datosPotencialCompletos = (potencial: ClientePotencial) => {
    const nombreReal = !!potencial.nombre && potencial.nombre !== potencial.email && potencial.nombre !== 'Sin nombre';
    return nombreReal && !!potencial.telefono && !!potencial.email;
  };

  const aplicarPotencial = (potencial: ClientePotencial) => {
    const nombreReal = potencial.nombre && potencial.nombre !== potencial.email && potencial.nombre !== 'Sin nombre';
    const { nombre, apellidos } = nombreReal
      ? dividirNombreCompleto(potencial.nombre)
      : { nombre: '', apellidos: '' };
    setForm((f) => ({
      ...f,
      nombre,
      apellidos,
      telefono: potencial.telefono,
      email: potencial.email ?? f.email,
      idioma: potencial.idioma === 'Français' ? 'Français' : f.idioma,
      contacto: potencial.origen === 'solicitud' ? 'Formulario' : f.contacto,
    }));
    setClienteElegido(null);
    setClienteRepetidor(null);
    setEditandoDatosCliente(false);
  };

  const handleSeleccionarPotencial = async (potencial: ClientePotencial) => {
    if (datosPotencialCompletos(potencial)) {
      aplicarPotencial(potencial);
      setPotencialElegido(potencial);
      setEstadoCliente('potencial');
      return;
    }
    const completar = await confirmar({
      titulo: 'Faltan datos por rellenar',
      mensaje: `A "${potencial.nombre || potencial.telefono || potencial.email}" le faltan datos obligatorios (nombre, teléfono o email) para poder guardar la visita. ¿Completar los datos a mano?`,
      textoConfirmar: 'Completar datos',
      textoCancelar: 'Cancelar',
      peligroso: false,
    });
    if (!completar) return;
    aplicarPotencial(potencial);
    setEstadoCliente('manual');
  };

  const handleCambiarCliente = () => {
    setClienteElegido(null);
    setPotencialElegido(null);
    setClienteRepetidor(null);
    setEstadoCliente('buscar');
    setEditandoDatosCliente(false);
    setForm((f) => ({ ...f, nombre: '', apellidos: '', telefono: '', email: '' }));
  };

  const handleCrearNuevo = () => {
    setClienteElegido(null);
    setPotencialElegido(null);
    setEstadoCliente('manual');
    setEditandoDatosCliente(false);
  };

  const handleEditarDatosCliente = async () => {
    const continuar = await confirmar({
      titulo: 'Modificar datos de contacto',
      mensaje:
        'Vas a corregir el nombre, teléfono o email de este cliente. El cambio se guardará de forma permanente en esta visita. ¿Quieres continuar?',
      textoConfirmar: 'Modificar',
      textoCancelar: 'Cancelar',
      peligroso: false,
    });
    if (continuar) setEditandoDatosCliente(true);
  };

  // Desde hoy incluido — el "+1" original (commit inicial) impedía registrar una visita acordada
  // para el mismo día (caso real de Gabriel, 2026-09-25: visita cerrada por WhatsApp para hoy a las 12:30).
  const fechaMinima = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const horasDisponibles = esSabado(form.fecha_visita)
    ? catalogos.horasSabado
    : catalogos.horasHabituales;

  const cambiarHoraInicio = (nuevaHora: string) => setForm((f) => conHoraInicio(f, nuevaHora));

  const duracionActual = minutosEntre(form.hora_visita, form.hora_fin_visita);
  const opcionesDuracion = DURACIONES_MIN.includes(duracionActual)
    ? DURACIONES_MIN
    : [...DURACIONES_MIN, duracionActual].sort((a, b) => a - b);

  const handlePaisChange = (pais: string) => {
    setForm((f) => ({ ...f, pais, zona: zonaDefault(pais) }));
  };

  const verificarClienteRepetidor = async () => {
    if (visita) return;
    try {
      setClienteRepetidor(await buscarClienteRepetido(form.telefono, form.email));
    } catch (error) {
      toast.error((error as Error).message);
    }
  };

  const validar = (): boolean => {
    const nuevosErrores = validarVisita(form);
    setErrors(nuevosErrores);
    const valido = Object.keys(nuevosErrores).length === 0;
    // Al fallar, la vista va directa al primer campo en rojo (puede estar fuera de pantalla).
    if (!valido) enfocarPrimerError(raizForm.current);
    return valido;
  };

  const crearMutation = useMutation({
    mutationFn: () =>
      registrarVisita({
        nueva: construirVisita(form, fotos, prefill?.proyectoId ?? null),
        autor: nombreUsuarioActual,
        solicitudId: prefill?.solicitudId,
      }),
    onSuccess: ({ visita: creada, avisos }) => {
      avisos.forEach((aviso) => toast.warning(aviso));
      queryClient.invalidateQueries({ queryKey: ['solicitudes'] });
      if (creada.estado === 'Realizada') queryClient.invalidateQueries({ queryKey: ['gastos'] });
      queryClient.invalidateQueries({ queryKey: ['visitas'] });
      toast.success('Visita registrada correctamente');
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const editarMutation = useMutation({
    mutationFn: async () => {
      if (!visita) throw new Error('Visita no encontrada');
      const { error } = await supabase
        .from('visitas')
        .update({
          ...form,
          email: form.email || null,
          referido_por: form.referido_por || null,
          direccion_extra: form.direccion_extra || null,
          descripcion: form.descripcion || null,
          notas: form.notas || null,
          fotos_previas: fotos,
        })
        .eq('id', visita.id);
      if (error) throw error;
    },
    onSuccess: async () => {
      if (visita && form.estado === 'Cancelada') {
        // Cancelada desde el formulario: se borra el evento en vez de sincronizarlo (antes quedaba en
        // gris en Calendar, y editar una visita ya cancelada creaba un evento nuevo y mandaba al
        // equipo el email de "visita agendada" — auditoría 2026-10-01).
        if (visita.google_event_id) {
          try {
            await eliminarEventoVisita(visita.google_event_id);
            const { error: errorLimpiar } = await supabase.from('visitas').update({ google_event_id: null }).eq('id', visita.id);
            if (errorLimpiar) toast.warning(`Evento borrado, pero no se pudo limpiar su ID: ${errorLimpiar.message}`);
          } catch (error) {
            toast.warning(`No se pudo borrar el evento de Google Calendar: ${(error as Error).message}`);
          }
        }
      } else if (visita) {
        // sincronizarGoogleCalendarVisita decide crear o actualizar según googleEventId (auditoría de
        // Visitas 2026-08-18). Email al equipo solo la primera vez que se crea el evento.
        (
          await sincronizarGoogleCalendarVisita({
            visitaId: visita.id,
            googleEventId: visita.google_event_id,
            visita: { ...visita, ...form, fotos_previas: fotos },
            notificar: !visita.google_event_id,
          })
        ).forEach((aviso) => toast.warning(aviso));
      }
      if (visita) {
        const cambioEstado = visita.estado !== form.estado ? ` (estado: ${visita.estado ?? '—'} → ${form.estado})` : '';
        try {
          await notaSistema(visita.id, `Visita modificada por ${nombreUsuarioActual}${cambioEstado}`);
        } catch (error) {
          toast.warning(`Visita actualizada, pero no se pudo anotar en el historial: ${(error as Error).message}`);
        }
      }
      if (visita && visita.estado !== 'Realizada' && form.estado === 'Realizada') {
        try {
          await crearGastoKilometricoPendiente({ ...visita, ...form });
          queryClient.invalidateQueries({ queryKey: ['gastos'] });
        } catch (error) {
          toast.warning(`No se pudo generar el gasto de kilometraje: ${(error as Error).message}`);
        }
      }
      await sincronizarPipelineCliente(form.telefono);
      queryClient.invalidateQueries({ queryKey: ['visitas'] });
      toast.success('Visita actualizada correctamente');
      onClose();
    },
    onError: (error) => toast.error(error.message),
  });

  const guardando = crearMutation.isPending || editarMutation.isPending;

  const handleGuardar = async () => {
    if (!validar()) return;
    // Falta uno de los dos (ambos a la vez ya lo bloquea validar()) — se avisa de la consecuencia
    // real en vez de dejarlo pasar en silencio, para que sea una decisión consciente de quien
    // guarda la visita, no un descuido.
    const incompleto = avisoContactoIncompleto(form);
    if (incompleto) {
      const continuar = await confirmar({
        ...incompleto,
        textoConfirmar: 'Guardar igualmente',
        textoCancelar: 'Cancelar',
        peligroso: false,
      });
      if (!continuar) return;
    }
    if (visita) editarMutation.mutate();
    else crearMutation.mutate();
  };

  return (
    <div ref={raizForm} className="max-w-3xl mx-auto animate-[scale-in_180ms_ease-out]">
      <div className="flex items-center justify-between gap-2 flex-wrap mb-5">
        <button
          onClick={onClose}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft size={15} />
          Volver a visitas
        </button>
        <Button onClick={handleGuardar} disabled={guardando}>
          {guardando ? 'Guardando...' : 'Guardar'}
        </Button>
      </div>

      <h1 className="text-xl font-bold text-gray-900 mb-1">
        {visita ? 'Editar visita' : 'Nueva visita técnica'}
      </h1>
      <p className="text-sm text-gray-500 mb-6">
        {visita
          ? 'Modifica los datos de la visita.'
          : 'Registra los datos del cliente y programa la visita técnica.'}
      </p>

      <div className="flex flex-col gap-4">
        <Seccion numero={1} titulo="Cliente" icono={User}>
          {estadoCliente === 'buscar' && (
            <div>
              <SelectorClienteInline
                clientes={clientesExistentes}
                potenciales={potenciales}
                onSeleccionarCliente={handleSeleccionarCliente}
                onSeleccionarPotencial={handleSeleccionarPotencial}
                onCrearNuevo={handleCrearNuevo}
                placeholder="Buscar cliente o potencial por nombre o teléfono..."
              />
              <button
                type="button"
                onClick={handleCrearNuevo}
                className="text-xs text-brand hover:underline mt-1.5 flex items-center gap-1"
              >
                <UserPlus size={12} />
                O crea un cliente nuevo directamente
              </button>
            </div>
          )}

          {estadoCliente === 'cliente' && clienteElegido && (
            <div className="border border-gray-200 rounded-sm px-3 py-2.5 bg-brand-light">
              <div className="flex items-center justify-between gap-2">
                {editandoDatosCliente ? (
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Editando datos de contacto
                  </p>
                ) : (
                  <div>
                    <p className="text-sm font-medium text-gray-900">
                      {form.nombre} {form.apellidos}
                    </p>
                    <p className="text-xs text-gray-500">{formatearTelefonoVisual(form.telefono)}</p>
                  </div>
                )}
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={editandoDatosCliente ? () => setEditandoDatosCliente(false) : handleEditarDatosCliente}
                    className="text-xs text-gray-500 hover:text-brand"
                  >
                    {editandoDatosCliente ? 'Listo' : 'Modificar'}
                  </button>
                  <button type="button" onClick={handleCambiarCliente} className="text-xs text-gray-500 hover:text-red-600">
                    Cambiar
                  </button>
                </div>
              </div>
              {editandoDatosCliente && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                  <Input
                    label="Nombre"
                    required
                    value={form.nombre}
                    error={errors.nombre}
                    onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
                  />
                  <Input
                    label="Apellidos"
                    required
                    value={form.apellidos}
                    error={errors.apellidos}
                    onChange={(e) => setForm((f) => ({ ...f, apellidos: e.target.value }))}
                  />
                  <TelefonoInput
                    value={form.telefono}
                    error={errors.telefono}
                    onChange={(telefono) => setForm((f) => ({ ...f, telefono }))}
                  />
                  <Input
                    label="Email"
                    type="email"
                    value={form.email}
                    error={errors.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  />
                </div>
              )}
            </div>
          )}

          {estadoCliente === 'potencial' && potencialElegido && (
            <div className="border border-amber-200 rounded-sm px-3 py-2.5 bg-amber-50">
              <div className="flex items-center justify-between gap-2">
                {editandoDatosCliente ? (
                  <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                    Editando datos de contacto
                  </p>
                ) : (
                  <div>
                    <p className="text-sm font-medium text-gray-900">{`${form.nombre} ${form.apellidos}`.trim()}</p>
                    <p className="text-xs text-amber-700">{formatearTelefonoVisual(form.telefono)} · {form.email}</p>
                  </div>
                )}
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={editandoDatosCliente ? () => setEditandoDatosCliente(false) : handleEditarDatosCliente}
                    className="text-xs text-gray-500 hover:text-brand"
                  >
                    {editandoDatosCliente ? 'Listo' : 'Modificar'}
                  </button>
                  <button type="button" onClick={handleCambiarCliente} className="text-xs text-gray-500 hover:text-red-600">
                    Cambiar
                  </button>
                </div>
              </div>
              {editandoDatosCliente ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
                  <Input
                    label="Nombre"
                    required
                    value={form.nombre}
                    error={errors.nombre}
                    onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
                  />
                  <Input
                    label="Apellidos"
                    required
                    value={form.apellidos}
                    error={errors.apellidos}
                    onChange={(e) => setForm((f) => ({ ...f, apellidos: e.target.value }))}
                  />
                  <TelefonoInput
                    value={form.telefono}
                    error={errors.telefono}
                    onChange={(telefono) => setForm((f) => ({ ...f, telefono }))}
                  />
                  <Input
                    label="Email"
                    type="email"
                    value={form.email}
                    error={errors.email}
                    onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  />
                </div>
              ) : (
                !form.apellidos && (
                  // La división automática de nombre/apellidos (dividirNombreCompleto) no siempre
                  // encuentra apellidos (nombre de una sola palabra) — se pide aquí mismo, sin
                  // necesidad de pasar por "Modificar" ni por su confirmación, porque no se está
                  // sobrescribiendo ningún dato ya correcto, solo completando uno que falta.
                  <div className="mt-2">
                    <Input
                      label="Apellidos"
                      required
                      value={form.apellidos}
                      error={errors.apellidos}
                      onChange={(e) => setForm((f) => ({ ...f, apellidos: e.target.value }))}
                    />
                  </div>
                )
              )}
            </div>
          )}

          {(estadoCliente === 'manual' || !!visita) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {!visita && (
                <button
                  type="button"
                  onClick={handleCambiarCliente}
                  className="sm:col-span-2 text-xs text-gray-500 hover:text-brand text-left -mb-1"
                >
                  ← Buscar cliente o potencial en vez de escribir a mano
                </button>
              )}
              <Input
                label="Nombre"
                required
                value={form.nombre}
                error={errors.nombre}
                onChange={(e) => setForm((f) => ({ ...f, nombre: e.target.value }))}
              />
              <Input
                label="Apellidos"
                required
                value={form.apellidos}
                error={errors.apellidos}
                onChange={(e) => setForm((f) => ({ ...f, apellidos: e.target.value }))}
              />
              <TelefonoInput
                value={form.telefono}
                error={errors.telefono}
                onChange={(telefono) => setForm((f) => ({ ...f, telefono }))}
                onBlur={verificarClienteRepetidor}
              />
              <Input
                label="Email"
                type="email"
                value={form.email}
                error={errors.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                onBlur={verificarClienteRepetidor}
              />
              {clienteRepetidor && (
                <div className="sm:col-span-2 bg-brand-light border border-gray-200 rounded-sm px-3 py-2 flex items-center gap-2 text-xs text-brand">
                  <Star size={14} className="shrink-0" />
                  <span>
                    Cliente conocido — {clienteRepetidor.nombre} ya tiene{' '}
                    {clienteRepetidor.totalObras} obra(s) registrada(s). Podrás aplicar un descuento
                    de fidelidad al crear su presupuesto.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate(`/clientes/${encodeURIComponent(clienteRepetidor.id)}`);
                    }}
                    className="ml-auto font-semibold underline hover:no-underline shrink-0"
                  >
                    Ver ficha existente
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3">
            <Select
              label="Idioma"
              options={[
                { value: 'Español', label: 'Español' },
                { value: 'Français', label: 'Français' },
              ]}
              value={form.idioma}
              onChange={(e) => setForm((f) => ({ ...f, idioma: e.target.value }))}
            />
            <Select
              label="Cómo nos contactó"
              options={CONTACTOS_VISITA.map((v) => ({
                value: v,
                label: v,
              }))}
              value={form.contacto}
              onChange={(e) => setForm((f) => ({ ...f, contacto: e.target.value }))}
            />
            {form.contacto === 'Recomendación' && (
              <div className="sm:col-span-2">
                <Input
                  label="¿Quién le recomendó?"
                  placeholder="Nombre del cliente que le recomendó"
                  value={form.referido_por}
                  onChange={(e) => setForm((f) => ({ ...f, referido_por: e.target.value }))}
                />
              </div>
            )}
          </div>
        </Seccion>

        <Seccion numero={2} titulo="Dirección de la obra" icono={MapPin}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <MapsAutocomplete
                label="Dirección completa"
                value={form.direccion}
                error={errors.direccion}
                // Al teclear se descartan las coordenadas del lugar elegido antes: si no, una dirección
                // reescrita a mano conservaba lat/lng del sitio anterior y el kilometraje salía mal
                // (auditoría 2026-10-01). Al elegir un lugar, onSelect las vuelve a poner.
                onChange={(direccion) => setForm((f) => ({ ...f, direccion, lat: null, lng: null }))}
                onSelect={(lugar) => setForm((f) => conLugar(f, lugar, catalogos))}
              />
            </div>
            <div className="sm:col-span-2">
              <Input
                label="Piso / puerta / referencia (opcional)"
                hint="Ej.: 2º piso, puerta B — étage 4, porte gauche"
                value={form.direccion_extra}
                onChange={(e) => setForm((f) => ({ ...f, direccion_extra: e.target.value }))}
              />
            </div>
            <Select
              label="País"
              required
              options={[
                { value: 'España', label: 'España' },
                { value: 'Francia', label: 'Francia' },
              ]}
              value={form.pais}
              onChange={(e) => handlePaisChange(e.target.value)}
            />
            <Select
              label="Zona"
              options={(form.pais === 'España' ? catalogos.zonasEs : catalogos.zonasFr).map(
                (v) => ({ value: v, label: v }),
              )}
              value={form.zona}
              onChange={(e) => setForm((f) => ({ ...f, zona: e.target.value }))}
            />
            <div className="sm:col-span-2">
              <p className="text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-sm px-2.5 py-1.5">
                {estadoFiscal(form.pais)}
              </p>
            </div>
          </div>
        </Seccion>

        <Seccion numero={3} titulo="Tipo de trabajo" icono={Hammer}>
          <div className="space-y-3">
            <Select
              label="Tipo de reforma"
              required
              options={[{ value: '', label: '— Seleccionar —' }, ...catalogos.tiposReforma.map((v) => ({ value: v, label: v }))]}
              value={form.tipo}
              error={errors.tipo}
              onChange={(e) => setForm((f) => ({ ...f, tipo: e.target.value }))}
            />
            <div>
              <EditorTexto
                label="Descripción del trabajo"
                idioma={form.idioma === 'Français' ? 'fr' : 'es'}
                rows={4}
                value={form.descripcion}
                onChange={(valor) => setForm((f) => ({ ...f, descripcion: valor }))}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
                Fotos y PDFs previos del cliente (opcional)
              </label>
              <p className="text-xs text-gray-400 mb-1.5">
                Ponle un nombre a cada uno (ej. "Estado del baño", "Planos de la reforma") — así aparece en el
                email al equipo y en Google Calendar en vez de "Imagen 1"/"Documento 1".
              </p>
              <div className="flex flex-wrap gap-2">
                {(() => {
                  let numImagen = 0;
                  let numDocumento = 0;
                  return fotos.map((a) => {
                    const esPdf = a.path.toLowerCase().endsWith('.pdf');
                    const etiquetaDefecto = esPdf ? `Documento ${++numDocumento}` : `Imagen ${++numImagen}`;
                    return (
                      <div key={a.path} className="relative w-20 shrink-0">
                        {esPdf ? (
                          <a
                            href={fotoUrls[a.path] ?? undefined}
                            target="_blank"
                            rel="noreferrer"
                            className="w-20 h-16 flex flex-col items-center justify-center gap-0.5 rounded-sm border border-gray-200 bg-gray-50 text-gray-500 hover:border-brand hover:text-brand"
                          >
                            <FileText size={20} />
                            <span className="text-[9px]">PDF</span>
                          </a>
                        ) : fotoUrls[a.path] ? (
                          <img
                            src={fotoUrls[a.path]}
                            alt={a.etiqueta ?? etiquetaDefecto}
                            className="w-20 h-16 object-cover rounded-sm border border-gray-200"
                          />
                        ) : (
                          <div className="w-20 h-16 rounded-sm border border-gray-200 bg-gray-50 animate-pulse" />
                        )}
                        <input
                          value={a.etiqueta ?? ''}
                          placeholder={etiquetaDefecto}
                          onChange={(e) => handleRenombrarFoto(a.path, e.target.value)}
                          className="w-20 mt-0.5 text-[9px] text-center border border-gray-200 rounded-sm px-0.5 py-0.5 focus:border-brand focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setFotos((f) => f.filter((x) => x.path !== a.path))}
                          className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-white border border-gray-300 text-gray-500 hover:text-red-600 flex items-center justify-center"
                          title="Quitar"
                        >
                          <X size={10} />
                        </button>
                      </div>
                    );
                  });
                })()}
                <label
                  className={`w-20 h-16 shrink-0 flex flex-col items-center justify-center gap-0.5 border border-dashed rounded-sm cursor-pointer text-gray-400 hover:border-brand hover:text-brand ${subiendoFoto ? 'opacity-50' : ''}`}
                >
                  <Camera size={16} />
                  <span className="text-[10px]">{subiendoFoto ? '...' : 'Añadir'}</span>
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    multiple
                    disabled={subiendoFoto}
                    onChange={(e) => {
                      handleSubirFotos(e.target.files);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>
        </Seccion>

        <Seccion numero={4} titulo="Visita técnica" icono={CalendarClock}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <CalendarPicker
                label="Fecha"
                value={form.fecha_visita}
                error={errors.fecha_visita}
                min={fechaMinima}
                onChange={(fecha_visita) => setForm((f) => ({ ...f, fecha_visita }))}
              />
            </div>
            <div>
              <Select
                label="Hora"
                options={[
                  ...horasDisponibles.map((h) => ({ value: h, label: h })),
                  { value: OTRO_HORARIO, label: 'Otro horario…' },
                ]}
                value={
                  horasDisponibles.includes(form.hora_visita) ? form.hora_visita : OTRO_HORARIO
                }
                onChange={(e) =>
                  cambiarHoraInicio(e.target.value === OTRO_HORARIO ? '' : e.target.value)
                }
              />
              {!horasDisponibles.includes(form.hora_visita) && (
                <Input
                  type="time"
                  value={form.hora_visita}
                  onChange={(e) => cambiarHoraInicio(e.target.value)}
                  className="mt-1.5"
                />
              )}
            </div>
            <Select
              label="Duración"
              options={opcionesDuracion.map((min) => ({
                value: String(min),
                label: etiquetaDuracion(min),
              }))}
              value={String(duracionActual)}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  hora_fin_visita: sumarMinutos(f.hora_visita, Number(e.target.value)),
                }))
              }
            />
            <Select
              label="Empleado asignado"
              required
              options={[
                { value: '', label: '— Seleccionar —' },
                ...catalogos.empleados.map((v) => ({ value: v, label: v })),
              ]}
              value={form.empleado}
              error={errors.empleado}
              onChange={(e) => setForm((f) => ({ ...f, empleado: e.target.value }))}
            />
            {(visita || !prefill?.solicitudId) && (
              <Select
                label="Estado"
                // Al crear: Pendiente o Realizada (visitas apuntadas a posteriori, p. ej. las de Ricardo).
                options={(visita ? ESTADOS : ESTADOS.filter((v) => v !== 'Cancelada')).map((v) => ({ value: v, label: v }))}
                value={form.estado}
                onChange={(e) => setForm((f) => ({ ...f, estado: e.target.value as EstadoVisita }))}
              />
            )}
            <div className="sm:col-span-2">
              <EditorTexto
                label="Notas internas"
                idioma="es"
                rows={3}
                value={form.notas}
                onChange={(valor) => setForm((f) => ({ ...f, notas: valor }))}
              />
              <p className="text-xs text-gray-400 mt-1">Estas notas también salen en el email de aviso al equipo.</p>
            </div>
          </div>
        </Seccion>
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap mt-5">
        <button
          onClick={onClose}
          className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-800"
        >
          <ArrowLeft size={15} />
          Volver a visitas
        </button>
        <Button onClick={handleGuardar} disabled={guardando}>
          {guardando ? 'Guardando...' : 'Guardar'}
        </Button>
      </div>
    </div>
  );
}
