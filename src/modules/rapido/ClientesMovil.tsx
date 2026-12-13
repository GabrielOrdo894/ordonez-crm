import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, FileText, MapPin, MessageCircle, Phone, Search, X } from 'lucide-react';
import { calcularTotales, formatearPrecio } from '../finanzas/lineas';
import { fechaVisitaCorta } from '../../lib/fechas';
import { urlGoogleMaps } from '../../lib/direcciones';
import { formatearTelefonoVisual, normalizarTelefono, type Cliente } from '../clientes/types';
import { useDatosCliente } from '../clientes/useDatosCliente';
import { resumenObra } from '../clientes/obrasCliente';
import { miniaturaDe, type FotoGaleria } from '../galeria/types';
import { filtrarClientes, iniciales, urlLlamada, urlWhatsapp } from './presupuestoMovil';
import { usePendientesCobro } from './datosMovil';
import { textoCopia } from './copiaLocal';
import { FilaDeslizable, Pila, TituloVista } from './ui';
import { accionesContacto, retraso } from './movil';

// Clientes en el móvil (propuesta 8, 2026-12-13): lista que se desliza para llamar o abrir WhatsApp, con
// el buscador abajo, y ficha con todo lo que tiene dentro (visitas, presupuestos, facturas con sus
// pagos, notas y fotos) en páginas laterales. Solo lectura: lo que se edita sigue en el CRM completo.

export function Avatar({ nombre }: { nombre: string }) {
  return (
    <span className="w-[42px] h-[42px] rounded-full bg-brand-light text-brand grid place-items-center font-semibold text-[13px] shrink-0">
      {iniciales(nombre)}
    </span>
  );
}

