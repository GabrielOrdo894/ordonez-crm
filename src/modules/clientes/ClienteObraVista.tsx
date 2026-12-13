import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ClipboardList, FilePlus, Image as ImageIcon, MapPin } from 'lucide-react';
import { Badge, estadoToVariant } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { calcularTotales, formatearPrecio } from '../finanzas/lineas';
import type { Factura } from '../finanzas/facturas/types';
import type { Proyecto } from '../planning/PlanningObraPage';
import { miniaturaDe } from '../galeria/types';
import { direccionEnDosLineas, urlGoogleMaps } from '../../lib/direcciones';
import { fechaVisitaCorta, hoyLocalIso } from '../../lib/fechas';
import type { ResumenObra } from './obrasCliente';
import type { Cliente, GaleriaFicha, NotaCliente, PagoFicha, PresupuestoFicha } from './types';
import '../../styles/animaciones-contabilidad-ajustes-clientes.css';

const VARIANTE_ESTADO_PRESUPUESTO: Record<string, 'pendiente' | 'confirmada' | 'realizada' | 'cancelada' | 'default'> = {
  Borrador: 'default',
  Pendiente: 'pendiente',
  Aceptado: 'realizada',
  Rechazado: 'cancelada',
};

const VARIANTE_ESTADO_FACTURA: Record<
  string,
  'pendiente' | 'confirmada' | 'realizada' | 'cancelada' | 'vencida' | 'default'
> = {
  Pendiente: 'pendiente',
  Cobrada: 'realizada',
  'Cobrada parcialmente': 'confirmada',
  Vencida: 'vencida',
};

