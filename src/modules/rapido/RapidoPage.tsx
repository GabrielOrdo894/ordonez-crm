import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  CalendarPlus,
  Car,
  ChevronRight,
  FileText,
  Images,
  Plus,
  LayoutDashboard,
  Receipt,
  type LucideIcon,
} from 'lucide-react';
import { marcarCrmCompletoEnMovil } from '../../lib/crmCompletoMovil';
import { hoyLocalIso } from '../../lib/fechas';
import { useConfirmar } from '../../hooks/useConfirm';
import { useToast } from '../../hooks/useToast';
import { enfocarPrimerError } from '../../lib/enfocarError';
import { formatearTelefonoVisual } from '../clientes/types';
import { SeccionFotosObra, SeccionTicket } from './seccionesMedia';
import { SeccionKilometraje, SeccionLegal, SeccionVisitas } from './secciones';
import { AvisoCola } from './AvisoCola';
import { AjusteHuella } from './AjusteHuella';
import { textoCopia } from './copiaLocal';
import {
  claveClienteDeVisita,
  useClientesMovil,
  usePresupuestosMovil,
  useVisitasConCopia,
} from './datosMovil';
import { FichaClienteMovil, ListaClientesMovil, Avatar } from './ClientesMovil';
import { accionesContacto, retraso } from './movil';
import { CrearPresupuestoMovil, type PasoCreador } from './CrearPresupuestoMovil';
import { CrearVisitaMovil } from './CrearVisitaMovil';
import {
  erroresDePaso,
  visitaDeCliente,
  type BorradorVisita,
  type PasoVisita,
} from './borradorVisita';
import { clienteDePresupuesto, type FiltroPresupuesto } from './listaPresupuestos';
import { ListaPresupuestosMovil } from './PresupuestosMovil';
import { PresupuestoMovilDetalle } from './PresupuestoMovilDetalle';
import { borradorNuevo, validarBorrador, type BorradorMovil } from './presupuestoMovil';
import {
  BarraFlotante,
  FilaDeslizable,
  HojaInferior,
  Pila,
  TituloVista,
  type SeccionMovil,
} from './ui';

// App móvil del CRM (/rapido). Es la que abre la app instalada (start_url del manifest) y la pantalla
// principal en el teléfono; vive fuera de AppLayout. Rediseño 2026-12-13 con la propuesta 8 «Una mano»
// que eligió Gabriel: todo en la mitad de abajo, el contenido se apila desde abajo y una barra flotante
// cambia de sección (Hoy · Clientes · Presupuestos, también deslizando sobre ella); «+» crea una visita o
// un presupuesto (2026-12-22). Las acciones rápidas de
// siempre (kilometraje, ticket, fotos de obra, visitas, datos legales) se abren en una hoja inferior y
// siguen enlazándose con ?accion=km|visitas|legal|ticket|fotos (accesos directos del manifest).
// Estado en la URL: ?sec= (sección), ?cliente= y ?presupuesto= (abiertos, con historial para el «atrás» del
// móvil; el presupuesto va por encima del cliente).

type Accion = 'legal' | 'km' | 'visitas' | 'ticket' | 'fotos' | 'menu';

const ACCIONES: {
  id: Exclude<Accion, 'menu'>;
  titulo: string;
  corto: string;
  icono: LucideIcon;
}[] = [
  { id: 'ticket', titulo: 'Foto de ticket', corto: 'Ticket', icono: Receipt },
  { id: 'km', titulo: 'Registrar kilometraje', corto: 'Km', icono: Car },
  { id: 'fotos', titulo: 'Fotos de obra', corto: 'Fotos', icono: Images },
  { id: 'visitas', titulo: 'Visitas pendientes', corto: 'Visitas', icono: CalendarDays },
  { id: 'legal', titulo: 'Datos legales', corto: 'Legal', icono: FileText },
];

function esAccion(v: string | null): v is Accion {
  return (
    v === 'legal' ||
    v === 'km' ||
    v === 'visitas' ||
    v === 'ticket' ||
    v === 'fotos' ||
    v === 'menu'
  );
}

