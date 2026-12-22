import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, FileText, MapPin } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useToast } from '../../hooks/useToast';
import { urlGoogleMaps } from '../../lib/direcciones';
import { fechaVisitaCorta } from '../../lib/fechas';
import { descargarPdfFactura } from '../../lib/pdfFacturaCongelado';
import { calcularTotales, formatearPrecio } from '../finanzas/lineas';
import type { Factura } from '../finanzas/facturas/types';
import type { Visita } from '../visitas/types';
import { CLASE_PRINCIPAL, Fila, Pastilla } from './piezas';
import { PartidaLectura, Texto } from './PresupuestoMovilDetalle';
import { HojaInferior } from './ui';

// Visita y factura abiertas desde la ficha de cliente del móvil (2026-12-22). Solo lectura.

export function HojaVisita({ visita: v, onCerrar }: { visita: Visita; onCerrar: () => void }) {
  const adjuntos = v.fotos_previas ?? [];
  const urls = useQuery({
    queryKey: ['fotos-visita-firmadas', v.id, adjuntos.map((a) => a.path)],
    enabled: adjuntos.length > 0,
    staleTime: 30 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from('fotos-visita').createSignedUrls(
        adjuntos.map((a) => a.path),
        3600,
      );
      if (error) throw error;
      return data.map((d) => d.signedUrl);
    },
  });
  const direccion = [v.direccion, v.direccion_extra].filter(Boolean).join(' — ');
  const horario = [v.hora_visita, v.hora_fin_visita]
    .filter(Boolean)
    .map((h) => h!.slice(0, 5))
    .join(' – ');
  return (
    <HojaInferior titulo={v.tipo ? `Visita · ${v.tipo}` : 'Visita'} onCerrar={onCerrar}>
      <div className="pb-2">
        <Fila
          izquierda={[v.fecha_visita ? fechaVisitaCorta(v.fecha_visita) : 'Sin fecha', horario]
            .filter(Boolean)
            .join(' · ')}
          derecha={<Pastilla texto={v.estado} />}
        />
        <Fila izquierda="Va" derecha={v.empleado || '—'} />
        {direccion && (
          <a
            href={urlGoogleMaps(direccion)}
            target="_blank"
            rel="noreferrer"
            className="min-h-12 py-2.5 border-b border-gray-100 text-[13px] flex items-center gap-2 text-gray-900"
          >
            <MapPin size={16} className="text-brand shrink-0" aria-hidden="true" />
            <span className="underline">{direccion}</span>
          </a>
        )}
        {v.descripcion && (
          <>
            <h3 className="text-xs font-semibold text-gray-600 mt-3 mb-1">Qué hay que hacer</h3>
            <Texto valor={v.descripcion} />
          </>
        )}
        {v.notas && (
          <>
            <h3 className="text-xs font-semibold text-gray-600 mt-3 mb-1">Notas</h3>
            <Texto valor={v.notas} />
          </>
        )}
        {adjuntos.length > 0 && (
          <>
            <h3 className="text-xs font-semibold text-gray-600 mt-3 mb-1">Fotos del cliente</h3>
            {urls.isLoading && <p className="text-[13px] text-gray-500">Cargando…</p>}
            <div className="grid grid-cols-2 gap-1.5">
              {adjuntos.map((a, i) => {
                const url = urls.data?.[i];
                if (!url) return null;
                const nombre = a.etiqueta || `Adjunto ${i + 1}`;
                return (
                  <a
                    key={a.path}
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="aspect-[4/3] rounded-[10px] overflow-hidden bg-gray-100 grid place-items-center text-xs text-gray-700"
                  >
                    {/\.pdf$/i.test(a.path) ? (
                      <span className="flex flex-col items-center gap-1 p-2 text-center">
                        <FileText size={22} className="text-brand" /> {nombre}
                      </span>
                    ) : (
                      <img
                        src={url}
                        alt={nombre}
                        loading="lazy"
                        width={480}
                        height={360}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </a>
                );
              })}
            </div>
          </>
        )}
      </div>
    </HojaInferior>
  );
}

export function HojaFactura({
  factura: f,
  pagos,
  onCerrar,
}: {
  factura: Factura;
  pagos: { id: string; fecha: string; monto: number }[];
  onCerrar: () => void;
}) {
  const toast = useToast();
  const { totalSinIva, totalConIva } = calcularTotales(f.lineas ?? []);
  const pdf = useMutation({
    mutationFn: () => descargarPdfFactura(f),
    onSuccess: (aviso) => {
      if (aviso) toast.warning(aviso);
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <HojaInferior titulo={`Factura ${f.numero ?? 'sin número'}`} onCerrar={onCerrar}>
      <div className="pb-2">
        <Fila
          izquierda={[f.titulo, fechaVisitaCorta(f.fecha_factura)].filter(Boolean).join(' · ')}
          derecha={<Pastilla texto={f.estado_cobro} />}
        />
        {(f.lineas ?? []).map((l, i) => (
          <PartidaLectura key={i} linea={l} />
        ))}
        <Fila izquierda="Base" derecha={formatearPrecio(totalSinIva)} />
        <Fila
          izquierda={<b>Total con IVA</b>}
          derecha={<b className="tabular-nums">{formatearPrecio(totalConIva)}</b>}
        />
        {pagos.map((p) => (
          <Fila
            key={p.id}
            izquierda={`Pago · ${fechaVisitaCorta(p.fecha)}`}
            derecha={<span className="tabular-nums text-brand">{formatearPrecio(p.monto)}</span>}
          />
        ))}
        <button
          type="button"
          onClick={() => pdf.mutate()}
          disabled={pdf.isPending || !navigator.onLine}
          className={`mt-3 ${CLASE_PRINCIPAL}`}
        >
          <Download size={18} />
          {pdf.isPending
            ? 'Preparando…'
            : navigator.onLine
              ? 'Descargar PDF'
              : 'PDF: con cobertura'}
        </button>
      </div>
    </HojaInferior>
  );
}
