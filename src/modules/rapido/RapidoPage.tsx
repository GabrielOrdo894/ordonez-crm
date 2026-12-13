import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  CalendarDays,
  Car,
  ChevronRight,
  FileText,
  Images,
  LayoutDashboard,
  Receipt,
  type LucideIcon,
} from 'lucide-react';
import { marcarCrmCompletoEnMovil } from '../../lib/crmCompletoMovil';
import { hoyLocalIso } from '../../lib/fechas';
import { useToast } from '../../hooks/useToast';
import { formatearTelefonoVisual } from '../clientes/types';
import { SeccionFotosObra, SeccionTicket } from './seccionesMedia';
import { SeccionKilometraje, SeccionLegal, SeccionVisitas } from './secciones';
import { AvisoCola } from './AvisoCola';
import { AjusteHuella } from './AjusteHuella';
import { textoCopia } from './copiaLocal';
import { claveClienteDeVisita, useClientesMovil, useVisitasConCopia } from './datosMovil';
import { FichaClienteMovil, ListaClientesMovil, Avatar } from './ClientesMovil';
import { accionesContacto, retraso } from './movil';
import { CrearPresupuestoMovil, type PasoCreador } from './CrearPresupuestoMovil';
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
// cambia de sección (Hoy · Clientes · Crear, también deslizando sobre ella). Las acciones rápidas de
// siempre (kilometraje, ticket, fotos de obra, visitas, datos legales) se abren en una hoja inferior y
// siguen enlazándose con ?accion=km|visitas|legal|ticket|fotos (accesos directos del manifest).
// Estado en la URL: ?sec= (sección), ?cliente= (ficha abierta, con historial para el «atrás» del móvil).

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
  return v === 'hoy' || v === 'clientes' || v === 'crear';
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

export default function RapidoPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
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
    cambiarParams({ sec: s === 'hoy' ? null : s, cliente: null, accion: null }, true);
  const abrirCliente = (id: string) => cambiarParams({ cliente: id, accion: null }, false);

  const volver = () => {
    if (clienteId) {
      // Con historial propio se vuelve atrás (igual que el gesto del móvil); si se entró directo, se cierra.
      const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
      if (idx > 0) navigate(-1);
      else cambiarParams({ cliente: null }, true);
      return;
    }
    if (seccion === 'crear' && paso > 1) setPaso((paso - 1) as PasoCreador);
  };

  const crearPara = (id: string) => {
    const c = clientes.find((x) => x.id === id);
    if (!c) return;
    setBorrador(borradorNuevo(c));
    setPaso(2);
    irSeccion('crear');
  };

  const irAlCrmCompleto = () => {
    marcarCrmCompletoEnMovil(true);
    navigate('/');
  };

  // Al cambiar de vista, el scroll se coloca abajo: ahí empieza el contenido en esta propuesta.
  const contenedor = useRef<HTMLDivElement>(null);
  const vista = clienteId
    ? `cliente:${clienteId}`
    : seccion === 'crear'
      ? `crear:${paso}`
      : seccion;
  useLayoutEffect(() => {
    const el = contenedor.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [vista, cargado]);

  const enCreadorPartidas = !clienteId && seccion === 'crear' && paso === 2 && !!borrador;
  const botonDerecho = enCreadorPartidas
    ? {
        etiqueta: 'Siguiente: revisar',
        icono: ChevronRight,
        destacado: true,
        onClick: () => {
          const error = validarBorrador(borrador!);
          if (error) {
            toast.error(error);
            return;
          }
          setPaso(3);
        },
      }
    : { etiqueta: 'Todas las acciones', onClick: () => abrirAccion('menu') };

  return (
    <div className="fixed inset-0 flex flex-col bg-[#ecece8] pt-[env(safe-area-inset-top)]">
      <AvisoCola />
      <main ref={contenedor} className="flex-1 overflow-y-auto overscroll-contain rp-sin-barra">
        {clienteId ? (
          cliente ? (
            <FichaClienteMovil
              key={cliente.id}
              cliente={cliente}
              onCrearPresupuesto={() => crearPara(cliente.id)}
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
        ) : (
          <CrearPresupuestoMovil
            clientes={clientes}
            borrador={borrador}
            onBorrador={setBorrador}
            paso={paso}
            onPaso={setPaso}
            onGuardado={(id) => cambiarParams({ sec: 'clientes', cliente: id }, true)}
          />
        )}
      </main>

      <BarraFlotante
        seccion={seccion}
        onSeccion={irSeccion}
        puedeVolver={!!clienteId || (seccion === 'crear' && paso > 1)}
        onVolver={volver}
        botonDerecho={botonDerecho}
      />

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
