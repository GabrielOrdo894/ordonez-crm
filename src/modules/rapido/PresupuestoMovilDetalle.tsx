import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Download,
  ExternalLink,
  FileCheck2,
  Lock,
  Phone,
  Share2,
  UserRound,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../hooks/useToast';
import { fechaVisitaCorta } from '../../lib/fechas';
import { parsearTextoEnriquecido } from '../../lib/textoEnriquecido';
import { descargarDocumentoFirmado } from '../../lib/documenso';
import { generarPdfPresupuesto, generarPdfPresupuestoBlob } from '../../lib/generarPdfPresupuesto';
import {
  formatearPrecio,
  formatearRangoPrecio,
  formatearUnidadTexto,
  type Linea,
} from '../finanzas/lineas';
import { etiquetaCortaIva } from '../finanzas/iva';
import type { Presupuesto } from '../finanzas/presupuestos/types';
import { useRegistroPresupuesto } from '../finanzas/presupuestos/RegistroPresupuesto';
import { textoCopia } from './copiaLocal';
import { resumenImportes, textoCompartir } from './listaPresupuestos';
import { BotonAccion, BotonPulsar, CLASE_PRINCIPAL, Pastilla } from './piezas';
import { urlLlamada } from './presupuestoMovil';
import { HojaInferior } from './ui';

// Presupuesto abierto en el móvil (2026-12-22): solo lectura y desde arriba, como un documento. Editar,
// cambiar de estado o sacar el enlace de firma sigue siendo del CRM completo.