function esSeccion(v: string | null): v is SeccionMovil {
  return v === 'hoy' || v === 'clientes' || v === 'presupuestos' || v === 'crear' || v === 'visita';
}

const CLAVE_BORRADOR = 'rapido_borrador_presupuesto';

function leerBorrador(): { borrador: BorradorMovil | null; paso: PasoCreador } {
  try {
    const guardado = localStorage.getItem(CLAVE_BORRADOR);
    if (!guardado) return { borrador: null, paso: 1 };
    const d = JSON.parse(guardado) as { borrador: BorradorMovil; paso: PasoCreador };
    return { borrador: d.borrador, paso: d.borrador ? d.paso : 1 };
  } catch {
    return { borrador: null, paso: 1 };
  }
}

const CLAVE_BORRADOR_VISITA = 'rapido_borrador_visita';

function leerBorradorVisita(): { borrador: BorradorVisita | null; paso: PasoVisita } {
  try {
    const guardado = localStorage.getItem(CLAVE_BORRADOR_VISITA);
    if (!guardado) return { borrador: null, paso: 1 };
    return JSON.parse(guardado) as { borrador: BorradorVisita; paso: PasoVisita };
  } catch {
    return { borrador: null, paso: 1 };
  }
}

export default function RapidoPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const confirmar = useConfirmar();
  const accionParam = params.get('accion');
  const accion: Accion | null = esAccion(accionParam) ? accionParam : null;
  const secParam = params.get('sec');
  const seccion: SeccionMovil = esSeccion(secParam) ? secParam : 'hoy';
  const clienteId = params.get('cliente');
  const { clientes, cargado, copiaDe } = useClientesMovil();
  const cliente = useMemo(
    () => (clienteId ? (clientes.find((c) => c.id === clienteId) ?? null) : null),
    [clientes, clienteId],
  );

  const presupuestoId = params.get('presupuesto');
  const presupuestos = usePresupuestosMovil();
  const presupuesto = presupuestoId
    ? (presupuestos.presupuestos.find((p) => p.id === presupuestoId) ?? null)
    : null;
  const clienteDelPresupuesto = useMemo(
    () => (presupuesto ? clienteDePresupuesto(presupuesto, clientes) : null),
    [presupuesto, clientes],
  );
  // Se conservan al abrir un presupuesto y volver.
  const [busqueda, setBusqueda] = useState('');
  const [filtro, setFiltro] = useState<FiltroPresupuesto>('Todos');
  const [ficha, setFicha] = useState<{ cliente: string; pagina: number } | null>(null);
  const [nuevoAbierto, setNuevoAbierto] = useState(false);

  const inicialVisita = useMemo(leerBorradorVisita, []);
  const [visita, setVisita] = useState<BorradorVisita | null>(inicialVisita.borrador);
  const [pasoVisita, setPasoVisita] = useState<PasoVisita>(inicialVisita.paso);
  const [intentoVisita, setIntentoVisita] = useState(false);
  const irPasoVisita = (p: PasoVisita) => {
    setPasoVisita(p);
    setIntentoVisita(false);
  };
  useEffect(() => {
    try {
      if (visita)
        localStorage.setItem(
          CLAVE_BORRADOR_VISITA,
          JSON.stringify({ borrador: visita, paso: pasoVisita }),
        );
      else localStorage.removeItem(CLAVE_BORRADOR_VISITA);
    } catch {
      // sin almacenamiento: el borrador vive solo mientras la app esté abierta
    }
  }, [visita, pasoVisita]);

  // Borrador del creador: sobrevive a cambiar de sección y a cerrar la app (se guarda en el móvil).
  const inicial = useMemo(leerBorrador, []);
  const [borrador, setBorrador] = useState<BorradorMovil | null>(inicial.borrador);
  const [paso, setPaso] = useState<PasoCreador>(inicial.paso);
  useEffect(() => {
    try {
      if (borrador) localStorage.setItem(CLAVE_BORRADOR, JSON.stringify({ borrador, paso }));
      else localStorage.removeItem(CLAVE_BORRADOR);
    } catch {
      // sin almacenamiento: el borrador vive solo mientras la app esté abierta
    }
  }, [borrador, paso]);

  // Al entrar aquí se borra la marca de "CRM completo": la próxima vez que se abra "/" en el móvil
  // vuelve a esta pantalla (ver InicioSegunDispositivo en App.tsx).
  useEffect(() => {
    marcarCrmCompletoEnMovil(false);
  }, []);

  const cambiarParams = (cambios: Record<string, string | null>, reemplazar: boolean) => {
    const siguiente = new URLSearchParams(params);
    for (const [k, v] of Object.entries(cambios)) {
      if (v === null) siguiente.delete(k);
      else siguiente.set(k, v);
    }
    setParams(siguiente, { replace: reemplazar });
  };

  const abrirAccion = (a: Accion | null) => cambiarParams({ accion: a }, true);
  const irSeccion = (s: SeccionMovil) =>
    cambiarParams(
      { sec: s === 'hoy' ? null : s, cliente: null, presupuesto: null, accion: null },
      true,
    );
  /** Los creadores se apilan en el historial: «Atrás» devuelve a donde se estaba. */
  const abrirCreador = (s: 'crear' | 'visita') => {
    setNuevoAbierto(false);
    cambiarParams({ sec: s, cliente: null, presupuesto: null, accion: null }, false);
  };
  const abrirCliente = (id: string) =>
    cambiarParams({ cliente: id, presupuesto: null, accion: null }, false);
  const abrirPresupuesto = (id: string) => cambiarParams({ presupuesto: id, accion: null }, false);

  const enCreador = seccion === 'crear' || seccion === 'visita';
  const enDetalle = !!presupuestoId || !!clienteId;
  const volver = () => {
    if (!enDetalle && seccion === 'crear' && paso > 1) {
      setPaso((paso - 1) as PasoCreador);
      return;
    }
    if (!enDetalle && seccion === 'visita' && visita && pasoVisita > 1) {
      irPasoVisita((pasoVisita - 1) as PasoVisita);
      return;
    }
    // Con historial propio se vuelve atrás (igual que el gesto del móvil); si se entró directo, se cierra.
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (idx > 0) navigate(-1);
    else if (presupuestoId) cambiarParams({ presupuesto: null }, true);
    else if (clienteId) cambiarParams({ cliente: null }, true);
    else irSeccion('hoy');
  };

  const crearPara = (id: string) => {
    const c = clientes.find((x) => x.id === id);
    if (!c) return;
    setBorrador(borradorNuevo(c));
    setPaso(2);
    abrirCreador('crear');
  };

  const visitarA = async (id: string) => {
    const c = clientes.find((x) => x.id === id);
    if (!c) return;
    if (visita) {
      const si = await confirmar({
        titulo: 'Tienes una visita a medias',
        mensaje: `Hay una visita sin guardar${visita.datos.nombre ? ` de ${visita.datos.nombre} ${visita.datos.apellidos}`.trimEnd() : ''}. Si empiezas otra, se pierde. ¿Empezar otra?`,
        textoConfirmar: 'Empezar otra',
        textoCancelar: 'Cancelar',
      });
      if (!si) return;
    }
    const nueva = visitaDeCliente(c);
    setVisita(nueva);
    irPasoVisita(Object.keys(erroresDePaso(nueva, 1)).length || !c.telefono || !c.email ? 1 : 2);
    abrirCreador('visita');
  };

  const irAlCrmCompleto = () => {
    marcarCrmCompletoEnMovil(true);
    navigate('/');
  };

  // Al cambiar de vista, el scroll se coloca abajo: ahí empieza el contenido en esta propuesta. Un
  // presupuesto abierto y los formularios se leen desde arriba.
  const contenedor = useRef<HTMLDivElement>(null);
  const desdeArriba = presupuestoId ? true : !clienteId && seccion === 'visita' && !!visita;
  const vista = presupuestoId
    ? `presupuesto:${presupuestoId}`
    : clienteId
      ? `cliente:${clienteId}`
      : seccion === 'crear'
        ? `crear:${paso}`
        : seccion === 'visita'
          ? `visita:${visita ? pasoVisita : 0}`
          : seccion === 'presupuestos'
            ? `presupuestos:${filtro}:${busqueda}`
            : seccion;
  const listo = presupuestoId || seccion === 'presupuestos' ? presupuestos.cargado : cargado;
  useLayoutEffect(() => {
    const el = contenedor.current;
    if (el) el.scrollTop = desdeArriba ? 0 : el.scrollHeight;
  }, [vista, listo, desdeArriba]);

  const siguientePresupuesto = () => {
    const error = borrador && validarBorrador(borrador);
    if (error) toast.error(error);
    else setPaso(3);
  };
  const siguienteVisita = () => {
    if (visita && Object.keys(erroresDePaso(visita, pasoVisita)).length > 0) {
      setIntentoVisita(true);
      enfocarPrimerError(contenedor.current);
    } else irPasoVisita((pasoVisita + 1) as PasoVisita);
  };
  const botonDerecho =
    enDetalle || !enCreador
      ? {
          etiqueta: 'Nueva visita o presupuesto',
          icono: Plus,
          onClick: () => setNuevoAbierto(true),
        }
      : seccion === 'crear' && paso === 2 && borrador
        ? { etiqueta: 'Siguiente: revisar', icono: ChevronRight, onClick: siguientePresupuesto }
        : seccion === 'visita' && visita && pasoVisita < 3
          ? { etiqueta: 'Siguiente', icono: ChevronRight, onClick: siguienteVisita }
          : null;

  return (
    <div className="fixed inset-0 flex flex-col bg-[#ecece8] pt-[env(safe-area-inset-top)]">
      <AvisoCola />
      <main ref={contenedor} className="flex-1 overflow-y-auto overscroll-contain rp-sin-barra">
        {presupuestoId ? (
          presupuesto ? (
            <PresupuestoMovilDetalle
              key={presupuesto.id}
              presupuesto={presupuesto}
              copiaDe={presupuestos.copiaDe}
              onAbrirCliente={
                clienteDelPresupuesto ? () => abrirCliente(clienteDelPresupuesto.id) : null
              }
            />
          ) : (
            <p className="text-[13px] text-gray-500 text-center py-16">
              {presupuestos.cargado && !presupuestos.actualizando
                ? 'Presupuesto no encontrado.'
                : 'Cargando…'}
            </p>
          )
        ) : clienteId ? (
          cliente ? (
            <FichaClienteMovil
              key={cliente.id}
              cliente={cliente}
              pagina={ficha?.cliente === cliente.id ? ficha.pagina : 0}
              onPagina={(pagina) => setFicha({ cliente: cliente.id, pagina })}
              onAbrirPresupuesto={abrirPresupuesto}
              onCrearPresupuesto={() => crearPara(cliente.id)}
              onCrearVisita={() => visitarA(cliente.id)}
            />
          ) : (
            <Pila>
              <p className="text-[13px] text-gray-500 text-center py-8">
                {cargado ? 'Cliente no encontrado.' : 'Cargando…'}
              </p>
            </Pila>
          )
        ) : seccion === 'hoy' ? (
          <VistaHoy onAccion={abrirAccion} onAbrirCliente={abrirCliente} />
        ) : seccion === 'clientes' ? (
          <ListaClientesMovil
            clientes={clientes}
            cargado={cargado}
            copiaDe={copiaDe}
            onAbrir={(c) => abrirCliente(c.id)}
          />
        ) : seccion === 'presupuestos' ? (
          <ListaPresupuestosMovil
            presupuestos={presupuestos.presupuestos}
            cargado={presupuestos.cargado}
            copiaDe={presupuestos.copiaDe}
            consulta={busqueda}
            onConsulta={setBusqueda}
            filtro={filtro}
            onFiltro={setFiltro}
            onAbrir={abrirPresupuesto}
          />
        ) : seccion === 'visita' ? (
          <CrearVisitaMovil
            clientes={clientes}
            borrador={visita}
            onBorrador={setVisita}
            paso={pasoVisita}
            onPaso={irPasoVisita}
            intento={intentoVisita}
            onIntento={() => setIntentoVisita(true)}
            onGuardada={(id) => cambiarParams({ sec: 'clientes', cliente: id }, true)}
          />
        ) : (
          <CrearPresupuestoMovil
            clientes={clientes}
            borrador={borrador}
            onBorrador={setBorrador}
            paso={paso}
            onPaso={setPaso}
            onGuardado={(id, nuevoId) =>
              cambiarParams({ sec: 'clientes', cliente: id, presupuesto: nuevoId }, true)
            }
          />
        )}
      </main>

      <BarraFlotante
        seccion={seccion}
        onSeccion={irSeccion}
        puedeVolver={enDetalle || enCreador}
        onVolver={volver}
        botonDerecho={botonDerecho}
      />

      {nuevoAbierto && (
        <HojaInferior titulo="Nuevo" onCerrar={() => setNuevoAbierto(false)}>
          <div className="grid gap-2 pb-2">
            <OpcionNuevo
              icono={CalendarPlus}
              titulo="Visita"
              detalle={
                visita
                  ? `Seguir con la de ${visita.datos.nombre || 'antes'}, sin guardar`
                  : 'Se agenda y se avisa a Ricardo y al cliente'
              }
              onClick={() => abrirCreador('visita')}
            />
            <OpcionNuevo
              icono={FileText}
              titulo="Presupuesto"
              detalle={
                borrador
                  ? `Seguir con el de ${borrador.cliente.nombre}, sin guardar`
                  : 'Se guarda en Borrador, sin enviar nada'
              }
              onClick={() => abrirCreador('crear')}
            />
          </div>
        </HojaInferior>
      )}
      {accion === 'menu' && (
        <HojaInferior titulo="Todo" onCerrar={() => abrirAccion(null)}>
          <div className="grid grid-cols-3 gap-2 pb-2">
            {ACCIONES.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => abrirAccion(a.id)}
                className="h-[92px] rounded-[18px] bg-[#f4f4f2] flex flex-col items-center justify-center gap-2 text-xs font-medium text-gray-900"
              >
                <a.icono size={24} className="text-brand" />
                {a.titulo}
              </button>
            ))}
            <button
              type="button"
              onClick={irAlCrmCompleto}
              className="h-[92px] rounded-[18px] bg-[#f4f4f2] flex flex-col items-center justify-center gap-2 text-xs font-medium text-gray-900"
            >
              <LayoutDashboard size={24} className="text-brand" />
              CRM completo
            </button>
          </div>
          <AjusteHuella variante="pie" />
        </HojaInferior>
      )}
      {accion && accion !== 'menu' && (
        <HojaInferior
          titulo={ACCIONES.find((a) => a.id === accion)!.titulo}
          onCerrar={() => abrirAccion(null)}
        >
          <div className="pb-2">
            {accion === 'legal' && <SeccionLegal />}
            {accion === 'km' && <SeccionKilometraje />}
            {accion === 'ticket' && <SeccionTicket />}
            {accion === 'fotos' && <SeccionFotosObra />}
            {accion === 'visitas' && <SeccionVisitas onRegistrarKm={() => abrirAccion('km')} />}
          </div>
        </HojaInferior>
      )}
    </div>
  );
}

