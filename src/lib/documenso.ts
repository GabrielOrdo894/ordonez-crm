import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from './supabase';
import { generarPdfPresupuestoBlob } from './generarPdfPresupuesto';
import { congelarTerminosCondiciones } from './terminos';
import type { Presupuesto } from '../modules/finanzas/presupuestos/types';

// La Edge Function devuelve el mensaje de error real en el cuerpo JSON de la respuesta, pero
// supabase-js solo expone un mensaje genérico en error.message — hay que leer error.context.
async function mensajeError(error: unknown): Promise<string> {
  if (error instanceof FunctionsHttpError) {
    try {
      const body = await error.context.json();
      if (body?.error) return body.error;
    } catch {
      // el cuerpo no era JSON — se usa el mensaje genérico de abajo
    }
  }
  return error instanceof Error ? error.message : 'Error desconocido al conectar con Documenso';
}

const ANCHO_PAGINA_MM = 210;
const ALTO_PAGINA_MM = 297;

function blobABase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve((lector.result as string).split(',')[1] ?? '');
    lector.onerror = () => reject(lector.error);
    lector.readAsDataURL(blob);
  });
}

export type EnvioDocumensoResultado = {
  signingUrl: string;
  envelopeId: string;
};

/**
 * Genera el PDF del presupuesto, lo sube a Documenso y devuelve el enlace de firma del cliente.
 * Por defecto es idempotente: si ya existe un envelope guardado para este presupuesto, lo
 * reutiliza en vez de crear uno nuevo (evita un segundo email de firma al cliente si se reintenta
 * tras un fallo). `regenerar: true` (botón "Generar nuevo enlace") fuerza crear uno de verdad.
 * `versionId` (2026-12-12): enlace de una PROPUESTA posterior a la aceptación — `p` es el presupuesto combinado
 * con el contenido de esa versión; el sobre se guarda en la versión y no toca la fila del presupuesto.
 */
export async function enviarPresupuestoAFirmar(
  p: Presupuesto,
  opts: { regenerar?: boolean; versionId?: string } = {},
): Promise<EnvioDocumensoResultado> {
  if (!p.cliente_email) {
    throw new Error('El presupuesto necesita un email de cliente para enviarlo a firmar con Documenso');
  }

  // Congela los T&C ANTES de generar el PDF que se sube a Documenso, para que el propio PDF
  // firmado ya use el texto congelado (consistente con lo que se vuelva a ver/descargar después).
  // Una propuesta ya lleva los T&C copiados de la versión aceptada.
  if (!opts.versionId) await congelarTerminosCondiciones(p);

  const { blob: pdfBlob, cajaFirma } = await generarPdfPresupuestoBlob(p);
  if (!cajaFirma) {
    throw new Error('No se pudo determinar la posición de la firma en el PDF');
  }
  const pdfBase64 = await blobABase64(pdfBlob);

  const { data, error } = await supabase.functions.invoke('documenso-crear-envelope', {
    body: {
      presupuestoId: p.id,
      numero: p.numero,
      clienteNombre: p.cliente_nombre,
      clienteEmail: p.cliente_email,
      pdfBase64,
      campoFirma: {
        pagina: cajaFirma.pagina,
        positionX: (cajaFirma.x / ANCHO_PAGINA_MM) * 100,
        positionY: (cajaFirma.y / ALTO_PAGINA_MM) * 100,
        width: (cajaFirma.width / ANCHO_PAGINA_MM) * 100,
        height: (cajaFirma.height / ALTO_PAGINA_MM) * 100,
      },
      regenerar: opts.regenerar ?? false,
      versionId: opts.versionId ?? null,
    },
  });

  if (error) throw new Error(await mensajeError(error));
  if (data?.error) throw new Error(data.error);

  return { signingUrl: data.signingUrl, envelopeId: data.envelopeId };
}

type PresupuestoConFirma = Pick<Presupuesto, 'id' | 'numero' | 'firmado' | 'documenso_envelope_id' | 'documenso_estado'>;

/** true si el presupuesto tiene un enlace de firma de Documenso vivo (enviado y sin firmar). */
export function tieneFirmaPendiente(p: PresupuestoConFirma): boolean {
  return (
    !!p.documenso_envelope_id &&
    !p.firmado &&
    p.documenso_estado !== 'COMPLETED' &&
    p.documenso_estado !== 'CANCELADO'
  );
}

/**
 * Cancela en Documenso el enlace de firma pendiente de cada presupuesto (al rechazarlo o mandarlo a la
 * papelera, 2026-12-10). Nunca lanza: devuelve un texto de aviso por cada fallo para que quien llama
 * lo enseñe con un toast sin deshacer el cambio de estado ya hecho.
 */
export async function cancelarFirmasPendientes(presupuestos: PresupuestoConFirma[], motivo: string): Promise<string[]> {
  const avisos: string[] = [];
  for (const p of presupuestos.filter(tieneFirmaPendiente)) {
    try {
      const { data, error } = await supabase.functions.invoke('documenso-crear-envelope', {
        body: { accion: 'cancelar', presupuestoId: p.id, motivo },
      });
      if (error) throw new Error(await mensajeError(error));
      if (data?.error) throw new Error(data.error);
    } catch (err) {
      avisos.push(`${p.numero ?? 'Presupuesto'}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  return avisos;
}

/** Descarga el PDF firmado o el certificado de firma ("attestation") de Documenso de un presupuesto
 * firmado. La Edge Function `documenso-descargar` los guarda en Storage la primera vez y devuelve
 * un enlace temporal que ya lleva el nombre de fichero (Content-Disposition). */
export async function descargarDocumentoFirmado(presupuestoId: string, tipo: 'firmado' | 'certificado'): Promise<void> {
  const { data, error } = await supabase.functions.invoke('documenso-descargar', { body: { presupuestoId, tipo } });
  if (error) throw new Error(await mensajeError(error));
  if (data?.error) throw new Error(data.error);
  const enlace = document.createElement('a');
  enlace.href = data.url;
  enlace.download = data.nombre ?? '';
  enlace.rel = 'noopener';
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
}
