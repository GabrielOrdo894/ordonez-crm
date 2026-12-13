import { supabase } from './supabase';
import { generarPdfPresupuestoBlob } from './generarPdfPresupuesto';
import { obtenerPdfFactura } from './pdfFacturaCongelado';
import type { Presupuesto } from '../modules/finanzas/presupuestos/types';
import type { Factura } from '../modules/finanzas/facturas/types';

function blobABase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve((lector.result as string).split(',')[1] ?? '');
    lector.onerror = () => reject(lector.error);
    lector.readAsDataURL(blob);
  });
}

export type ResultadoPrepararEmail = { email: string; avisoCuenta: boolean; avisos: string[] };

// «Preparar email» (2026-12-10): genera el PDF y pide a la Edge Function preparar-email-documento
// un BORRADOR en Gmail con él adjunto. Nunca envía: Gabriel lo revisa y lo manda desde Gmail. La
// factura usa su PDF congelado (y lo congela si aún no lo estaba).
export async function prepararEmailDocumento(
  doc: { tipo: 'presupuesto'; presupuesto: Presupuesto } | { tipo: 'factura'; factura: Factura },
): Promise<ResultadoPrepararEmail> {
  let blob: Blob;
  let id: string;
  if (doc.tipo === 'presupuesto') {
    blob = (await generarPdfPresupuestoBlob(doc.presupuesto)).blob;
    id = doc.presupuesto.id;
  } else {
    blob = (await obtenerPdfFactura(doc.factura, { congelarSiFalta: true })).blob;
    id = doc.factura.id;
  }
  const { data, error } = await supabase.functions.invoke('preparar-email-documento', {
    body: { tipo: doc.tipo, id, pdfBase64: await blobABase64(blob) },
  });
  if (error) {
    // El mensaje útil viene en el cuerpo de la respuesta de la función.
    const cuerpo = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(cuerpo?.error ?? error.message);
  }
  if (data?.error) throw new Error(data.error);
  return { email: data.email, avisoCuenta: !!data.avisoCuenta, avisos: data.avisos ?? [] };
}