function OpcionNuevo({
  icono: Icono,
  titulo,
  detalle,
  onClick,
}: {
  icono: LucideIcon;
  titulo: string;
  detalle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full min-h-[72px] rounded-[18px] bg-[#f4f4f2] px-4 py-3 flex items-center gap-3.5 text-left"
    >
      <Icono size={24} className="text-brand shrink-0" aria-hidden="true" />
      <span className="min-w-0">
        <b className="block text-[15px] font-semibold text-gray-900">{titulo}</b>
        <span className="block text-xs text-gray-600">{detalle}</span>
      </span>
    </button>
  );
}

// ---- Hoy ---------------------------------------------------------------------------------------

function VistaHoy({
  onAccion,
  onAbrirCliente,
}: {
  onAccion: (a: Accion) => void;
  onAbrirCliente: (id: string) => void;
}) {
  const { visitas, copiaDe } = useVisitasConCopia();
  const hoy = hoyLocalIso();
  const deHoy = (visitas ?? []).filter((v) => v.fecha_visita === hoy);
  const proximas = (visitas ?? []).filter((v) => v.fecha_visita !== hoy).length;
  const fecha = new Date().toLocaleDateString('es', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });
  const titulo =
    visitas === undefined
      ? 'Hoy'
      : deHoy.length === 0
        ? 'Sin visitas hoy'
        : `${deHoy.length} visita${deHoy.length === 1 ? '' : 's'} hoy`;

  return (
    <Pila>
      <TituloVista antetitulo={fecha.charAt(0).toUpperCase() + fecha.slice(1)} titulo={titulo} />
      {copiaDe && <p className="text-xs text-amber-700 px-1.5 mb-2">{textoCopia(copiaDe)}</p>}
      {deHoy.length > 0 && (
        <p className="text-[11px] text-gray-400 text-center mb-2">
          Desliza una visita → para llamar · ← para WhatsApp
        </p>
      )}
      {deHoy.map((v, i) => {
        const { derecha, izquierda } = accionesContacto(v.telefono);
        const nombre = `${v.nombre} ${v.apellidos}`.trim();
        return (
          <div key={v.id} className="mb-2 rp-entra" style={retraso(i)}>
            <FilaDeslizable
              derecha={derecha}
              izquierda={izquierda}
              onTocar={() => onAbrirCliente(claveClienteDeVisita(v))}
              etiqueta={`Abrir ficha de ${nombre}`}
            >
              <div className="flex items-center gap-3 px-3.5 py-3 min-h-[66px]">
                <Avatar nombre={nombre} />
                <span className="flex-1 min-w-0">
                  <b className="block text-sm font-semibold text-gray-900 truncate">{nombre}</b>
                  <span className="block text-xs text-gray-600 truncate">
                    <b className="text-brand font-semibold tabular-nums">
                      {(v.hora_visita ?? '').slice(0, 5) || '—'}
                    </b>
                    {' · '}
                    {[v.tipo, v.zona ?? v.direccion].filter(Boolean).join(' · ') ||
                      formatearTelefonoVisual(v.telefono)}
                  </span>
                </span>
              </div>
            </FilaDeslizable>
          </div>
        );
      })}
      {proximas > 0 && (
        <button
          type="button"
          onClick={() => onAccion('visitas')}
          className="text-xs text-gray-500 underline mb-2 self-center"
        >
          {proximas} visita{proximas === 1 ? '' : 's'} más en los próximos días
        </button>
      )}
      <AjusteHuella variante="aviso" />
      <div className="grid grid-cols-3 gap-2 mt-1.5">
        {ACCIONES.map((a, i) => {
          const oscuro = i < 3;
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onAccion(a.id)}
              className={`h-[84px] rounded-[18px] flex flex-col items-center justify-center gap-1.5 text-xs font-medium active:scale-95 rp-muelle rp-entra ${
                oscuro ? 'bg-brand-dark text-white' : 'bg-white text-gray-900'
              }`}
              style={retraso(deHoy.length + i)}
            >
              <a.icono size={oscuro ? 24 : 22} className={oscuro ? '' : 'text-brand'} />
              {a.corto}
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onAccion('menu')}
          className="h-[84px] rounded-[18px] flex flex-col items-center justify-center gap-1.5 text-xs font-medium bg-white text-gray-900 active:scale-95 rp-muelle rp-entra"
          style={retraso(deHoy.length + ACCIONES.length)}
        >
          <LayoutDashboard size={22} className="text-brand" />
          Más
        </button>
      </div>
    </Pila>
  );
}