export function CampoBusqueda({
  valor,
  onCambio,
  placeholder,
  icono = <Search size={18} />,
}: {
  valor: string;
  onCambio: (v: string) => void;
  placeholder: string;
  icono?: ReactNode;
}) {
  return (
    <label
      className="sticky z-10 flex items-center gap-2 h-[52px] rounded-[16px] bg-white px-3.5 text-gray-600 mt-1 shadow-[0_6px_20px_-12px_rgba(15,61,36,0.35)]"
      style={{ bottom: 'calc(env(safe-area-inset-bottom) + 92px)' }}
    >
      {icono}
      <input
        type="search"
        value={valor}
        onChange={(e) => onCambio(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="flex-1 min-w-0 bg-transparent outline-none text-base text-gray-900 placeholder:text-gray-400"
      />
      {valor && (
        <button
          type="button"
          onClick={() => onCambio('')}
          aria-label="Borrar búsqueda"
          className="text-gray-400"
        >
          <X size={16} />
        </button>
      )}
    </label>
  );
}

// ---- Lista -------------------------------------------------------------------------------------

const MAX_LISTA = 60;

export function ListaClientesMovil({
  clientes,
  cargado,
  copiaDe,
  onAbrir,
}: {
  clientes: Cliente[];
  cargado: boolean;
  copiaDe: string | null;
  onAbrir: (c: Cliente) => void;
}) {
  const [consulta, setConsulta] = useState('');
  const pendientes = usePendientesCobro();
  const filtrados = useMemo(() => filtrarClientes(clientes, consulta), [clientes, consulta]);
  // Lo más reciente queda abajo, junto al pulgar y al buscador.
  const visibles = filtrados.slice(0, MAX_LISTA).reverse();

  return (
    <Pila>
      <TituloVista antetitulo={`${clientes.length} clientes`} titulo="Clientes" />
      {copiaDe && <p className="text-xs text-amber-700 px-1.5 mb-2">{textoCopia(copiaDe)}</p>}
      {!cargado && (
        <p className="text-[13px] text-gray-500 text-center py-6">
          {navigator.onLine ? 'Cargando…' : 'Sin conexión y sin clientes guardados en el móvil.'}
        </p>
      )}
      {cargado && filtrados.length === 0 && (
        <p className="text-[13px] text-gray-500 text-center py-6">Ningún cliente coincide</p>
      )}
      {filtrados.length > MAX_LISTA && (
        <p className="text-[11px] text-gray-400 text-center mb-2">
          {filtrados.length - MAX_LISTA} más — afina la búsqueda
        </p>
      )}
      {visibles.length > 0 && (
        <p className="text-[11px] text-gray-400 text-center mb-2">
          Desliza → para llamar · ← para WhatsApp
        </p>
      )}
      {visibles.map((c, i) => {
        const pendiente = pendientes.get(normalizarTelefono(c.telefono ?? ''));
        const { derecha, izquierda } = accionesContacto(c.telefono);
        const ultima = c.visitas[0];
        return (
          <div key={c.id} className="mb-2 rp-entra" style={retraso(visibles.length - 1 - i)}>
            <FilaDeslizable
              derecha={derecha}
              izquierda={izquierda}
              onTocar={() => onAbrir(c)}
              etiqueta={`Abrir ficha de ${c.nombre} ${c.apellidos}`}
            >
              <div className="flex items-center gap-3 px-3.5 py-3 min-h-[66px]">
                <Avatar nombre={`${c.nombre} ${c.apellidos}`} />
                <span className="flex-1 min-w-0">
                  <b className="block text-sm font-semibold text-gray-900 truncate">
                    {c.nombre} {c.apellidos}
                  </b>
                  <span className="block text-xs text-gray-600 truncate">
                    {[c.zona, ultima?.tipo].filter(Boolean).join(' · ') ||
                      formatearTelefonoVisual(c.telefono)}
                  </span>
                </span>
                {pendiente != null && (
                  <span className="tabular-nums text-[11px] font-medium px-2 h-[22px] inline-flex items-center rounded-full bg-amber-50 text-amber-800 shrink-0">
                    {formatearPrecio(pendiente)}
                  </span>
                )}
              </div>
            </FilaDeslizable>
          </div>
        );
      })}
      <CampoBusqueda
        valor={consulta}
        onCambio={setConsulta}
        placeholder="Nombre, teléfono o calle"
      />
    </Pila>
  );
}

// ---- Ficha -------------------------------------------------------------------------------------

function claseEstado(estado: string | null | undefined): string {
  switch (estado) {
    case 'Aceptado':
    case 'Cobrada':
    case 'Realizada':
      return 'bg-brand-light text-brand';
    case 'Confirmada':
      return 'bg-sky-50 text-sky-800';
    case 'Pendiente':
    case 'Parcial':
      return 'bg-amber-50 text-amber-800';
    case 'Vencida':
      return 'bg-red-50 text-red-700';
    default:
      return 'bg-gray-100 text-gray-600';
  }
}

function Pastilla({ texto }: { texto: string | null | undefined }) {
  if (!texto) return null;
  return (
    <span
      className={`inline-flex items-center h-[22px] px-2 rounded-full text-[11px] font-medium whitespace-nowrap ${claseEstado(texto)}`}
    >
      {texto}
    </span>
  );
}

function Fila({ izquierda, derecha }: { izquierda: ReactNode; derecha?: ReactNode }) {
  return (
    <div className="flex justify-between gap-2.5 py-2.5 border-b border-gray-100 last:border-b-0 text-[13px]">
      <div className="min-w-0">{izquierda}</div>
      {derecha != null && <div className="text-right shrink-0">{derecha}</div>}
    </div>
  );
}

function Vacio({ texto }: { texto: string }) {
  return <p className="text-[13px] text-gray-500">{texto}</p>;
}

export function FichaClienteMovil({
  cliente,
  onCrearPresupuesto,
}: {
  cliente: Cliente;
  onCrearPresupuesto: () => void;
}) {
  const { notas, presupuestosCliente, facturasCliente, galerias, pagos, obras, cargando } =
    useDatosCliente(cliente);
  const [pagina, setPagina] = useState(0);
  const [foto, setFoto] = useState<FotoGaleria | null>(null);
  const carrusel = useRef<HTMLDivElement>(null);
  const ultima = cliente.visitas[0] ?? null;
  const nombre = `${cliente.nombre} ${cliente.apellidos}`.trim();
  const direccion = [ultima?.direccion, ultima?.direccion_extra].filter(Boolean).join(' — ');
  const resumen = useMemo(
    () =>
      resumenObra({
        visitas: cliente.visitas,
        presupuestos: presupuestosCliente,
        facturas: facturasCliente,
      }),
    [cliente.visitas, presupuestosCliente, facturasCliente],
  );
  const fotos = useMemo(
    () => (galerias ?? []).flatMap((g) => g.fotos.filter((f) => f.tipo_archivo === 'foto')),
    [galerias],
  );
  const sinRed = !navigator.onLine;
  const cargandoDocs = cargando.presupuestos || cargando.facturas;
  const tel = urlLlamada(cliente.telefono);
  const wa = urlWhatsapp(cliente.telefono);
  const presupuestosOrdenados = [...presupuestosCliente].sort((a, b) =>
    (b.fecha_emision ?? '').localeCompare(a.fecha_emision ?? ''),
  );
  const facturasOrdenadas = [...facturasCliente].sort((a, b) =>
    (b.fecha_factura ?? '').localeCompare(a.fecha_factura ?? ''),
  );
  const avisoDocs =
    sinRed && !presupuestosCliente.length
      ? 'Sin conexión: los documentos se ven con cobertura.'
      : null;

  const paginas: { titulo: string; contenido: ReactNode }[] = [
    {
      titulo: 'Resumen',
      contenido: (
        <>
          <Fila
            izquierda="Cobrado"
            derecha={<b className="tabular-nums">{formatearPrecio(resumen.cobrado)}</b>}
          />
          <div className="h-2.5 rounded-full bg-amber-50 overflow-hidden my-2" aria-hidden="true">
            <i
              className="block h-full bg-brand rp-muelle"
              style={{
                width: `${resumen.facturado ? Math.min(100, (resumen.cobrado / resumen.facturado) * 100) : 0}%`,
              }}
            />
          </div>
          <Fila
            izquierda="Pendiente de cobro"
            derecha={
              <b className={`tabular-nums ${resumen.pendiente > 0.01 ? 'text-amber-700' : ''}`}>
                {formatearPrecio(resumen.pendiente)}
              </b>
            }
          />
          <Fila
            izquierda="Aceptado"
            derecha={<span className="tabular-nums">{formatearPrecio(resumen.aceptado)}</span>}
          />
          <Fila
            izquierda="En presupuesto"
            derecha={<span className="tabular-nums">{formatearPrecio(resumen.enPresupuesto)}</span>}
          />
          <Fila izquierda="Obras" derecha={obras.length} />
          <Fila
            izquierda="Teléfono"
            derecha={
              <span className="tabular-nums">
                {formatearTelefonoVisual(cliente.telefono) || '—'}
              </span>
            }
          />
          <Fila
            izquierda="Email"
            derecha={<span className="break-all">{cliente.email || '—'}</span>}
          />
          <Fila
            izquierda="Dirección"
            derecha={
              <span className="block max-w-[60vw] whitespace-normal">{direccion || '—'}</span>
            }
          />
          <Link
            to={`/clientes/${encodeURIComponent(cliente.id)}`}
            className="mt-3 flex items-center justify-center gap-1.5 text-xs text-gray-500 underline"
          >
            Abrir la ficha en el CRM completo <ExternalLink size={12} />
          </Link>
        </>
      ),
    },
    {
      titulo: `Visitas · ${cliente.visitas.length}`,
      contenido: cliente.visitas.map((v) => (
        <Fila
          key={v.id}
          izquierda={
            <>
              {fechaVisitaCorta(v.fecha_visita)}
              {v.hora_visita ? ` · ${v.hora_visita.slice(0, 5)}` : ''}
              <small className="block text-xs text-gray-600">
                {[v.tipo, v.direccion].filter(Boolean).join(' · ')}
              </small>
            </>
          }
          derecha={<Pastilla texto={v.estado} />}
        />
      )),
    },
    {
      titulo: `Presupuestos · ${presupuestosCliente.length}`,
      contenido: presupuestosOrdenados.length ? (
        presupuestosOrdenados.map((p) => (
          <Fila
            key={p.id}
            izquierda={
              <>
                <span className="tabular-nums">{p.numero ?? 'Sin número'}</span>
                <small className="block text-xs text-gray-600">
                  {[
                    p.titulo,
                    p.tipo === 'orientativo' ? 'orientativo' : null,
                    fechaVisitaCorta(p.fecha_emision),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </>
            }
            derecha={
              <>
                <b className="tabular-nums block">
                  {formatearPrecio(calcularTotales(p.lineas ?? []).totalConIva)}
                </b>
                <Pastilla texto={p.estado} />
              </>
            }
          />
        ))
      ) : (
        <Vacio texto={cargandoDocs ? 'Cargando…' : (avisoDocs ?? 'Sin presupuestos')} />
      ),
    },
    {
      titulo: `Facturas · ${facturasCliente.length}`,
      contenido: facturasOrdenadas.length ? (
        facturasOrdenadas.map((f) => {
          const pagosFactura = (pagos ?? []).filter((p) => p.factura_id === f.id);
          return (
            <div key={f.id} className="py-2.5 border-b border-gray-100 last:border-b-0 text-[13px]">
              <div className="flex justify-between gap-2.5">
                <div className="min-w-0">
                  <span className="tabular-nums">{f.numero ?? 'Sin número'}</span>
                  <small className="block text-xs text-gray-600">
                    {[f.titulo, fechaVisitaCorta(f.fecha_factura)].filter(Boolean).join(' · ')}
                  </small>
                </div>
                <div className="text-right shrink-0">
                  <b className="tabular-nums block">
                    {formatearPrecio(calcularTotales(f.lineas ?? []).totalConIva)}
                  </b>
                  <Pastilla texto={f.estado_cobro} />
                </div>
              </div>
              {pagosFactura.length > 0 && (
                <ul className="mt-1.5 flex flex-col gap-0.5">
                  {pagosFactura.map((p) => (
                    <li
                      key={p.id}
                      className="flex justify-between text-xs text-gray-600 bg-brand-light/60 rounded-[8px] px-2 py-1"
                    >
                      <span>Pago · {fechaVisitaCorta(p.fecha)}</span>
                      <span className="tabular-nums">{formatearPrecio(p.monto)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })
      ) : (
        <Vacio texto={cargandoDocs ? 'Cargando…' : (avisoDocs ?? 'Sin facturas')} />
      ),
    },
    {
      titulo: `Notas · ${(notas ?? []).length}`,
      contenido: (notas ?? []).length ? (
        (notas ?? []).map((n) => (
          <Fila
            key={n.id}
            izquierda={
              <>
                <span
                  className={`whitespace-pre-line ${n.tipo === 'sistema' ? 'text-gray-500' : 'text-gray-900'}`}
                >
                  {n.texto}
                </span>
                <small className="block text-xs text-gray-400 mt-0.5">
                  {fechaVisitaCorta(n.created_at.slice(0, 10))} · {n.autor}
                </small>
              </>
            }
          />
        ))
      ) : (
        <Vacio
          texto={
            cargando.notas
              ? 'Cargando…'
              : sinRed
                ? 'Sin conexión: las notas se ven con cobertura.'
                : 'Sin notas'
          }
        />
      ),
    },
    {
      titulo: `Fotos · ${fotos.length}`,
      contenido: fotos.length ? (
        <div className="grid grid-cols-2 gap-1.5">
          {fotos.map((f) => (
            <button
              key={f.url}
              type="button"
              onClick={() => setFoto(f)}
              className="aspect-[4/3] rounded-[10px] overflow-hidden bg-gray-100"
            >
              <img
                src={miniaturaDe(f)}
                alt={f.titulo ?? f.nombre}
                loading="lazy"
                width={480}
                height={360}
                className="w-full h-full object-cover"
              />
            </button>
          ))}
        </div>
      ) : (
        <Vacio
          texto={
            sinRed ? 'Sin conexión: las fotos se ven con cobertura.' : 'Sin fotos en la galería'
          }
        />
      ),
    },
  ];

  const irAPagina = (i: number) => {
    const el = carrusel.current;
    if (el)
      el.scrollTo({
        left: i * el.clientWidth,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      });
  };

  return (
    <Pila>
      <div className="px-1.5 pt-2.5 pb-1.5 rp-entra">
        <h1 className="text-[28px] leading-[1.1] font-semibold text-gray-900">{nombre}</h1>
        <p className="mt-1 text-[13px] text-gray-600">
          {[ultima?.tipo, cliente.zona].filter(Boolean).join(' · ')}
        </p>
      </div>
      <div
        ref={carrusel}
        className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 -mx-3.5 px-3.5 mt-2 rp-sin-barra rp-entra"
        style={retraso(1)}
        onScroll={(e) => {
          const el = e.currentTarget;
          setPagina(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
        }}
      >
        {paginas.map((p) => (
          <section
            key={p.titulo}
            aria-label={p.titulo}
            className="shrink-0 w-full snap-center bg-white rounded-[18px] px-4 py-3.5 min-h-[290px] max-h-[52dvh] overflow-y-auto"
          >
            <h2 className="text-[15px] font-semibold text-gray-900 mb-2">{p.titulo}</h2>
            {p.contenido}
          </section>
        ))}
      </div>
      <div
        className="flex justify-center gap-1 my-2.5"
        role="tablist"
        aria-label="Páginas de la ficha"
      >
        {paginas.map((p, i) => (
          <button
            key={p.titulo}
            type="button"
            role="tab"
            aria-selected={pagina === i}
            aria-label={p.titulo}
            onClick={() => irAPagina(i)}
            className="w-5 h-5 grid place-items-center"
          >
            <i
              className={`block w-1.5 h-1.5 rounded-full rp-muelle ${pagina === i ? 'bg-brand scale-[1.4]' : 'bg-[#c8ccc8]'}`}
            />
          </button>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2 mt-1 rp-entra" style={retraso(2)}>
        <BotonAccion href={tel} icono={<Phone size={20} />} texto="Llamar" />
        <BotonAccion href={wa} externo icono={<MessageCircle size={20} />} texto="WhatsApp" />
        <BotonAccion
          href={direccion ? urlGoogleMaps(direccion) : null}
          externo
          icono={<MapPin size={20} />}
          texto="Mapa"
        />
        <button
          type="button"
          onClick={onCrearPresupuesto}
          className="h-16 rounded-[16px] bg-brand text-white flex flex-col items-center justify-center gap-1 text-[11px] font-medium"
        >
          <FileText size={20} />
          Presupuesto
        </button>
      </div>
      {foto && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center rp-fondo"
          role="dialog"
          aria-label="Foto"
          onClick={() => setFoto(null)}
        >
          <img
            src={foto.url}
            alt={foto.titulo ?? foto.nombre}
            className="max-w-full max-h-full object-contain"
          />
          <button
            type="button"
            aria-label="Cerrar"
            className="absolute top-[calc(env(safe-area-inset-top)+12px)] right-3 w-11 h-11 rounded-full bg-white/15 text-white grid place-items-center"
          >
            <X size={22} />
          </button>
        </div>
      )}
    </Pila>
  );
}

function BotonAccion({
  href,
  externo,
  icono,
  texto,
}: {
  href: string | null;
  externo?: boolean;
  icono: ReactNode;
  texto: string;
}) {
  const clase =
    'h-16 rounded-[16px] bg-white flex flex-col items-center justify-center gap-1 text-[11px] font-medium text-gray-900 [&>svg]:text-brand';
  if (!href) {
    return (
      <span
        className={`${clase} opacity-40`}
        aria-disabled="true"
        title={texto === 'WhatsApp' ? 'El teléfono no tiene prefijo de país' : undefined}
      >
        {icono}
        {texto}
      </span>
    );
  }
  return (
    <a href={href} className={clase} {...(externo ? { target: '_blank', rel: 'noreferrer' } : {})}>
      {icono}
      {texto}
    </a>
  );
}