export function PresupuestoMovilDetalle({
  presupuesto: p,
  copiaDe,
  onAbrirCliente,
}: {
  presupuesto: Presupuesto;
  /** Fecha de la copia si no hay conexión: esa copia no lleva las condiciones, así que no hay PDF. */
  copiaDe: string | null;
  onAbrirCliente: (() => void) | null;
}) {
  const toast = useToast();
  const [compartiendo, setCompartiendo] = useState(false);
  const { base, iva, total, totalMax } = resumenImportes(p);
  const lineas = p.lineas ?? [];
  const plan = p.plan_pago ?? [];
  const sinPdf = copiaDe !== null;
  const direccion = [p.cliente_dir, p.cliente_dir_extra].filter(Boolean).join(' — ');

  const pdf = useMutation({
    mutationFn: () => generarPdfPresupuesto(p),
    onError: (e) => toast.error(e.message),
  });
  const firmado = useMutation({
    mutationFn: () => descargarDocumentoFirmado(p.id, 'firmado'),
    onError: (e) => toast.error(e.message),
  });

  return (
    <div className="w-full max-w-[480px] mx-auto px-3.5 pt-4 pb-32">
      <header className="px-1.5 pb-3">
        <p className="text-xs text-gray-600 tabular-nums">
          {[p.numero ?? 'Sin número', p.tipo === 'orientativo' ? 'orientativo' : null]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <h1 className="mt-0.5 text-[26px] leading-[1.1] font-semibold text-gray-900 break-words">
          {p.cliente_nombre || 'Sin cliente'}
        </h1>
        {p.titulo && <p className="mt-1 text-sm text-gray-700">{p.titulo}</p>}
        {direccion && <p className="mt-0.5 text-[13px] text-gray-600">{direccion}</p>}
      </header>
      {copiaDe && <p className="text-xs text-amber-700 px-1.5 mb-2">{textoCopia(copiaDe)}</p>}

      <section
        aria-label="Total y estado"
        className="bg-brand-dark text-white rounded-[18px] px-4 py-3.5"
      >
        <div className="flex justify-between items-start gap-3">
          <div>
            <p className="text-xs text-white/75">
              Total con {etiquetaCortaIva(p.tipo_iva) || 'IVA'}
            </p>
            <p className="text-2xl font-semibold tabular-nums">
              {totalMax !== null ? formatearRangoPrecio(total, totalMax) : formatearPrecio(total)}
            </p>
          </div>
          <Pastilla texto={p.estado} />
        </div>
        <p className="mt-1 text-xs text-white/75">
          Emitido {fechaVisitaCorta(p.fecha_emision)} · válido hasta{' '}
          {fechaVisitaCorta(p.fecha_validez)}
        </p>
      </section>
      {p.version_aceptada_id && p.version_id && p.version_aceptada_id !== p.version_id && (
        <Aviso>
          Hay una propuesta de cambios sin aceptar: estos importes no son los que firmó el cliente.
        </Aviso>
      )}

      <div className="grid grid-cols-4 gap-2 my-2">
        <BotonPulsar
          onClick={() => pdf.mutate()}
          icono={<Download size={20} />}
          texto={pdf.isPending ? 'Creando…' : 'PDF'}
          desactivado={sinPdf || pdf.isPending}
        />
        <BotonPulsar
          onClick={() => setCompartiendo(true)}
          icono={<Share2 size={20} />}
          texto="Compartir"
          desactivado={sinPdf}
        />
        <BotonAccion
          href={urlLlamada(p.cliente_tel)}
          icono={<Phone size={20} />}
          texto="Llamar"
          motivo="El presupuesto no tiene teléfono"
        />
        <BotonPulsar
          onClick={() => onAbrirCliente?.()}
          icono={<UserRound size={20} />}
          texto="Cliente"
          desactivado={!onAbrirCliente}
        />
      </div>
      {sinPdf && (
        <p className="text-[11px] text-gray-500 text-center mb-2">El PDF se crea con cobertura.</p>
      )}
      {p.documenso_pdf_firmado_path && (
        <button
          type="button"
          onClick={() => firmado.mutate()}
          disabled={sinPdf || firmado.isPending}
          className="w-full h-12 mb-2 rounded-[14px] bg-brand-light text-brand text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-50"
        >
          <FileCheck2 size={18} />
          {firmado.isPending ? 'Descargando…' : 'Descargar el PDF firmado'}
        </button>
      )}

      <Bloque titulo={`Partidas · ${lineas.length}`}>
        {lineas.map((l, i) => (
          <PartidaLectura key={i} linea={l} />
        ))}
        {lineas.length === 0 && <p className="text-[13px] text-gray-500">Sin partidas</p>}
        <dl className="mt-2 text-[13px]">
          <Importe etiqueta="Base" valor={formatearPrecio(base)} />
          <Importe etiqueta={etiquetaCortaIva(p.tipo_iva) || 'IVA'} valor={formatearPrecio(iva)} />
          <Importe
            etiqueta={totalMax !== null ? 'Total mínimo' : 'Total'}
            valor={formatearPrecio(total)}
            fuerte
          />
        </dl>
      </Bloque>

      {plan.length > 0 && (
        <Bloque titulo="Plan de pago">
          {plan.map((x, i) => (
            <div
              key={i}
              className="flex justify-between gap-3 py-2 border-b border-gray-100 last:border-b-0 text-[13px]"
            >
              <span className="min-w-0">
                {x.concepto}
                <small className="block text-xs text-gray-600">
                  {[
                    `${String(x.porcentaje).replace('.', ',')} %`,
                    x.fecha_prevista ? fechaVisitaCorta(x.fecha_prevista) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </span>
              <b className="tabular-nums shrink-0">{formatearPrecio(x.importe)}</b>
            </div>
          ))}
        </Bloque>
      )}
      {p.nota && (
        <Bloque titulo="Nota para el cliente">
          <Texto valor={p.nota} />
        </Bloque>
      )}
      <Interno presupuesto={p} />
      <Link
        to="/finanzas/presupuestos"
        state={{ verDocId: p.id, verDocTipo: 'presupuesto' }}
        className="mt-4 min-h-11 flex items-center justify-center gap-1.5 text-xs text-gray-600 underline"
      >
        Abrir en el CRM completo <ExternalLink size={12} />
      </Link>
      {compartiendo && <HojaCompartir presupuesto={p} onCerrar={() => setCompartiendo(false)} />}
    </div>
  );
}

function Aviso({ children }: { children: ReactNode }) {
  return (
    <p className="mt-2 flex gap-2 rounded-[14px] bg-amber-50 text-amber-900 text-[13px] px-3 py-2.5">
      <AlertTriangle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
      <span>{children}</span>
    </p>
  );
}

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="mt-2 bg-white rounded-[18px] px-4 py-3.5">
      <h2 className="text-[15px] font-semibold text-gray-900 mb-1">{titulo}</h2>
      {children}
    </section>
  );
}

function Importe({
  etiqueta,
  valor,
  fuerte,
}: {
  etiqueta: string;
  valor: string;
  fuerte?: boolean;
}) {
  return (
    <div
      className={`flex justify-between py-1 ${fuerte ? 'text-[15px] font-semibold' : 'text-gray-600'}`}
    >
      <dt>{etiqueta}</dt>
      <dd className="tabular-nums">{valor}</dd>
    </div>
  );
}

export function Texto({ valor }: { valor: string }) {
  return (
    <div className="text-[13px] text-gray-700">
      {parsearTextoEnriquecido(formatearUnidadTexto(valor)).map((b, i) => (
        <p
          key={i}
          className={`whitespace-pre-wrap break-words ${b.negrita ? 'font-semibold' : ''} ${b.cursiva ? 'italic' : ''}`}
        >
          {b.texto}
        </p>
      ))}
    </div>
  );
}

/** Partida de un presupuesto o de una factura: la descripción completa se despliega al tocarla. */
export function PartidaLectura({ linea: l }: { linea: Linea }) {
  const cabecera = (
    <span className="flex justify-between gap-3">
      <span className="min-w-0">
        <small className="block text-[11px] font-semibold text-brand">
          {[l.referencia, l.tipo_servicio !== '—' ? l.tipo_servicio : null]
            .filter(Boolean)
            .join(' · ')}
        </small>
        <span className="block font-medium text-gray-900 break-words">
          {formatearUnidadTexto(l.designacion)}
        </span>
        {!l.es_incluido && (
          <small className="block text-xs text-gray-600 tabular-nums">
            {String(l.cantidad).replace('.', ',')} {formatearUnidadTexto(l.unidad)} ×{' '}
            {l.precio_unit_max && l.precio_unit_max > l.precio_unit
              ? formatearRangoPrecio(l.precio_unit, l.precio_unit_max)
              : formatearPrecio(l.precio_unit)}
          </small>
        )}
      </span>
      <b className="tabular-nums shrink-0">
        {l.es_incluido ? 'Incluido' : formatearPrecio(l.total_sin_iva)}
      </b>
    </span>
  );
  const clase = 'block py-2.5 border-b border-gray-100 last:border-b-0 text-[13px]';
  if (!l.descripcion?.trim()) return <div className={clase}>{cabecera}</div>;
  return (
    <details className={clase}>
      <summary className="list-none cursor-pointer [&::-webkit-details-marker]:hidden">
        {cabecera}
        <span className="text-xs text-gray-500 underline">Descripción</span>
      </summary>
      <div className="mt-1.5">
        <Texto valor={l.descripcion} />
      </div>
    </details>
  );
}

function Interno({ presupuesto: p }: { presupuesto: Presupuesto }) {
  const { data, isLoading } = useRegistroPresupuesto(p.id);
  const entradas = [...(data ?? [])].sort(
    (a, b) => b.fecha.localeCompare(a.fecha) || b.created_at.localeCompare(a.created_at),
  );
  if (!isLoading && entradas.length === 0 && !p.nota_interna && navigator.onLine) return null;
  return (
    <section className="mt-2 rounded-[18px] border border-dashed border-amber-300 bg-amber-50/60 px-4 py-3.5">
      <h2 className="text-[15px] font-semibold text-gray-900 flex items-center gap-1.5">
        <Lock size={14} aria-hidden="true" /> Solo interno
      </h2>
      <p className="text-xs text-gray-600 mb-1">El cliente no ve esto y nunca se comparte.</p>
      {p.nota_interna && <Texto valor={p.nota_interna} />}
      {entradas.map((e) => (
        <div key={e.id} className="py-2 border-b border-amber-200/60 last:border-b-0 text-[13px]">
          <b className="font-medium text-gray-900">{e.titulo}</b>
          {e.tipo === 'pendiente' && (
            <span className={`ml-1.5 text-xs ${e.resuelto ? 'text-brand' : 'text-amber-800'}`}>
              {e.resuelto ? 'resuelto' : 'pendiente'}
            </span>
          )}
          {e.detalle && <Texto valor={e.detalle} />}
          <small className="block text-xs text-gray-500 mt-0.5">
            {[fechaVisitaCorta(e.fecha.slice(0, 10)), e.autor].filter(Boolean).join(' · ')}
          </small>
        </div>
      ))}
      {!navigator.onLine && !data && (
        <p className="text-[13px] text-gray-600">Sin conexión: las notas se ven con cobertura.</p>
      )}
    </section>
  );
}

// ---- Compartir ---------------------------------------------------------------------------------

/** Primero se prepara el PDF y se enseñan los avisos; el menú del teléfono se abre con un segundo toque,
 * porque el navegador solo lo permite justo después de tocar. */
function HojaCompartir({
  presupuesto: p,
  onCerrar,
}: {
  presupuesto: Presupuesto;
  onCerrar: () => void;
}) {
  const toast = useToast();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let vigente = true;
    generarPdfPresupuestoBlob(p)
      .then(({ blob }) => {
        if (vigente)
          setArchivo(
            new File([blob], `${p.numero ?? 'presupuesto'}.pdf`, { type: 'application/pdf' }),
          );
      })
      .catch((e: Error) => {
        if (vigente) setError(e.message);
      });
    return () => {
      vigente = false;
    };
  }, [p]);

  const revision = useQuery({
    queryKey: ['presupuestos_incoherencias', p.id],
    staleTime: 0,
    meta: { silenciosa: true },
    queryFn: async () => {
      const { data, error: e } = await supabase
        .from('presupuestos_incoherencias')
        .select('texto')
        .eq('id', p.id);
      if (e) throw e;
      return (data as { texto: string }[]).map((x) => x.texto);
    },
  });

  const compartir = async () => {
    if (!archivo) return;
    try {
      if (navigator.canShare?.({ files: [archivo] })) {
        await navigator.share({ files: [archivo], text: textoCompartir(p), title: archivo.name });
      } else {
        await generarPdfPresupuesto(p);
        toast.warning('Este navegador no comparte ficheros: el PDF se ha descargado');
      }
      onCerrar();
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // cerró el menú
      toast.error((e as Error).message);
    }
  };
  const preparando = (!archivo && !error) || revision.isLoading;

  return (
    <HojaInferior titulo={`Compartir ${p.numero ?? 'presupuesto'}`} onCerrar={onCerrar}>
      <div className="pb-2" aria-live="polite">
        {p.estado === 'Borrador' && (
          <Aviso>Está en Borrador. Revísalo antes de mandárselo al cliente.</Aviso>
        )}
        {revision.data?.map((t) => (
          <Aviso key={t}>{t}</Aviso>
        ))}
        {revision.isError && (
          <Aviso>
            No se ha podido comprobar el país y la cuenta bancaria: {revision.error.message}
          </Aviso>
        )}
        {error && <Aviso>No se pudo crear el PDF: {error}</Aviso>}
        <p className="my-3 text-[13px] text-gray-600">
          Se comparte el PDF con un saludo en {p.idioma === 'Français' ? 'francés' : 'español'}.
          Compartirlo no cambia el estado del presupuesto en el CRM.
        </p>
        <button
          type="button"
          onClick={compartir}
          disabled={preparando || !archivo}
          className={CLASE_PRINCIPAL}
        >
          <Share2 size={18} />
          {preparando ? 'Preparando…' : 'Elegir a quién enviarlo'}
        </button>
      </div>
    </HojaInferior>
  );
}
