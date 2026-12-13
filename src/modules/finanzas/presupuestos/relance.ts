import { diasEntreIso } from '../../../lib/fechas';
import type { Presupuesto } from './types';

// «Relanzar» de la lista de Presupuestos (2026-12-13): solo PREPARA el mensaje de seguimiento de un presupuesto
// sin respuesta, en el idioma del presupuesto. Nunca envía nada: Gabriel lo copia o lo abre en Gmail/WhatsApp.

export const WHATSAPP_GABRIEL = '+33 7 44 50 11 73';

export type MensajeRelance = {
  asunto: string;
  /** Texto plano (WhatsApp, portapapeles). */
  texto: string;
  /** Mismo mensaje en HTML, con el enlace de firma como texto enlazado (para pegar en Gmail). */
  html: string;
};

type DatosRelance = Pick<
  Presupuesto,
  | 'numero'
  | 'titulo'
  | 'cliente_nombre'
  | 'idioma'
  | 'fecha_emision'
  | 'fecha_validez'
  | 'documenso_signing_url'
>;

const escapar = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function mensajeRelance(p: DatosRelance, hoy: string): MensajeRelance {
  const fr = p.idioma === 'Français';
  const nombre = (p.cliente_nombre ?? '').trim();
  const num = p.numero ?? '';
  const obra = (p.titulo ?? '')
    .replace(/^(Devis|Presupuesto)( orientativo| indicatif)?\s*[—-]\s*/i, '')
    .trim();
  const caducado = !!p.fecha_validez && diasEntreIso(hoy, p.fecha_validez) < 0;
  const fecha = p.fecha_emision
    ? new Date(`${p.fecha_emision}T00:00:00`).toLocaleDateString(fr ? 'fr-FR' : 'es-ES', {
        day: 'numeric',
        month: 'long',
      })
    : '';
  const enlace = p.documenso_signing_url;

  const asunto = fr
    ? `Votre devis ${num}${obra ? ` — ${obra}` : ''}`
    : `Su presupuesto ${num}${obra ? ` — ${obra}` : ''}`;
  const saludo = fr
    ? `Bonjour${nombre ? ` ${nombre}` : ''},`
    : `Hola${nombre ? ` ${nombre}` : ''}:`;
  const intro = fr
    ? `Je reviens vers vous au sujet du devis ${num}${obra ? ` (${obra})` : ''} que nous vous avons envoyé${fecha ? ` le ${fecha}` : ''}. Avez-vous pu en prendre connaissance ?`
    : `Le escribo por el presupuesto ${num}${obra ? ` (${obra})` : ''} que le enviamos${fecha ? ` el ${fecha}` : ''}. ¿Ha podido revisarlo?`;
  const dudas = fr
    ? 'Si vous avez des questions ou souhaitez modifier un point, nous pouvons l’ajuster sans problème.'
    : 'Si tiene alguna duda o quiere cambiar algo, lo ajustamos sin problema.';
  const validez = caducado
    ? fr
      ? 'Sa durée de validité est dépassée : si le projet vous intéresse toujours, nous vous envoyons une version à jour.'
      : 'Su validez ya ha pasado: si sigue interesado, le enviamos una versión actualizada.'
    : '';
  const firmaTxt = fr ? 'Vous pouvez le signer en ligne ici' : 'Puede firmarlo en línea aquí';
  const firmaAnchor = fr ? 'signer le devis' : 'firmar el presupuesto';
  const cierre = fr
    ? `Je reste à votre disposition, aussi sur WhatsApp au ${WHATSAPP_GABRIEL}.\n\nBien cordialement,\nGabriel\nReformas Ordoñez`
    : `Quedo a su disposición, también por WhatsApp en el ${WHATSAPP_GABRIEL}.\n\nUn saludo,\nGabriel\nReformas Ordoñez`;

  const parrafos = [saludo, intro, dudas, validez].filter(Boolean);
  const texto = [
    ...parrafos,
    ...(enlace && !caducado ? [`${firmaTxt}: ${enlace}`] : []),
    cierre,
  ].join('\n\n');
  const html = [
    ...parrafos.map((t) => `<p>${escapar(t)}</p>`),
    ...(enlace && !caducado
      ? [`<p>${escapar(firmaTxt)}: <a href="${escapar(enlace)}">${escapar(firmaAnchor)}</a>.</p>`]
      : []),
    `<p>${escapar(cierre).replace(/\n/g, '<br>')}</p>`,
  ].join('');
  return { asunto, texto, html };
}