// Umbral de "próxima a vencer" — mismo criterio simple de 30 días usado ya en otras alertas por
// fecha del CRM (facturas/presupuestos a punto de caducar).
function estadoGarantia(fechaFin: string) {
  const hoy = hoyLocalIso();
  const dias = Math.round((new Date(fechaFin).getTime() - new Date(hoy).getTime()) / 86400000);
  if (dias < 0) return { texto: 'Garantía vencida', clase: 'bg-red-50 text-red-700 border-red-200' };
  if (dias <= 30)
    return {
      texto: `Garantía hasta el ${fechaFin} (vence pronto)`,
      clase: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  return { texto: `En garantía hasta el ${fechaFin}`, clase: 'bg-brand-light text-brand border-brand-hover' };
}

export type AmbitoFicha = {
  esObra: boolean;
  titulo: string;
  direccion: string | null;
  fechaInicio: string | null;
  fechaUltima: string | null;
  visitas: Cliente['visitas'];
  presupuestos: PresupuestoFicha[];
  facturas: Factura[];
  proyectos: Proyecto[];
  galerias: GaleriaFicha[];
  notas: NotaCliente[];
  pagos: PagoFicha[];
};

type Props = {
  ambito: AmbitoFicha;
  resumen: ResumenObra;
  clienteDesde: string | null;
  compacto: boolean;
  cargando: { presupuestos: boolean; facturas: boolean; notas: boolean; proyectos: boolean };
  presupuestoIdsFacturados: Set<string>;
  nota: {
    texto: string;
    fecha: string;
    setTexto: (t: string) => void;
    setFecha: (f: string) => void;
    enviar: () => void;
    enviando: boolean;
    sinVisitaEnObra: boolean;
  };
  galeria: { abrir: () => void; abriendo: boolean };
  onRecordarPago: (f: Factura) => void;
};

// Vista «Obras y documentos» de la ficha de cliente: cifras, presupuestos → facturas → pagos, notas,
// visitas, planning y fotos de la obra elegida (o de todo el cliente).
export function ClienteObraVista({
  ambito,
  resumen,
  clienteDesde,
  compacto,
  cargando,
  presupuestoIdsFacturados,
  nota,
  galeria,
  onRecordarPago,
}: Props) {
  const navigate = useNavigate();
  const numeroFactura = new Map(ambito.facturas.map((f) => [f.id, f.numero]));
  const fotos = ambito.galerias.flatMap((g) => g.fotos.map((f) => ({ foto: f, galeriaId: g.id }))).slice(0, 12);
  const garantia = ambito.proyectos.find((p) => p.fecha_fin_garantia)?.fecha_fin_garantia ?? null;

  const verPresupuesto = (id: string) =>
    navigate('/finanzas/presupuestos', { state: { verDocId: id, verDocTipo: 'presupuesto' } });
  const verFactura = (id: string) => navigate('/finanzas/facturas', { state: { verDocId: id, verDocTipo: 'factura' } });

  return (
    <div>
      <div className="flex justify-between gap-4 items-end flex-wrap">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-wide text-gray-400 font-medium">
            {ambito.esObra ? 'Obra' : 'Expediente'}
          </p>
          <h2 className="text-2xl font-semibold text-gray-900 break-words">{ambito.titulo}</h2>
          <div className="flex items-center gap-x-2 gap-y-1 flex-wrap mt-1 text-gray-500">
            {ambito.esObra ? (
              <>
                {ambito.direccion && (
                  <a
                    href={urlGoogleMaps(ambito.direccion)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1 hover:text-brand hover:underline"
                    title="Abrir en Google Maps"
                  >
                    <MapPin size={13} className="shrink-0" />
                    {direccionEnDosLineas(ambito.direccion).filter(Boolean).join(', ')}
                  </a>
                )}
                {ambito.fechaInicio && (
                  <span>
                    · {fechaVisitaCorta(ambito.fechaInicio)}
                    {ambito.fechaUltima && ambito.fechaUltima !== ambito.fechaInicio
                      ? ` → ${fechaVisitaCorta(ambito.fechaUltima)}`
                      : ''}
                  </span>
                )}
                {garantia && (
                  <span
                    className={`text-[11px] font-medium rounded-full px-2 py-0.5 border ${estadoGarantia(garantia).clase}`}
                  >
                    {estadoGarantia(garantia).texto}
                  </span>
                )}
              </>
            ) : (
              <span>
                Cliente desde {fechaVisitaCorta(clienteDesde)} · {ambito.visitas.length} visita
                {ambito.visitas.length === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </div>
        <Button
          size="sm"
          variant="secondary"
          className="flex items-center gap-1.5"
          onClick={() => navigate('/finanzas/presupuestos', { state: { autoCrear: true } })}
        >
          <FilePlus size={14} />
          Nuevo presupuesto
        </Button>
      </div>

      <div className={`grid gap-2.5 mt-4 mb-5 ${compacto ? 'grid-cols-2' : 'grid-cols-2 xl:grid-cols-4'}`}>
        <Cifra etiqueta="Facturado" valor={resumen.facturado} />
        <Cifra etiqueta="Cobrado" valor={resumen.cobrado} />
        <Cifra etiqueta="Pendiente" valor={resumen.pendiente} alerta={resumen.pendiente > 0.01} />
        <Cifra etiqueta="En presupuesto" valor={resumen.enPresupuesto} />
      </div>

      <div className={`grid gap-3.5 ${compacto ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-3'}`}>
        <Columna titulo="Presupuestos" total={ambito.presupuestos.length}>
          {cargando.presupuestos && <Vacio>Cargando...</Vacio>}
          {!cargando.presupuestos && ambito.presupuestos.length === 0 && <Vacio>Sin presupuestos</Vacio>}
          {ambito.presupuestos.map((p) => (
            <Tarjeta key={p.id} onClick={() => verPresupuesto(p.id)}>
              <div className="flex justify-between gap-2 items-center">
                <span className="font-medium text-gray-900">{p.numero ?? 'Sin número'}</span>
                <Badge variant={VARIANTE_ESTADO_PRESUPUESTO[p.estado] ?? 'default'}>{p.estado}</Badge>
              </div>
              {p.titulo && <p className="text-xs text-gray-600 mt-1">{p.titulo}</p>}
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {p.tipo === 'orientativo' && <Badge variant="pendiente">Orientativo</Badge>}
                {p.avenant_de_id && <Badge variant="default">Avenant</Badge>}
                {presupuestoIdsFacturados.has(p.id) && <Badge variant="confirmada">Facturado</Badge>}
              </div>
              <div className="flex justify-between items-center mt-1.5">
                <span className="text-xs text-gray-400">{fechaVisitaCorta(p.fecha_emision)}</span>
                <span className="font-semibold text-gray-900 tabular-nums whitespace-nowrap">
                  {formatearPrecio(calcularTotales(p.lineas).totalConIva)}
                </span>
              </div>
            </Tarjeta>
          ))}
        </Columna>

        <Columna titulo="Facturas" total={ambito.facturas.length}>
          {cargando.facturas && <Vacio>Cargando...</Vacio>}
          {!cargando.facturas && ambito.facturas.length === 0 && (
            <Vacio>
              Sin facturas
              {ambito.presupuestos.some((p) => p.estado === 'Pendiente')
                ? ': al aceptar el presupuesto se crea el acompte del primer plazo.'
                : ''}
            </Vacio>
          )}
          {ambito.facturas.map((f) => {
            const total = calcularTotales(f.lineas).totalConIva;
            const pendiente = f.tipo === 'rectificativa' ? 0 : Math.max(0, total - (f.monto_pagado ?? 0));
            return (
              <Tarjeta key={f.id} onClick={() => verFactura(f.id)}>
                <div className="flex justify-between gap-2 items-center">
                  <span className="font-medium text-gray-900">{f.numero ?? 'Sin número'}</span>
                  <Badge variant={VARIANTE_ESTADO_FACTURA[f.estado_cobro] ?? 'default'}>{f.estado_cobro}</Badge>
                </div>
                {f.titulo && <p className="text-xs text-gray-600 mt-1">{f.titulo}</p>}
                <div className="flex justify-between items-center mt-1.5 gap-2">
                  <span className="text-xs text-gray-400">
                    {fechaVisitaCorta(f.fecha_factura)}
                    {f.tipo !== 'rectificativa' && f.estado_cobro !== 'Cobrada' && ` · pendiente ${formatearPrecio(pendiente)}`}
                  </span>
                  <span className="font-semibold text-gray-900 tabular-nums whitespace-nowrap">
                    {formatearPrecio(total)}
                  </span>
                </div>
                {f.estado_cobro !== 'Cobrada' && f.tipo !== 'rectificativa' && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onRecordarPago(f);
                    }}
                    className="text-xs text-brand hover:underline mt-1.5"
                  >
                    Recordar pago
                  </button>
                )}
              </Tarjeta>
            );
          })}
        </Columna>

        <Columna titulo="Pagos" total={ambito.pagos.length}>
          {!cargando.facturas && ambito.pagos.length === 0 && <Vacio>Sin pagos todavía</Vacio>}
          {ambito.pagos.map((p) => (
            <Tarjeta key={p.id} onClick={() => verFactura(p.factura_id)} discontinua>
              <div className="flex justify-between gap-2 items-center">
                <span className="text-gray-900">{fechaVisitaCorta(p.fecha)}</span>
                <span className="font-semibold text-gray-900 tabular-nums whitespace-nowrap">
                  {formatearPrecio(p.monto)}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-1">{numeroFactura.get(p.factura_id) ?? 'Factura'}</p>
            </Tarjeta>
          ))}
        </Columna>
      </div>

      <div className={`grid gap-4 mt-5 ${compacto ? 'grid-cols-1' : 'grid-cols-1 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]'}`}>
        <Panel titulo="Notas">
          <div className="flex gap-2 flex-wrap">
            <Input
              value={nota.texto}
              onChange={(e) => nota.setTexto(e.target.value)}
              placeholder={ambito.esObra ? 'Nota sobre esta obra…' : 'Escribe una nota…'}
              className="flex-1 min-w-[180px]"
            />
            <Input
              type="date"
              value={nota.fecha}
              onChange={(e) => nota.setFecha(e.target.value)}
              className="w-40"
              title="Fecha de seguimiento (opcional)"
            />
            <Button size="sm" disabled={!nota.texto.trim() || nota.enviando} onClick={nota.enviar}>
              Añadir
            </Button>
          </div>
          <p className="text-xs text-gray-400 mt-1.5 mb-3">
            La fecha de seguimiento es opcional — sirve para marcar cuándo hay que retomar el contacto.
            {nota.sinVisitaEnObra &&
              ' Esta obra no tiene visita: la nota se guarda en la última visita del cliente y se ve en «Todo el cliente».'}
          </p>
          {cargando.notas && <Vacio>Cargando notas...</Vacio>}
          {!cargando.notas && ambito.notas.length === 0 && <Vacio>Sin notas</Vacio>}
          <ul className="flex flex-col">
            {ambito.notas.map((n) => {
              const seguimientoVencido = n.fecha_seguimiento && n.fecha_seguimiento <= hoyLocalIso();
              return (
                <li key={n.id} className="py-2.5 border-b border-gray-100 last:border-b-0">
                  <p className="text-xs text-gray-400">
                    <span className="font-medium text-gray-600">{n.tipo === 'sistema' ? 'Nota del sistema' : n.autor}</span>
                    {' · '}
                    {new Date(n.created_at).toLocaleDateString('es', { day: '2-digit', month: 'short', year: '2-digit' })}
                  </p>
                  <p className={`text-sm mt-0.5 ${n.tipo === 'sistema' ? 'italic text-gray-500' : 'text-gray-900'}`}>
                    {n.texto}
                  </p>
                  {n.fecha_seguimiento && (
                    <span
                      className={`inline-block mt-1 text-[11px] font-medium rounded-full px-2 py-0.5 border ${
                        seguimientoVencido
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-gray-50 text-gray-500 border-gray-200'
                      }`}
                    >
                      Seguimiento: {fechaVisitaCorta(n.fecha_seguimiento)}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>

        <div className="flex flex-col gap-4">
          <Panel titulo={`Visitas (${ambito.visitas.length})`}>
            {ambito.visitas.length === 0 && <Vacio>Sin visitas en esta obra</Vacio>}
            <ul className="flex flex-col">
              {ambito.visitas.map((v) => (
                <li key={v.id}>
                  <button
                    onClick={() => navigate(`/visitas/${v.id}`)}
                    className="w-full flex justify-between items-center gap-2 py-2 border-b border-gray-100 text-left hover:bg-brand-light/40"
                  >
                    <span className="min-w-0">
                      <span className="block text-gray-900">
                        {fechaVisitaCorta(v.fecha_visita)}
                        {v.hora_visita ? ` · ${v.hora_visita.slice(0, 5)}` : ''}
                      </span>
                      <span className="block text-xs text-gray-500">
                        {v.tipo ?? 'Sin tipo'} · {v.estado_pipeline}
                      </span>
                    </span>
                    <Badge variant={estadoToVariant(v.estado)}>{v.estado}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          </Panel>

          {(cargando.proyectos || ambito.proyectos.length > 0) && (
            <Panel titulo={`Planning de obra (${ambito.proyectos.length})`} icono={<ClipboardList size={13} />}>
              {cargando.proyectos && <Vacio>Cargando...</Vacio>}
              {ambito.proyectos.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 flex-wrap py-2 border-b border-gray-100 last:border-b-0">
                  <div>
                    <p className="text-gray-900">{p.nombre_obra}</p>
                    <p className="text-xs text-gray-500">
                      {p.fecha_inicio ? fechaVisitaCorta(p.fecha_inicio) : 'Sin fecha de inicio'} · {p.fases.length} fase
                      {p.fases.length !== 1 ? 's' : ''}
                    </p>
                    {p.fecha_fin_garantia && (
                      <span
                        className={`inline-block text-[11px] font-medium rounded-full px-2 py-0.5 border mt-1 ${estadoGarantia(p.fecha_fin_garantia).clase}`}
                      >
                        {estadoGarantia(p.fecha_fin_garantia).texto}
                      </span>
                    )}
                  </div>
                  <Badge variant={estadoToVariant(p.estado)}>{p.estado}</Badge>
                </div>
              ))}
            </Panel>
          )}

          <Panel
            titulo="Fotos"
            icono={<ImageIcon size={13} />}
            accion={
              <button
                onClick={galeria.abrir}
                disabled={galeria.abriendo}
                className="text-xs text-brand hover:underline disabled:opacity-60"
              >
                {galeria.abriendo ? 'Abriendo...' : ambito.galerias.length > 0 ? 'Abrir en galería' : '+ Añadir a galería'}
              </button>
            }
          >
            {fotos.length === 0 ? (
              <Vacio>{ambito.esObra ? 'Sin fotos de esta obra.' : 'Sin fotos.'}</Vacio>
            ) : (
              <div className="grid grid-cols-4 gap-1.5">
                {fotos.map(({ foto, galeriaId }) => (
                  <button
                    key={foto.url}
                    onClick={() => navigate(`/galeria/${galeriaId}`)}
                    className="aspect-square rounded-sm overflow-hidden bg-gray-100"
                    title={foto.titulo ?? foto.nombre}
                  >
                    <img src={miniaturaDe(foto)} alt={foto.titulo ?? foto.nombre} loading="lazy" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Cifra({ etiqueta, valor, alerta }: { etiqueta: string; valor: number; alerta?: boolean }) {
  return (
    <div className="bg-surface border border-gray-200 rounded-sm px-3.5 py-3">
      <p className="text-xs uppercase tracking-wide text-gray-400 font-medium">{etiqueta}</p>
      <p className={`text-lg font-semibold mt-1 tabular-nums whitespace-nowrap ${alerta ? 'text-red-700' : 'text-gray-900'}`}>
        {formatearPrecio(valor)}
      </p>
    </div>
  );
}

function Columna({ titulo, total, children }: { titulo: string; total: number; children: ReactNode }) {
  return (
    <section className="bg-gray-100 rounded p-3">
      <h3 className="flex justify-between text-xs font-semibold text-gray-600 mx-1 mb-2.5">
        {titulo} <span className="text-gray-400">{total}</span>
      </h3>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

function Tarjeta({
  onClick,
  discontinua,
  children,
}: {
  onClick: () => void;
  discontinua?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === 'Enter') onClick();
      }}
      className={`bg-surface border border-gray-200 rounded-sm p-3 cursor-pointer hover:border-brand anim-tarjeta-doc ${discontinua ? 'border-dashed' : ''}`}
    >
      {children}
    </div>
  );
}

function Panel({
  titulo,
  icono,
  accion,
  children,
}: {
  titulo: string;
  icono?: ReactNode;
  accion?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="bg-surface border border-gray-200 rounded-sm p-4">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold text-gray-900">
          {icono}
          {titulo}
        </h3>
        {accion}
      </div>
      {children}
    </div>
  );
}

function Vacio({ children }: { children: ReactNode }) {
  return <p className="text-sm text-gray-400 mx-1">{children}</p>;
}
