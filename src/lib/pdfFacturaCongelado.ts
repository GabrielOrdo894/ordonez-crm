import { supabase } from './supabase';
import { generarPdfFacturaBlob } from './generarPdfFactura';
import type { Factura } from '../modules/finanzas/facturas/types';

// PDF congelado de las facturas emitidas (2026-12-10, aprobado por Gabriel). generarPdfFactura monta el
// PDF con los datos ACTUALES de empresa, plantilla y condiciones, así que una factura ya enviada podía
// salir distinta al volver a descargarla. Una factura numerada guarda su PDF la primera vez (al
// crearla desde FacturaForm, o la primera vez que se abre si ya existía) en el bucket privado
// `facturas-emitidas`, y a partir de ahí siempre se sirve ese fichero. La ruta es fija por factura
// (`<id>.pdf`): si dos pantallas intentan congelarla a la vez, la segunda encuentra el fichero ya
// subido y usa ese.
export const BUCKET_FACTURAS_EMITIDAS = 'facturas-emitidas';

// La ruta lleva el idioma (2026-12-21): al cambiar el idioma de una factura emitida se suelta su PDF
// congelado y el nuevo se guarda en otra ruta, sin chocar con el anterior. Las congeladas antes
// conservan `<id>.pdf` (la ruta guardada en la fila manda).
function rutaCongelada(f: Pick<Factura, 'id' | 'idioma'>): string {
  return `${f.id}-${f.idioma === 'Français' ? 'fr' : 'es'}.pdf`;
}

async function descargarCongelado(path: string): Promise<Blob> {
  const { data, error } = await supabase.storage.from(BUCKET_FACTURAS_EMITIDAS).download(path);
  if (error) throw new Error(`No se pudo leer el PDF emitido: ${error.message}`);
  return data;
}

/** Guarda en Storage el PDF de una factura numerada y anota la ruta. Devuelve el PDF que queda
 * como emitido (el subido ahora o el que ya estaba). */
async function congelar(f: Factura, blob: Blob): Promise<Blob> {
  const path = rutaCongelada(f);
  const { error: errorSubida } = await supabase.storage
    .from(BUCKET_FACTURAS_EMITIDAS)
    .upload(path, blob, { contentType: 'application/pdf', upsert: false });
  let emitido = blob;
  if (errorSubida) {
    // Ya existía (otra pantalla la congeló antes, o falló la anotación la vez anterior): el
    // fichero guardado manda.
    const yaExiste = /exist|duplicate|409/i.test(errorSubida.message);
    if (!yaExiste) throw new Error(`No se pudo guardar el PDF emitido: ${errorSubida.message}`);
    emitido = await descargarCongelado(path);
  }
  const { error } = await supabase
    .from('facturas')
    .update({ pdf_congelado_path: path, pdf_congelado_en: new Date().toISOString() })
    .eq('id', f.id)
    .is('pdf_congelado_path', null);
  if (error) throw new Error(`No se pudo anotar el PDF emitido: ${error.message}`);
  return emitido;
}

export type ResultadoPdfFactura = {
  blob: Blob;
  /** Aviso si no se pudo congelar (el PDF devuelto es el generado ahora). */
  aviso: string | null;
};

/**
 * PDF de una factura: el congelado si existe; si no, se genera con los datos actuales y, si la
 * factura está numerada y `congelarSiFalta` (abrirla, descargarla, mandarla por email), se congela.
 * Las exportaciones en lote pasan `congelarSiFalta: false` para no congelar en masa facturas antiguas
 * con datos de hoy.
 */
export async function obtenerPdfFactura(
  f: Factura,
  { congelarSiFalta }: { congelarSiFalta: boolean },
): Promise<ResultadoPdfFactura> {
  let path = f.pdf_congelado_path ?? null;
  if (f.numero && !path) {
    // El objeto puede venir de una caché antigua: se comprueba la fila antes de generar.
    const { data, error } = await supabase
      .from('facturas')
      .select('pdf_congelado_path')
      .eq('id', f.id)
      .maybeSingle();
    if (error) throw error;
    path = data?.pdf_congelado_path ?? null;
  }
  if (f.numero && path) return { blob: await descargarCongelado(path), aviso: null };

  const { blob } = await generarPdfFacturaBlob(f);
  if (!f.numero || !congelarSiFalta) return { blob, aviso: null };
  try {
    return { blob: await congelar(f, blob), aviso: null };
  } catch (err) {
    return { blob, aviso: err instanceof Error ? err.message : String(err) };
  }
}

/** Genera y congela el PDF de una factura recién numerada (FacturaForm, justo después del INSERT). */
export async function congelarPdfFacturaEmitida(f: Factura): Promise<void> {
  if (!f.numero) return;
  const { aviso } = await obtenerPdfFactura(f, { congelarSiFalta: true });
  if (aviso) throw new Error(aviso);
}

/** Descarga el PDF de la factura (congelándolo si es la primera vez). Devuelve el aviso si lo hay. */
export async function descargarPdfFactura(f: Factura): Promise<string | null> {
  const { blob, aviso } = await obtenerPdfFactura(f, { congelarSiFalta: true });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `${f.numero ?? 'factura'}.pdf`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return aviso;
}
