import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  GRIS_BORDE,
  GRIS_TEXTO,
  cargarEntidad,
  cargarConfigCompleta,
  hexARgb,
  oscurecerHex,
  aclararHex,
  urlABase64,
  dimensionesImagen,
  ajustarCaja,
  totalPaginasPdf,
  configPortadaDesde,
  FOTO_PORTADA_DEFECTO,
  dibujarPortada,
  piePaginaNumerado,
  DECENNALE_BULLETS_FR,
} from './pdfEmpresa';
import { configPlantillaDesde } from '../modules/finanzas/DocumentoPreview';
import type { TamanoTitulo, AlineacionEncabezado } from '../modules/finanzas/DocumentoPreview';
import { parsearTextoEnriquecido, estiloFuente } from './textoEnriquecido';
import { renderizarTC, tamanoFuenteTC } from './terminos';
import { mencionIvaReducida } from '../modules/finanzas/iva';
import { colorEstadoPdf } from '../modules/finanzas/estadoColor';
import {
  porcentajeIva,
  paisDesdeTipoIva,
  calcularTotales,
  calcularTotalesRango,
  totalLineaMax,
} from '../modules/finanzas/presupuestos/types';
import {
  formatearUnidadTexto,
  formatearPrecio,
  formatearRangoPrecio,
} from '../modules/finanzas/lineas';
import { direccionEnDosLineas } from './direcciones';
import { registrarFuentePoppins, FUENTE_PDF } from './fuentePdf';
import type { Presupuesto } from '../modules/finanzas/presupuestos/types';

export type CajaFirma = { pagina: number; x: number; y: number; width: number; height: number };

const TAM_TITULO_DOC: Record<TamanoTitulo, number> = { sm: 10, md: 12, lg: 15 };
const HALIGN_DESDE_ALINEACION: Record<
  Exclude<AlineacionEncabezado, 'auto'>,
  'left' | 'center' | 'right'
> = {
  izquierda: 'left',
  centro: 'center',
  derecha: 'right',
};
const TAM_TITULO_REFORMA: Record<TamanoTitulo, number> = { sm: 7, md: 8, lg: 10 };

const NOTA_ORIENTATIVO: Record<'es' | 'fr', string> = {
  es: 'Presupuesto orientativo — los precios son estimados y pueden variar tras la visita técnica.',
  fr: 'Devis indicatif — les prix sont estimés et peuvent varier après la visite technique.',
};

const ESTADO_FR: Record<string, string> = {
  Borrador: 'Brouillon',
  Pendiente: 'En attente',
  Aceptado: 'Accepté',
  Rechazado: 'Refusé',
};

const TEXTOS = {
  es: {
    titulo: 'PRESUPUESTO',
    cliente: 'CLIENTE',
    emisor: 'EMISOR',
    datosDocumento: 'PRESUPUESTO',
    numero: 'Número',
    emision: 'Emisión',
    validez: 'Válido hasta',
    tipoImpuesto: 'Impuesto',
    columnas: [
      'Nº',
      'Designación',
      'Descripción',
      'Ud.',
      'Cant.',
      'Precio unit. (s/IVA)',
      'Total',
      'Total con Impuestos',
    ],
    estado: 'Estado',
    totalSinIva: 'Base imponible',
    iva: 'IVA',
    total: 'TOTAL',
    totalOrientativo: 'TOTAL',
    notaSinIva:
      'IVA no incluido — se determinará en el presupuesto definitivo tras la visita técnica.',
    planPago: 'Plan de pago',
    columnasPago: ['Concepto', '%', 'Importe'],
    incluido: 'Incluido',
    tyc: 'Términos y condiciones',
    firmadoPor: 'Firmado por',
    firma: 'Firma del cliente',
    pendienteFirma: 'Pendiente de firma del cliente',
    firmarAqui: 'Firmar digitalmente aquí',
    formaPago: 'Forma de pago',
    titular: 'Titular',
    banco: 'Banco',
    seguro: 'Seguro y garantía',
    nota: 'Nota',
    pagina: 'Página',
  },
  fr: {
    titulo: 'DEVIS',
    cliente: 'CLIENT',
    emisor: 'ÉMETTEUR',
    datosDocumento: 'DEVIS',
    numero: 'Numéro',
    emision: 'Émission',
    validez: "Valable jusqu'au",
    tipoImpuesto: 'Taxe',
    columnas: [
      'Nº',
      'Désignation',
      'Description',
      'Unit',
      'Qt',
      'Prix unit. (HT)',
      'Total',
      'Total TTC',
    ],
    estado: 'État',
    totalSinIva: 'Base HT',
    iva: 'TVA',
    total: 'TOTAL',
    totalOrientativo: 'TOTAL',
    notaSinIva:
      'TVA non incluse — sera déterminée dans le devis définitif après la visite technique.',
    planPago: 'Plan de paiement',
    columnasPago: ['Concept', '%', 'Montant'],
    incluido: 'Inclus',
    tyc: 'Conditions générales',
    firmadoPor: 'Signé par',
    firma: 'Signature du client',
    pendienteFirma: 'En attente de signature du client',
    firmarAqui: 'Signer numériquement ici',
    formaPago: 'Modalités de paiement',
    titular: 'Titulaire',
    banco: 'Banque',
    seguro: 'Assurance et garantie',
    nota: 'Note',
    pagina: 'Page',
  },
};

/** `sufijoVersion` solo para descargar una versión antigua, no vigente (p. ej. «V1» → P-2026-0115_V1.pdf), para
 * no confundirla en Descargas. El presupuesto en curso conserva su nombre de siempre y la etiqueta de versión
 * nunca sale dentro del PDF. */
export async function generarPdfPresupuesto(p: Presupuesto, sufijoVersion?: string) {
  const { doc } = await construirPdfPresupuesto(p);
  doc.save(`${p.numero ?? 'presupuesto'}${sufijoVersion ? `_${sufijoVersion}` : ''}.pdf`);
}

/** Igual que generarPdfPresupuesto pero devuelve el PDF como Blob en vez de descargarlo (para subirlo a
 * Documenso), junto con la posición exacta del recuadro de firma del cliente en el PDF. */
export async function generarPdfPresupuestoBlob(
  p: Presupuesto,
): Promise<{ blob: Blob; cajaFirma: CajaFirma | null }> {
  const { doc, cajaFirma } = await construirPdfPresupuesto(p);
  return { blob: doc.output('blob'), cajaFirma };
}

/** PDF de la traducción interna guardada en `p.traduccion` (Edge Function `traducir-presupuesto`).
 * Solo texto libre traducido — precios, cantidades, IVA y país se mantienen intactos, y los
 * Términos y Condiciones se generan con el texto real ya existente en el idioma de destino (nunca
 * traducidos con IA) ignorando a propósito cualquier T&C propio del presupuesto original, que
 * solo existiría en el idioma de origen. Lleva un aviso en cada página dejando claro que es una
 * copia de uso interno, nunca el documento oficial para el cliente. */
async function construirPdfPresupuestoTraducido(p: Presupuesto) {
  if (!p.traduccion) throw new Error('Este presupuesto todavía no tiene una traducción generada');

  const pTraducido: Presupuesto = {
    ...p,
    idioma: p.traduccion.idioma,
    lineas: p.traduccion.lineas,
    nota: p.traduccion.nota,
    plan_pago: p.traduccion.plan_pago,
    terminos_condiciones: null,
  };
  const { doc } = await construirPdfPresupuesto(pTraducido);

  const AVISO =
    'TRADUCCIÓN INTERNA — NO VÁLIDA COMO DOCUMENTO OFICIAL  ·  TRADUCTION INTERNE — NON VALABLE COMME DOCUMENT OFFICIEL';
  const totalPaginas = totalPaginasPdf(doc);
  for (let i = 1; i <= totalPaginas; i++) {
    doc.setPage(i);
    doc.setFillColor(217, 119, 6);
    doc.rect(0, 0, 210, 5, 'F');
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(255, 255, 255);
    doc.text(AVISO, 105, 3.3, { align: 'center' });
  }

  return doc;
}

export async function generarPdfPresupuestoTraducido(p: Presupuesto) {
  const doc = await construirPdfPresupuestoTraducido(p);
  const sufijoIdioma = p.traduccion!.idioma === 'Français' ? 'fr' : 'es';
  doc.save(`${p.numero ?? 'presupuesto'}_traduccion_${sufijoIdioma}.pdf`);
}

/** Igual que `generarPdfPresupuestoTraducido` pero abre el PDF en una pestaña nueva en vez de
 * descargarlo — para el botón "Ver PDF traducido" de la vista previa del presupuesto. */
export async function verPdfPresupuestoTraducido(p: Presupuesto) {
  const doc = await construirPdfPresupuestoTraducido(p);
  const blob = doc.output('blob');
  window.open(URL.createObjectURL(blob), '_blank');
}

/** Opciones para embeber el contenido de un presupuesto (tabla de líneas, resumen, plan de pago,
 * firma) dentro de OTRO documento jsPDF ya empezado — usado por el dossier de obra para incluir
 * el presupuesto en su formato completo real en vez de una tabla simplificada propia. Sin estas
 * opciones el comportamiento es exactamente el de siempre (documento nuevo, con su portada según
 * `p.formato`, sus T&C y su pie de página). */
export type OpcionesConstruccionPresupuesto = {
  /** Doc jsPDF ya creado (con la fuente ya registrada) sobre el que dibujar, en vez de crear uno
   * nuevo — quien lo pasa es responsable de llamar `doc.addPage()` antes si quiere que el
   * presupuesto empiece en una página en blanco. */
  doc?: jsPDF;
  /** Por defecto sigue el criterio normal (`p.formato === 'completo'`). */
  incluirPortada?: boolean;
  incluirTyC?: boolean;
  /** Pie de página con paginación y nombre de la entidad — desactivar cuando el documento que
   * embebe este contenido va a dibujar su propio pie uniforme para todas sus páginas. */
  incluirPie?: boolean;
};

export async function construirPdfPresupuesto(
  p: Presupuesto,
  opciones?: OpcionesConstruccionPresupuesto,
) {
  const idioma = p.idioma === 'Français' ? 'fr' : 'es';
  const t = TEXTOS[idioma];
  const esOrientativo = p.tipo === 'orientativo';
  const pais = p.pais ?? paisDesdeTipoIva(p.tipo_iva) ?? 'España';
  // La etiqueta del identificador fiscal depende del país del cliente, no del idioma del documento
  // (un presupuesto en español para un cliente francés sigue mostrando SIRET, no CIF).
  const labelCif = pais === 'Francia' ? 'SIRET' : 'NIF';
  const { entidad: entidadBase, logoUrl } = await cargarEntidad(pais);
  const entidad = {
    ...entidadBase,
    nombre_titular: p.banco_titular || entidadBase.nombre_titular,
    banco: p.banco_nombre || entidadBase.banco,
    iban: p.banco_iban || entidadBase.iban,
    bic: p.banco_bic || entidadBase.bic,
  };
  const config = await cargarConfigCompleta();
  const configPlantilla = configPlantillaDesde(
    (config?.datos as { plantilla_documento?: unknown })?.plantilla_documento,
  );
  const configPortada = configPortadaDesde((config?.datos as { portada?: unknown })?.portada);
  const condPagoDatos =
    p.condiciones_pago ??
    (config?.datos as { condicionesPago?: Record<string, string> })?.condicionesPago;
  const condicionesPago = condPagoDatos
    ? {
        delai: idioma === 'fr' ? condPagoDatos.delaiFr : condPagoDatos.delaiEs,
        penalizacion: idioma === 'fr' ? condPagoDatos.penalizacionFr : condPagoDatos.penalizacionEs,
        medio: idioma === 'fr' ? condPagoDatos.medioFr : condPagoDatos.medioEs,
      }
    : null;
  const plantilla = configPlantilla.estructura;
  const colorRgb = hexARgb(configPlantilla.colorPrimario);
  const colorOscuroRgb = oscurecerHex(configPlantilla.colorPrimario);
  const colorClaroRgb = aclararHex(configPlantilla.colorPrimario);
  const colorSecundarioRgb = hexARgb(configPlantilla.colorSecundario);

  const logo = logoUrl ? await urlABase64(logoUrl) : null;
  const logoActivo = configPlantilla.mostrarLogo ? logo : null;

  const doc = opciones?.doc ?? new jsPDF({ unit: 'mm', format: 'a4' });
  if (!opciones?.doc) await registrarFuentePoppins(doc);
  const margen = 15;
  const anchoContenido = 210 - margen * 2;
  // Posición (en mm, página A4) del recuadro de firma del cliente — se rellena al dibujarlo más
  // abajo, y se usa para colocar el campo de firma de Documenso en el sitio correcto del PDF.
  let cajaFirmaDocumenso: CajaFirma | null = null;

  const etiquetaOrientativo = idioma === 'fr' ? 'INDICATIF' : 'ORIENTATIVO';
  // Si es orientativo, la etiqueta va pegada al título ("PRESUPUESTO ORIENTATIVO"), no suelta
  // debajo — así no compite por espacio con el subtítulo ni se corta.
  // Un avenant (trabajos añadidos a un presupuesto firmado) se titula AVENANT / ANEXO.
  const tituloDoc = p.avenant_de_id
    ? idioma === 'fr'
      ? 'AVENANT'
      : 'ANEXO'
    : esOrientativo
      ? `${t.titulo} ${etiquetaOrientativo}`
      : t.titulo;

  // ---- Portada (solo formato completo) ----
  const incluirPortada = opciones?.incluirPortada ?? p.formato === 'completo';
  const diasValidez =
    p.fecha_emision && p.fecha_validez
      ? Math.round(
          (Date.parse(`${p.fecha_validez}T00:00:00Z`) -
            Date.parse(`${p.fecha_emision}T00:00:00Z`)) /
            86_400_000,
        )
      : null;
  if (incluirPortada) {
    const descripcionPortada = esOrientativo
      ? idioma === 'fr'
        ? 'Proposition de prix indicative pour votre projet, à préciser lors de la visite technique.'
        : 'Propuesta de precios orientativa para su proyecto, a concretar tras la visita técnica.'
      : idioma === 'fr'
        ? "Devis détaillé incluant matériaux, main-d'œuvre et finitions pour votre projet."
        : 'Presupuesto detallado con materiales, mano de obra y acabados para su proyecto.';

    await dibujarPortada(doc, {
      margen,
      colorRgb,
      colorOscuroRgb,
      colorSecundarioRgb,
      colorClaroRgb,
      fotoUrl: p.portada_foto_url || configPortada.fotoUrl || FOTO_PORTADA_DEFECTO,
      filtroOpacidad: configPortada.filtroOpacidad,
      logoActivo,
      razonSocial: entidad.razon_social || 'Reformas Ordoñez',
      tituloDoc,
      tamanoTitulo: esOrientativo ? 25 : 30,
      interlineaTitulo: esOrientativo ? 9 : 10.5,
      proyecto: p.titulo
        ? { label: idioma === 'fr' ? 'PROJET' : 'PROYECTO', titulo: p.titulo }
        : undefined,
      descripcion: descripcionPortada,
      filas: [
        { icono: 'calendario', etiqueta: t.emision, valor: p.fecha_emision || '—' },
        { icono: 'calendario', etiqueta: t.validez, valor: p.fecha_validez || '—' },
        { icono: 'documento', etiqueta: t.numero, valor: p.numero || '—' },
      ],
      entidad,
      pais,
      labelCif,
      labelEmpresa: idioma === 'fr' ? 'ENTREPRISE' : 'EMPRESA',
      tagline:
        idioma === 'fr' ? configPlantilla.portadaTaglineFr : configPlantilla.portadaTaglineEs,
    });
  }

  // ---- Cabecera ----
  let yCards: number;
  if (plantilla === 'elegante') {
    let y = 14;
    if (logoActivo) {
      const dim = await dimensionesImagen(logoActivo.dataUrl);
      const caja = ajustarCaja(dim.w, dim.h, 20, 20);
      doc.addImage(logoActivo.dataUrl, logoActivo.formato, 105 - caja.w / 2, y, caja.w, caja.h);
      y += caja.h + 3;
    }
    doc.setTextColor(30, 30, 30);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(13);
    doc.text(entidad.razon_social || 'Reformas Ordoñez', 105, y, { align: 'center' });
    y += 7;
    doc.setDrawColor(...colorRgb);
    doc.setLineWidth(0.8);
    doc.line(margen, y, 210 - margen, y);
    y += 1.3;
    doc.line(margen, y, 210 - margen, y);
    doc.setLineWidth(0.2);
    y += 6;
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(15);
    doc.setTextColor(...colorRgb);
    doc.text(tituloDoc, 105, y, { align: 'center' });
    y += 5;
    if (p.titulo) {
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...GRIS_TEXTO);
      doc.text(p.titulo, 105, y, { align: 'center' });
      y += 4.5;
    }
    yCards = y + 8;
  } else if (plantilla === 'francesa') {
    let xTexto = margen;
    const y = 18;
    if (logoActivo) {
      const dim = await dimensionesImagen(logoActivo.dataUrl);
      const caja = ajustarCaja(dim.w, dim.h, 18, 18);
      doc.addImage(logoActivo.dataUrl, logoActivo.formato, margen, y - 12, caja.w, caja.h);
      xTexto = margen + caja.w + 5;
    }
    doc.setTextColor(30, 30, 30);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(11);
    doc.text(entidad.razon_social || 'Reformas Ordoñez', xTexto, y - 2);

    doc.setTextColor(...colorRgb);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(esOrientativo ? 17 : 24);
    doc.text(tituloDoc, 195, 18, { align: 'right' });
    let yTituloFr = 25;
    if (p.titulo) {
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...GRIS_TEXTO);
      doc.text(p.titulo, 195, yTituloFr, { align: 'right' });
      yTituloFr += 5.5;
    }
    yCards = 34;
  } else if (plantilla === 'minimalista') {
    let xTexto = margen;
    if (logoActivo) {
      const dim = await dimensionesImagen(logoActivo.dataUrl);
      const caja = ajustarCaja(dim.w, dim.h, 12, 12);
      doc.addImage(logoActivo.dataUrl, logoActivo.formato, margen, 8, caja.w, caja.h);
      xTexto = margen + caja.w + 4;
    }
    doc.setTextColor(60, 60, 60);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(9);
    doc.text((entidad.razon_social || 'Reformas Ordoñez').toUpperCase(), xTexto, 13);

    doc.setTextColor(...colorRgb);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(
      esOrientativo
        ? TAM_TITULO_DOC[configPlantilla.tamanoTituloDocumento] - 2
        : TAM_TITULO_DOC[configPlantilla.tamanoTituloDocumento],
    );
    doc.text(tituloDoc, 195, 13, { align: 'right' });
    let yTituloMin = 19;
    if (p.titulo) {
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setFontSize(TAM_TITULO_REFORMA[configPlantilla.tamanoTituloReforma]);
      doc.setTextColor(...GRIS_TEXTO);
      doc.text(p.titulo, 195, yTituloMin, { align: 'right' });
      yTituloMin += 5;
    }
    doc.setDrawColor(...GRIS_BORDE);
    doc.setLineWidth(0.3);
    doc.line(margen, 22, 210 - margen, 22);
    yCards = 28;
  } else if (plantilla === 'ejecutiva') {
    doc.setFillColor(...colorOscuroRgb);
    doc.rect(0, 0, 210, 34, 'F');
    doc.setFillColor(...colorSecundarioRgb);
    doc.rect(0, 34, 210, 3, 'F');

    let xTexto = margen;
    if (logoActivo) {
      const dim = await dimensionesImagen(logoActivo.dataUrl);
      const caja = ajustarCaja(dim.w, dim.h, 22, 22);
      doc.addImage(logoActivo.dataUrl, logoActivo.formato, margen, 6, caja.w, caja.h);
      xTexto = margen + caja.w + 6;
    }
    doc.setTextColor(255, 255, 255);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(13);
    doc.text(entidad.razon_social || 'Reformas Ordoñez', xTexto, 19);

    doc.setTextColor(255, 255, 255);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(esOrientativo ? 16 : 23);
    doc.text(tituloDoc, 195, 17, { align: 'right' });
    let yTituloEj = 24;
    if (p.titulo) {
      doc.setFontSize(9);
      doc.setFont(FUENTE_PDF, 'normal');
      doc.text(p.titulo, 195, yTituloEj, { align: 'right' });
      yTituloEj += 5;
    }
    yCards = 41;
  } else if (plantilla === 'creativa') {
    doc.setFillColor(...colorRgb);
    doc.rect(0, 0, 6, 297, 'F');
    doc.setFillColor(...colorSecundarioRgb);
    doc.rect(6, 0, 2, 297, 'F');

    let xTexto = margen + 3;
    const y = 16;
    if (logoActivo) {
      const dim = await dimensionesImagen(logoActivo.dataUrl);
      const caja = ajustarCaja(dim.w, dim.h, 22, 22);
      doc.addImage(logoActivo.dataUrl, logoActivo.formato, xTexto, y - 8, caja.w, caja.h);
      xTexto += caja.w + 6;
    }
    doc.setTextColor(30, 30, 30);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(13);
    doc.text(entidad.razon_social || 'Reformas Ordoñez', xTexto, y - 2);

    doc.setTextColor(...colorRgb);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(esOrientativo ? 13 : 19);
    doc.text(tituloDoc, 200, y, { align: 'right' });
    doc.setDrawColor(...colorSecundarioRgb);
    doc.setLineWidth(1);
    doc.line(160, y + 3, 200, y + 3);
    doc.setLineWidth(0.2);
    let yTituloCr = y + 9;
    if (p.titulo) {
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...GRIS_TEXTO);
      doc.text(p.titulo, 200, yTituloCr, { align: 'right' });
      yTituloCr += 5;
    }
    yCards = y + 16;
  } else {
    if (plantilla === 'moderna') {
      doc.setDrawColor(...colorRgb);
      doc.setLineWidth(1);
      doc.line(0, 28, 210, 28);
      doc.setLineWidth(0.2);
    } else {
      doc.setFillColor(...colorOscuroRgb);
      doc.rect(0, 0, 210, 30, 'F');
    }

    const colorPrincipal: [number, number, number] =
      plantilla === 'moderna' ? [30, 30, 30] : [255, 255, 255];

    let xTexto = margen;
    if (logoActivo) {
      const dim = await dimensionesImagen(logoActivo.dataUrl);
      const caja = ajustarCaja(dim.w, dim.h, 20, 20);
      doc.addImage(logoActivo.dataUrl, logoActivo.formato, margen, 5, caja.w, caja.h);
      xTexto = margen + caja.w + 6;
    }

    doc.setTextColor(...colorPrincipal);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(13);
    doc.text(entidad.razon_social || 'Reformas Ordoñez', xTexto, 17);

    doc.setTextColor(
      ...(plantilla === 'moderna' ? colorRgb : ([255, 255, 255] as [number, number, number])),
    );
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(esOrientativo ? 17 : 24);
    doc.text(tituloDoc, 195, 18, { align: 'right' });
    let yTituloCm = 25;
    if (p.titulo) {
      doc.setFontSize(9);
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setTextColor(...colorPrincipal);
      doc.text(p.titulo, 195, yTituloCm, { align: 'right' });
      yTituloCm += 5;
    }
    yCards = 38;
  }

  // ---- Bloque bajo la cabecera, encima de las tarjetas ----
  // En minimalista son los datos propios del presupuesto, en dos columnas: emisión/validez/IVA a
  // la izquierda, número/estado a la derecha. Los datos legales de la empresa se muestran en la
  // tarjeta "Emisor" (ver más abajo). El resto de plantillas mantiene una columna, una línea por dato.
  if (plantilla === 'minimalista') {
    const xDerDatos = margen + 95;
    doc.setFont(FUENTE_PDF, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...GRIS_TEXTO);

    let yIzqDatos = yCards;
    doc.text(`${t.emision}: ${p.fecha_emision ?? ''}`, margen, yIzqDatos);
    yIzqDatos += 4.5;
    doc.text(`${t.validez}: ${p.fecha_validez ?? ''}`, margen, yIzqDatos);
    yIzqDatos += 4.5;
    if (!esOrientativo) {
      doc.text(`${t.iva} : ${porcentajeIva(p.tipo_iva)}%`, margen, yIzqDatos);
      yIzqDatos += 4.5;
    }

    let yDerDatos = yCards;
    doc.text(`${t.numero}: ${p.numero ?? ''}`, xDerDatos, yDerDatos);
    yDerDatos += 4.5;
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setTextColor(...colorEstadoPdf(p.estado));
    doc.text(
      `${t.estado} : ${idioma === 'fr' ? (ESTADO_FR[p.estado] ?? p.estado) : p.estado}`,
      xDerDatos,
      yDerDatos,
    );
    doc.setFont(FUENTE_PDF, 'normal');
    doc.setTextColor(...GRIS_TEXTO);
    yDerDatos += 4.5;

    yCards = Math.max(yIzqDatos, yDerDatos) + 3;
  } else {
    const [direccionL1, direccionL2] = direccionEnDosLineas(entidad.direccion);
    const lineasCabecera = [
      direccionL1,
      direccionL2,
      entidad.telefono,
      entidad.web,
      entidad.identificador && `${labelCif}: ${entidad.identificador}`,
      entidad.identificador_extra &&
        (pais === 'Francia' ? `TVA: ${entidad.identificador_extra}` : entidad.identificador_extra),
    ].filter(Boolean) as string[];
    if (lineasCabecera.length > 0) {
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...GRIS_TEXTO);
      for (const linea of lineasCabecera) {
        doc.text(linea, margen, yCards);
        yCards += 4.5;
      }
      yCards += 3;
    }
  }

  // ---- Tarjetas cliente / presupuesto ----
  const altoCard = 46;
  doc.setDrawColor(...GRIS_BORDE);

  let yTabla: number;

  if (plantilla === 'francesa') {
    const xDer = 210 - margen;
    let yInfo = yCards;
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...GRIS_TEXTO);
    doc.text(t.cliente, xDer, yInfo, { align: 'right' });
    yInfo += 5.5;
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 30, 30);
    doc.text(p.cliente_nombre ?? '', xDer, yInfo, { align: 'right' });
    yInfo += 5;
    doc.setFont(FUENTE_PDF, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...GRIS_TEXTO);
    for (const dirLinea of direccionEnDosLineas(p.cliente_dir).filter(Boolean)) {
      const dirLineas = doc.splitTextToSize(dirLinea, 95);
      doc.text(dirLineas, xDer, yInfo, { align: 'right' });
      yInfo += dirLineas.length * 4.2;
    }
    if (p.cliente_dir_extra) {
      const dirExtraLineas = doc.splitTextToSize(p.cliente_dir_extra, 95);
      doc.text(dirExtraLineas, xDer, yInfo, { align: 'right' });
      yInfo += dirExtraLineas.length * 4.2;
    }
    yInfo += 1;
    if (p.cliente_tel) {
      doc.text(p.cliente_tel, xDer, yInfo, { align: 'right' });
      yInfo += 4.5;
    }
    if (p.cliente_email) {
      doc.text(p.cliente_email, xDer, yInfo, { align: 'right' });
      yInfo += 4.5;
    }
    yInfo += 3.5;

    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...GRIS_TEXTO);
    doc.text(t.datosDocumento, xDer, yInfo, { align: 'right' });
    yInfo += 5;
    doc.setFont(FUENTE_PDF, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 30, 30);
    doc.text(`${t.numero}: ${p.numero ?? ''}`, xDer, yInfo, { align: 'right' });
    yInfo += 5;
    doc.text(`${t.emision}: ${p.fecha_emision ?? ''}`, xDer, yInfo, { align: 'right' });
    yInfo += 5;
    doc.text(`${t.validez}: ${p.fecha_validez ?? ''}`, xDer, yInfo, { align: 'right' });
    yInfo += 5;
    if (!esOrientativo) {
      doc.text(`${t.iva} : ${porcentajeIva(p.tipo_iva)}%`, xDer, yInfo, { align: 'right' });
      yInfo += 5;
    }
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setTextColor(...colorEstadoPdf(p.estado));
    doc.text(
      `${t.estado} : ${idioma === 'fr' ? (ESTADO_FR[p.estado] ?? p.estado) : p.estado}`,
      xDer,
      yInfo,
      { align: 'right' },
    );
    doc.setFont(FUENTE_PDF, 'normal');
    doc.setTextColor(30, 30, 30);
    yInfo += 8;
    yTabla = yInfo;
  } else {
    const xIzq = margen;
    const xDerCard = margen + 95;

    const dibujarCliente = (x: number, y: number) => {
      doc.setFillColor(...colorClaroRgb);
      doc.roundedRect(x, y, 85, altoCard, 2, 2, 'FD');
      doc.setTextColor(...colorOscuroRgb);
      doc.setFont(FUENTE_PDF, 'bold');
      doc.setFontSize(8);
      doc.text(t.cliente, x + 4, y + 7);
      doc.setTextColor(30, 30, 30);
      doc.setFontSize(10);
      doc.text(p.cliente_nombre ?? '', x + 4, y + 14);
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setFontSize(8.5);
      doc.setTextColor(...GRIS_TEXTO);
      let yc = y + 20;
      for (const dirLinea of direccionEnDosLineas(p.cliente_dir).filter(Boolean)) {
        const dirLineas = doc.splitTextToSize(dirLinea, 77);
        doc.text(dirLineas, x + 4, yc);
        yc += dirLineas.length * 4.2;
      }
      if (p.cliente_dir_extra) {
        const dirExtraLineas = doc.splitTextToSize(p.cliente_dir_extra, 77);
        doc.text(dirExtraLineas, x + 4, yc);
        yc += dirExtraLineas.length * 4.2;
      }
      yc += 0.8;
      if (p.cliente_tel) {
        doc.text(p.cliente_tel, x + 4, yc);
        yc += 5;
      }
      if (p.cliente_email) doc.text(p.cliente_email, x + 4, yc);
    };

    if (plantilla === 'minimalista') {
      const dibujarEmisor = (x: number, y: number) => {
        doc.setFillColor(...colorClaroRgb);
        doc.roundedRect(x, y, 85, altoCard, 2, 2, 'FD');
        doc.setTextColor(...colorOscuroRgb);
        doc.setFont(FUENTE_PDF, 'bold');
        doc.setFontSize(8);
        doc.text(t.emisor, x + 4, y + 7);
        doc.setTextColor(30, 30, 30);
        doc.setFontSize(10);
        doc.text(entidad.razon_social || 'Reformas Ordoñez', x + 4, y + 14);
        doc.setFont(FUENTE_PDF, 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(...GRIS_TEXTO);
        let yy = y + 20;
        for (const dirLinea of direccionEnDosLineas(entidad.direccion).filter(Boolean)) {
          const dirLineas = doc.splitTextToSize(dirLinea, 77);
          doc.text(dirLineas, x + 4, yy);
          yy += dirLineas.length * 4.2;
        }
        if (entidad.telefono) {
          doc.text(entidad.telefono, x + 4, yy);
          yy += 5;
        }
        if (entidad.identificador) {
          doc.text(`${labelCif}: ${entidad.identificador}`, x + 4, yy);
          yy += 5;
        }
        if (entidad.identificador_extra) {
          doc.text(
            pais === 'Francia'
              ? `TVA: ${entidad.identificador_extra}`
              : entidad.identificador_extra,
            x + 4,
            yy,
          );
        }
      };

      if (configPlantilla.empresaClienteIzquierda) {
        dibujarEmisor(xIzq, yCards);
        dibujarCliente(xDerCard, yCards);
      } else {
        dibujarCliente(xIzq, yCards);
        dibujarEmisor(xDerCard, yCards);
      }
    } else {
      const dibujarDocumento = (x: number, y: number) => {
        doc.setFillColor(...colorClaroRgb);
        doc.roundedRect(x, y, 85, altoCard, 2, 2, 'FD');
        doc.setFont(FUENTE_PDF, 'bold');
        doc.setFontSize(8);
        doc.setTextColor(...colorOscuroRgb);
        doc.text(t.datosDocumento, x + 4, y + 7);
        doc.setFont(FUENTE_PDF, 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(30, 30, 30);
        doc.text(`${t.numero}: ${p.numero ?? ''}`, x + 4, y + 13);
        doc.text(`${t.emision}: ${p.fecha_emision ?? ''}`, x + 4, y + 19);
        doc.text(`${t.validez}: ${p.fecha_validez ?? ''}`, x + 4, y + 25);
        let yEstado = y + 31;
        if (!esOrientativo) {
          doc.text(`${t.iva} : ${porcentajeIva(p.tipo_iva)}%`, x + 4, yEstado);
          yEstado += 6;
        }
        doc.setFont(FUENTE_PDF, 'bold');
        doc.setTextColor(...colorEstadoPdf(p.estado));
        doc.text(
          `${t.estado} : ${idioma === 'fr' ? (ESTADO_FR[p.estado] ?? p.estado) : p.estado}`,
          x + 4,
          yEstado,
        );
        doc.setFont(FUENTE_PDF, 'normal');
        doc.setTextColor(30, 30, 30);
      };
      dibujarCliente(xIzq, yCards);
      dibujarDocumento(xDerCard, yCards);
    }
    yTabla = yCards + altoCard + 6;
  }

  if (esOrientativo) {
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(252, 211, 77);
    doc.roundedRect(margen, yTabla, anchoContenido, 8, 1.5, 1.5, 'FD');
    doc.setFont(FUENTE_PDF, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(146, 64, 14);
    doc.text(NOTA_ORIENTATIVO[idioma], margen + 3, yTabla + 5.5);
    doc.setTextColor(30, 30, 30);
    yTabla += 12;
  }

  // ---- Tabla de líneas ----
  const pct = porcentajeIva(p.tipo_iva);
  const colTabla = configPlantilla.columnas;
  // En orientativo el precio siempre es sin IVA por normativa — no tiene sentido mostrar
  // "Total con Impuestos" (induciría a error sobre un importe que aún no aplica).
  const mostrarTotalImpuestos = !esOrientativo;
  const cabecerasTabla = [t.columnas[0], t.columnas[1]];
  if (colTabla.unidad) cabecerasTabla.push(t.columnas[3]);
  cabecerasTabla.push(t.columnas[4], t.columnas[5], t.columnas[6]);
  if (mostrarTotalImpuestos) cabecerasTabla.push(t.columnas[7]);

  const idxDesignacion = 1;
  const idxNumerica = colTabla.unidad ? 3 : 2;
  const ANCHO_NUM = 8;
  // En orientativo no hay "forfait" y la cantidad está limitada a 2 dígitos (máx. 99) — unidad y
  // cantidad pueden ir más estrechas, dejando ese ancho libre para precio y total (que muestran un
  // rango "505.00 – 1292.00 €" y necesitan más espacio para no partirse en dos líneas).
  const ANCHO_UNIDAD = esOrientativo ? 10 : 14;
  const ANCHO_CANT = esOrientativo ? 8 : 10;
  const ANCHO_PRECIO = esOrientativo ? 37 : 28;
  const ANCHO_TOTAL = esOrientativo ? 35 : 24;
  const ANCHO_TOTAL_IMP = 28;
  const anchoDesignacion =
    anchoContenido -
    ANCHO_NUM -
    (colTabla.unidad ? ANCHO_UNIDAD : 0) -
    ANCHO_CANT -
    ANCHO_PRECIO -
    ANCHO_TOTAL -
    (mostrarTotalImpuestos ? ANCHO_TOTAL_IMP : 0);
  const anchoTextoDesignacion = anchoDesignacion - 3;

  const anchoLineaH = configPlantilla.tabla.lineas ? 0.1 : 0;
  const anchoLineaV = configPlantilla.tabla.lineasVerticales ? 0.1 : 0;
  const lineWidthTabla = {
    top: anchoLineaH,
    bottom: anchoLineaH,
    left: anchoLineaV,
    right: anchoLineaV,
  };

  autoTable(doc, {
    startY: yTabla,
    // bottom: 27 reserva hasta y=270 (297 - 27) — el mismo límite que usan más abajo el bloque de
    // seguro, el pie de página y los T&C — para que ninguna fila entre en la franja del pie fijo
    // (mensaje de agradecimiento a y=280, línea a y=285, paginación a y=291).
    margin: { left: margen, right: margen, top: margen, bottom: 27 },
    // Por defecto autoTable puede partir una fila muy alta entre dos páginas (dibuja lo que cabe
    // y "continúa" el resto en la siguiente) — pero didDrawCell de abajo dibuja siempre el
    // contenido completo de la celda de una vez, sin saber de ese reparto, así que una fila con
    // mucho texto quedaba cortada contra el pie de página en vez de pasar entera a la página
    // siguiente. 'avoid' fuerza a que la fila entera se mueva de bloque si no cabe.
    rowPageBreak: 'avoid',
    head: [cabecerasTabla],
    body: p.lineas.map((l, i) => {
      const max = totalLineaMax(l, pct);
      const fila: string[] = [String(i + 1), formatearUnidadTexto(l.designacion)];
      if (colTabla.unidad) fila.push(formatearUnidadTexto(l.unidad));
      fila.push(
        String(l.cantidad),
        esOrientativo
          ? formatearRangoPrecio(l.precio_unit, l.precio_unit_max ?? l.precio_unit)
          : formatearPrecio(l.precio_unit),
        l.es_incluido
          ? t.incluido
          : esOrientativo
            ? formatearRangoPrecio(l.total_sin_iva, max.sinIva)
            : formatearPrecio(l.total_sin_iva),
      );
      if (mostrarTotalImpuestos)
        fila.push(l.es_incluido ? t.incluido : formatearPrecio(l.total_con_iva));
      return fila;
    }),
    styles: { font: FUENTE_PDF, lineWidth: lineWidthTabla, lineColor: GRIS_BORDE, valign: 'top' },
    headStyles: configPlantilla.tabla.encabezadoColoreado
      ? { fillColor: colorRgb, textColor: 255, fontStyle: 'bold', fontSize: 8.5 }
      : {
          fillColor: [255, 255, 255],
          textColor: GRIS_TEXTO,
          fontStyle: 'bold',
          fontSize: 8.5,
          lineWidth: { top: 0, bottom: 0.3, left: anchoLineaV, right: anchoLineaV },
          lineColor: [17, 24, 39],
        },
    bodyStyles: { fontSize: 8.5, textColor: [30, 30, 30] },
    ...(configPlantilla.tabla.filasIntercaladas
      ? { alternateRowStyles: { fillColor: colorClaroRgb } }
      : {}),
    columnStyles: {
      0: { halign: 'right', cellWidth: ANCHO_NUM },
      [idxDesignacion]: { cellWidth: anchoDesignacion },
      ...(colTabla.unidad ? { 2: { cellWidth: ANCHO_UNIDAD } } : {}),
      [idxNumerica]: { halign: 'right', cellWidth: ANCHO_CANT },
      [idxNumerica + 1]: { halign: 'right', cellWidth: ANCHO_PRECIO },
      [idxNumerica + 2]: { halign: 'right', cellWidth: ANCHO_TOTAL },
      ...(mostrarTotalImpuestos
        ? { [idxNumerica + 3]: { halign: 'right', cellWidth: ANCHO_TOTAL_IMP } }
        : {}),
    },
    didParseCell: (data) => {
      // Alineación forzada de encabezados (izquierda/centro/derecha) — 'auto' deja la alineación
      // por columna de columnStyles tal cual (que tiene prioridad sobre headStyles.halign).
      if (data.section === 'head') {
        const alineacion = configPlantilla.tabla.alineacionEncabezado;
        if (alineacion !== 'auto') data.cell.styles.halign = HALIGN_DESDE_ALINEACION[alineacion];
        return;
      }
      if (data.section !== 'body' || data.column.index !== idxDesignacion) return;
      const l = p.lineas[data.row.index];
      if (!l) return;
      // splitTextToSize mide con la fuente/tamaño activos en `doc` en este momento — deben
      // coincidir exactamente con los que usa didDrawCell al dibujar. En vez de convertir el
      // recuento de líneas en un array de celdas vacías (autoTable calcularía la altura con el
      // fontSize de bodyStyles, que no es el real y con descripciones largas queda por debajo de
      // lo que didDrawCell dibuja de verdad, así la fila invade el pie de página en vez de saltar),
      // se calcula aquí la altura real en mm con la misma geometría que usa didDrawCell
      // (LINE_H por línea) y se fuerza directamente vía minCellHeight.
      const LINE_H = 3.6;
      const GAP_TIPO_DESC = 1.2; // aire extra entre el tipo de servicio y la descripción — sin esto quedan pegados
      let lineas = 0;
      let alturaExtra = 0;
      if (colTabla.referencia && l.referencia) lineas += 1;
      doc.setFont(FUENTE_PDF, 'bold');
      doc.setFontSize(9.5);
      lineas += doc.splitTextToSize(
        formatearUnidadTexto(l.designacion) || '—',
        anchoTextoDesignacion,
      ).length;
      if (colTabla.descripcion && l.tipo_servicio && l.tipo_servicio !== '—') {
        lineas += 1;
        if (l.descripcion) alturaExtra += GAP_TIPO_DESC;
      }
      if (colTabla.descripcion && l.descripcion) {
        doc.setFontSize(7.5);
        for (const bloque of parsearTextoEnriquecido(formatearUnidadTexto(l.descripcion))) {
          doc.setFont(FUENTE_PDF, estiloFuente(bloque.negrita, bloque.cursiva));
          lineas += doc.splitTextToSize(
            bloque.texto,
            anchoTextoDesignacion - (bloque.tipo === 'lista' ? 2 : 0),
          ).length;
        }
      }
      doc.setFont(FUENTE_PDF, 'normal');
      data.cell.styles.minCellHeight = 4.5 + Math.max(lineas, 1) * LINE_H + alturaExtra + 2;
      data.cell.text = [''];
    },
    didDrawCell: (data) => {
      if (data.section !== 'body' || data.column.index !== idxDesignacion) return;
      const l = p.lineas[data.row.index];
      if (!l) return;
      const x = data.cell.x + data.cell.padding('left');
      const LINE_H = 3.6;
      const GAP_TIPO_DESC = 1.2; // aire extra entre el tipo de servicio y la descripción — sin esto quedan pegados
      let ty = data.cell.y + 4.5;
      if (colTabla.referencia && l.referencia) {
        doc.setFont(FUENTE_PDF, 'normal');
        doc.setFontSize(6.5);
        doc.setTextColor(...GRIS_TEXTO);
        doc.text(l.referencia.toUpperCase(), x, ty);
        ty += LINE_H;
      }
      doc.setFont(FUENTE_PDF, 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 30, 30);
      const desigLineas = doc.splitTextToSize(
        formatearUnidadTexto(l.designacion) || '—',
        anchoTextoDesignacion,
      );
      doc.text(desigLineas, x, ty);
      ty += desigLineas.length * LINE_H;
      if (colTabla.descripcion && l.tipo_servicio && l.tipo_servicio !== '—') {
        doc.setFont(FUENTE_PDF, 'italic');
        doc.setFontSize(7.5);
        doc.setTextColor(...GRIS_TEXTO);
        doc.text(l.tipo_servicio, x, ty);
        ty += LINE_H;
        if (l.descripcion) ty += GAP_TIPO_DESC;
      }
      if (colTabla.descripcion && l.descripcion) {
        doc.setFontSize(7.5);
        doc.setTextColor(...GRIS_TEXTO);
        for (const bloque of parsearTextoEnriquecido(formatearUnidadTexto(l.descripcion))) {
          const anchoBloque = anchoTextoDesignacion - (bloque.tipo === 'lista' ? 2 : 0);
          const xBloque = x + (bloque.tipo === 'lista' ? 2 : 0);
          const subLineas = doc.splitTextToSize(bloque.texto, anchoBloque);
          doc.setFont(FUENTE_PDF, estiloFuente(bloque.negrita, bloque.cursiva));
          doc.text(subLineas, xBloque, ty);
          ty += subLineas.length * LINE_H;
        }
      }
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setTextColor(30, 30, 30);
    },
  });

  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;

  // El bloque de resumen/firma/plan de pago tiene una altura fija (~70mm en la columna de la
  // firma) que jsPDF no pagina automáticamente como sí hace autoTable — si no cabe entera se
  // cortaba contra el borde inferior de la página. Si no queda sitio, se pasa a una nueva página.
  if (y > 210) {
    doc.addPage();
    y = 20;
  }

  // ---- Resumen de pago (izquierda) + Plan de pago / Forma de pago (derecha) ----
  const { totalSinIva, totalConIva } = calcularTotales(p.lineas);
  const rangoTotales = esOrientativo ? calcularTotalesRango(p.lineas, pct) : null;

  // gapCol=6 para que anchoCol coincida exactamente con el de generarPdfFactura.ts (misma tabla
  // de plan de pago, mismo ancho en ambos documentos — antes divergían en 2mm).
  const gapCol = 6;
  const anchoCol = (anchoContenido - gapCol) / 2;
  // El preview (DocumentoPreview.tsx vía PresupuestoPreview.tsx) ya respeta este ajuste de
  // Configuración → Plantillas; el PDF descargado lo ignoraba y siempre ponía plan de pago a la
  // izquierda, así que preview y PDF final podían no coincidir (bug real corregido 2026-08-12).
  const xPlanForma = configPlantilla.planPagoIzquierda ? margen : margen + anchoCol + gapCol;
  const xResumenFirma = configPlantilla.planPagoIzquierda ? margen + anchoCol + gapCol : margen;

  // Resumen de pago + firma (derecha) y plan de pago + condiciones de pago + datos bancarios
  // (izquierda) se tratan como UN bloque único de cara al salto de página — antes cada trozo
  // decidía su propio salto por separado, así que el bloque podía partirse a caballo entre dos
  // páginas (reportado por Gabriel 2026-09-09, caso real P-2026-0053: condiciones de pago y datos
  // bancarios saltaban solos a la página 2 dejando media página vacía debajo, y la Nota de después
  // volvía a saltar a una TERCERA página porque comparaba su posición contra la `y` de la columna
  // derecha, que se había quedado calculada en la página 1). Se estima aquí la altura de cada
  // columna con las mismas fórmulas que las usan más abajo para dibujar (sin dibujar nada todavía)
  // y, si el bloque completo no cabe en lo que queda de página, se pasa a la siguiente ANTES de
  // pintar una sola columna — así las dos arrancan siempre en la misma página.
  let alturaColDerecha = 26 + 6; // caja de resumen de pago + gap
  if (esOrientativo) {
    alturaColDerecha += doc.splitTextToSize(t.notaSinIva, anchoCol).length * 3.6 + 2;
  }
  if (mencionIvaReducida(p.tipo_iva)) alturaColDerecha += 6;
  alturaColDerecha += 4;
  if (!esOrientativo) alturaColDerecha += 32; // caja de firma

  let alturaColIzquierda = 0;
  if (p.plan_pago.length > 0) {
    // Estimación conservadora (mismo criterio que condiciones de pago/datos bancarios más abajo):
    // las filas del plan de pago son etiquetas cortas y en la práctica casi nunca envuelven a 2
    // líneas, pero se mide por si acaso en vez de asumir 1 línea siempre.
    const anchoConcepto = anchoCol - 14 - 24; // ancho total menos las columnas fijas de % e importe
    alturaColIzquierda += 9; // cabecera de la tabla
    for (const plazo of p.plan_pago) {
      alturaColIzquierda +=
        Math.max(1, doc.splitTextToSize(plazo.concepto, anchoConcepto).length) * 4.5 + 3;
    }
    alturaColIzquierda += 10; // mismo gap que "+ 10" tras la tabla al dibujarla de verdad
  }
  if (
    condicionesPago &&
    (condicionesPago.delai || condicionesPago.penalizacion || condicionesPago.medio)
  ) {
    let altoCond = 11;
    for (const valor of [
      condicionesPago.delai,
      condicionesPago.penalizacion,
      condicionesPago.medio,
    ]) {
      if (valor) altoCond += 4 + doc.splitTextToSize(valor, anchoCol).length * 4 + 2;
    }
    alturaColIzquierda += altoCond;
  }
  if (entidad.iban) {
    const numCampos = [entidad.nombre_titular, entidad.iban, entidad.bic, entidad.banco].filter(
      Boolean,
    ).length;
    alturaColIzquierda += 11 + numCampos * 5.5;
  }

  if (y + Math.max(alturaColDerecha, alturaColIzquierda) > 270) {
    doc.addPage();
    y = 20;
  }

  // Página donde arranca el resumen de pago con los datos bancarios — el mensaje de agradecimiento
  // solo debe pintarse a partir de aquí (nunca en las páginas de líneas del presupuesto). Se captura
  // aquí, DESPUÉS de los dos saltos de página posibles de arriba (el de `y > 210` y el de este mismo
  // bloque), no antes — capturarla antes de este segundo salto dejaba `paginaResumenPago` apuntando a
  // la página vieja cuando solo el segundo salto se disparaba, y el campo de firma de Documenso
  // (que reutiliza esta página) se enviaba a la página equivocada aunque el recuadro se dibujara bien
  // en la nueva (bug real: P-2026-0064, hallado 2026-09-15 comparando con P-2026-0063 en local).
  const paginaResumenPago = totalPaginasPdf(doc);
  const yInicioColumnas = y;

  // Derecha: resumen de pago
  doc.setFillColor(...colorClaroRgb);
  doc.setDrawColor(...GRIS_BORDE);
  doc.roundedRect(xResumenFirma, y, anchoCol, 26, 2, 2, 'FD');
  doc.setFont(FUENTE_PDF, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...GRIS_TEXTO);
  if (rangoTotales) {
    // Orientativo: nunca se muestra un importe "con IVA" — por normativa el IVA se determina en
    // el presupuesto normal tras la visita técnica. Las dos cifras (Base y TOTAL) son siempre sin
    // IVA, calculadas directamente de cantidad × precio de cada línea (no dependen del tipo de
    // IVA guardado) — la nota de debajo aclara que el IVA no está incluido.
    const rangoSinIva = formatearRangoPrecio(
      rangoTotales.totalSinIvaMin,
      rangoTotales.totalSinIvaMax,
    );
    doc.text(t.totalSinIva, xResumenFirma + 4, y + 10);
    doc.text(rangoSinIva, xResumenFirma + anchoCol - 4, y + 10, { align: 'right' });
    doc.setDrawColor(...GRIS_BORDE);
    doc.line(xResumenFirma + 4, y + 16, xResumenFirma + anchoCol - 4, y + 16);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...colorRgb);
    doc.text(t.totalOrientativo, xResumenFirma + 4, y + 23);
    doc.text(rangoSinIva, xResumenFirma + anchoCol - 4, y + 23, { align: 'right' });
  } else {
    doc.text(t.totalSinIva, xResumenFirma + 4, y + 7);
    doc.text(formatearPrecio(totalSinIva), xResumenFirma + anchoCol - 4, y + 7, { align: 'right' });
    doc.text(`${t.iva} (${porcentajeIva(p.tipo_iva)}%)`, xResumenFirma + 4, y + 13);
    doc.text(formatearPrecio(totalConIva - totalSinIva), xResumenFirma + anchoCol - 4, y + 13, {
      align: 'right',
    });
    doc.setDrawColor(...GRIS_BORDE);
    doc.line(xResumenFirma + 4, y + 16, xResumenFirma + anchoCol - 4, y + 16);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...colorRgb);
    doc.text(t.total, xResumenFirma + 4, y + 23);
    doc.text(formatearPrecio(totalConIva), xResumenFirma + anchoCol - 4, y + 23, {
      align: 'right',
    });
  }

  let yResumenFirma = y + 26 + 6;

  if (esOrientativo) {
    doc.setFont(FUENTE_PDF, 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(...GRIS_TEXTO);
    const notaLineas = doc.splitTextToSize(t.notaSinIva, anchoCol);
    doc.text(notaLineas, xResumenFirma + anchoCol, yResumenFirma, { align: 'right' });
    yResumenFirma += notaLineas.length * 3.6 + 2;
  }

  const mencionIva = mencionIvaReducida(p.tipo_iva);
  if (mencionIva) {
    doc.setFont(FUENTE_PDF, 'italic');
    doc.setFontSize(7.5);
    doc.setTextColor(...GRIS_TEXTO);
    doc.text(mencionIva, xResumenFirma + anchoCol, yResumenFirma, { align: 'right' });
    yResumenFirma += 6;
  }

  yResumenFirma += 4;

  // Derecha: firma (debajo del resumen de pago)
  if (!esOrientativo) {
    doc.setDrawColor(...GRIS_BORDE);
    doc.roundedRect(xResumenFirma, yResumenFirma, anchoCol, 32, 2, 2);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...colorRgb);
    doc.text(t.firma, xResumenFirma + 4, yResumenFirma + 7);

    // Mismo rectángulo donde se pinta la firma manual (firma_base64) — se reutiliza como
    // posición del campo de firma en Documenso para que ambos métodos firmen en el mismo sitio.
    cajaFirmaDocumenso = {
      pagina: paginaResumenPago,
      x: xResumenFirma + 4,
      y: yResumenFirma + 10,
      width: 55,
      height: 18,
    };

    if (p.firmado && p.firma_base64) {
      doc.addImage(p.firma_base64, 'PNG', xResumenFirma + 4, yResumenFirma + 10, 55, 18);
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...GRIS_TEXTO);
      doc.text(
        doc.splitTextToSize(
          `${t.firmadoPor} ${p.firma_nombre ?? ''} — ${p.firma_fecha?.slice(0, 10) ?? ''}`,
          anchoCol - 8,
        ),
        xResumenFirma + 4,
        yResumenFirma + 30,
      );
    } else {
      doc.setFont(FUENTE_PDF, 'italic');
      doc.setFontSize(9);
      doc.setTextColor(...GRIS_TEXTO);
      doc.text(t.pendienteFirma, xResumenFirma + 4, yResumenFirma + 20);
    }
    yResumenFirma += 32;

    // Enlace de firma digital, debajo del recuadro completo (nunca dentro, para no competir con
    // "Pendiente de firma del cliente") — solo si ya existe el enlace de Documenso y no está firmado.
    if (!p.firmado && p.documenso_signing_url) {
      const yEnlace = yResumenFirma + 5;
      doc.setFont(FUENTE_PDF, 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(...colorRgb);
      doc.textWithLink(t.firmarAqui, xResumenFirma + 4, yEnlace, { url: p.documenso_signing_url });
      const anchoEnlace = doc.getTextWidth(t.firmarAqui);
      doc.setDrawColor(...colorRgb);
      doc.setLineWidth(0.2);
      doc.line(xResumenFirma + 4, yEnlace + 0.8, xResumenFirma + 4 + anchoEnlace, yEnlace + 0.8);
      yResumenFirma = yEnlace + 4;
    }
  }

  // Izquierda: plan de pago
  let yPlanForma = yInicioColumnas;
  if (p.plan_pago.length > 0) {
    autoTable(doc, {
      startY: yPlanForma,
      margin: { left: xPlanForma, right: 210 - xPlanForma - anchoCol },
      tableWidth: anchoCol,
      head: [[t.planPago, ...t.columnasPago.slice(1)]],
      body: p.plan_pago.map((plazo) => [
        plazo.concepto,
        `${plazo.porcentaje}%`,
        formatearPrecio(plazo.importe),
      ]),
      // valign 'middle' — por defecto autoTable alinea arriba, y con un concepto largo que ocupa
      // varias líneas el % y el importe (una sola línea) quedaban pegados al borde superior de la
      // fila en vez de centrados (reportado 2026-08-11). cellWidth fijo en % e importe para que
      // ninguno de los dos tenga que partirse en dos líneas ("33,33%" no cabía en 10mm — reportado
      // 2026-08-14) — el concepto es el único que se ajusta al ancho restante.
      styles: {
        font: FUENTE_PDF,
        lineWidth: configPlantilla.tabla.lineas ? 0.1 : 0,
        lineColor: GRIS_BORDE,
        valign: 'middle',
      },
      headStyles: {
        fillColor: colorClaroRgb,
        textColor: colorOscuroRgb,
        fontStyle: 'bold',
        fontSize: 8.5,
      },
      bodyStyles: { fontSize: 8.5, textColor: [30, 30, 30] },
      columnStyles: {
        1: { halign: 'right', cellWidth: 14 },
        2: { halign: 'right', cellWidth: 24 },
      },
    });
    yPlanForma =
      (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 10;
  }

  // Izquierda: condiciones de pago (encima de forma de pago) — sin caja, en blanco
  if (
    condicionesPago &&
    (condicionesPago.delai || condicionesPago.penalizacion || condicionesPago.medio)
  ) {
    const camposCond: [string, string][] = [];
    if (condicionesPago.delai)
      camposCond.push([
        idioma === 'fr' ? 'Délai de paiement' : 'Plazo de pago',
        condicionesPago.delai,
      ]);
    if (condicionesPago.penalizacion)
      camposCond.push([
        idioma === 'fr' ? 'Pénalité de retard' : 'Penalización por retraso',
        condicionesPago.penalizacion,
      ]);
    if (condicionesPago.medio)
      camposCond.push([
        idioma === 'fr' ? 'Moyens de paiement' : 'Medio de pago',
        condicionesPago.medio,
      ]);

    // Igual que el bloque de nota/seguro más abajo: si el bloque no cabe entero en lo que queda
    // de página, se pasa a una nueva en vez de dejarlo pintado a caballo entre el contenido y el
    // pie de página fijo (era el bug reportado: "forma de pago" se veía cortado abajo del todo).
    doc.setFont(FUENTE_PDF, 'normal');
    doc.setFontSize(7.5);
    let altoCond = 11;
    for (const [, valor] of camposCond) {
      altoCond += 4 + doc.splitTextToSize(valor, anchoCol).length * 4 + 2;
    }
    if (yPlanForma + altoCond > 270) {
      doc.addPage();
      yPlanForma = 20;
    }

    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...colorRgb);
    doc.text(
      idioma === 'fr' ? 'Conditions de paiement' : 'Condiciones de pago',
      xPlanForma,
      yPlanForma + 4,
    );
    let yCond = yPlanForma + 11;
    for (const [label, valor] of camposCond) {
      doc.setFont(FUENTE_PDF, 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 30, 30);
      doc.text(label, xPlanForma, yCond);
      yCond += 4;
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setTextColor(...GRIS_TEXTO);
      const lineasValor = doc.splitTextToSize(valor, anchoCol);
      doc.text(lineasValor, xPlanForma, yCond);
      yCond += lineasValor.length * 4 + 2;
    }
    yPlanForma = yCond + 2;
  }

  // Izquierda: forma de pago (titular / IBAN / BIC / banco) — sin caja, en blanco
  if (entidad.iban) {
    const camposBanco = [
      entidad.nombre_titular && [`${t.titular}: `, entidad.nombre_titular],
      ['IBAN: ', entidad.iban],
      entidad.bic && ['BIC: ', entidad.bic],
      entidad.banco && [`${t.banco}: `, entidad.banco],
    ].filter(Boolean) as [string, string][];

    const altoBanco = 11 + camposBanco.length * 5.5;
    if (yPlanForma + altoBanco > 270) {
      doc.addPage();
      yPlanForma = 20;
    }

    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...colorRgb);
    doc.text(t.formaPago, xPlanForma, yPlanForma + 4);
    doc.setFontSize(8.5);
    camposBanco.forEach(([etiqueta, valor], i) => {
      const yLinea = yPlanForma + 11 + i * 5.5;
      doc.setFont(FUENTE_PDF, 'bold');
      doc.setTextColor(...colorRgb);
      doc.text(etiqueta, xPlanForma, yLinea);
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setTextColor(30, 30, 30);
      // +1mm además del ancho medido — el espacio final de "etiqueta" no siempre se mide con
      // fiabilidad y el valor quedaba pegado a los dos puntos en algunos casos.
      doc.text(valor, xPlanForma + doc.getTextWidth(etiqueta) + 1, yLinea);
    });
    yPlanForma += 11 + camposBanco.length * 5.5;
  }

  y = Math.max(yResumenFirma, yPlanForma) + 4;

  // ---- Seguro y garantía ----
  // En Francia, el seguro de obra es la "garantie décennale" — legalmente incluye estas 3
  // coberturas. Se aclara solo en documentos franceses; en España no aplica este concepto.
  if (entidad.seguro || entidad.num_attestation) {
    const esFrancia = pais === 'Francia';
    const lineaSeguro = [
      entidad.seguro,
      entidad.num_attestation &&
        (esFrancia ? `Police n° ${entidad.num_attestation}` : `Nº ${entidad.num_attestation}`),
    ]
      .filter(Boolean)
      .join('   ·   ');
    const lineasSeguro = doc.splitTextToSize(lineaSeguro, anchoContenido - 8);
    const alto = esFrancia
      ? 15 + lineasSeguro.length * 4.2 + DECENNALE_BULLETS_FR.length * 4 + 4
      : 20;

    if (y + alto > 270) {
      doc.addPage();
      y = 20;
    }
    doc.setFillColor(...colorClaroRgb);
    doc.setDrawColor(...GRIS_BORDE);
    doc.roundedRect(margen, y, anchoContenido, alto, 2, 2, 'FD');
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...colorRgb);
    doc.text(esFrancia ? 'GARANTIE DÉCENNALE' : t.seguro, margen + 4, y + 7);
    doc.setFont(FUENTE_PDF, 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(30, 30, 30);
    doc.text(lineasSeguro, margen + 4, y + 13);
    let ySeguro = y + 13 + lineasSeguro.length * 4.2;
    if (esFrancia) {
      doc.setFontSize(7.5);
      doc.setTextColor(...GRIS_TEXTO);
      for (const bullet of DECENNALE_BULLETS_FR) {
        doc.text(`•  ${bullet}`, margen + 4, ySeguro);
        ySeguro += 4;
      }
    }
    y += alto + 8;
  }

  // ---- Nota adicional (opcional) ----
  if (p.nota) {
    if (y + 12 > 270) {
      doc.addPage();
      y = 20;
    }
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...colorRgb);
    doc.text(t.nota, margen, y + 4);
    y += 9;
    doc.setFontSize(8.5);
    for (const bloque of parsearTextoEnriquecido(p.nota)) {
      const indent = bloque.tipo === 'lista' ? 2 : 0;
      const lineas = doc.splitTextToSize(bloque.texto, anchoContenido - indent);
      const altoBloque = lineas.length * 5 + 3;
      if (y + altoBloque > 270) {
        doc.addPage();
        y = 20;
      }
      doc.setFont(FUENTE_PDF, estiloFuente(bloque.negrita, bloque.cursiva));
      doc.setTextColor(30, 30, 30);
      doc.text(lineas, margen + indent, y);
      y += altoBloque;
    }
    doc.setFont(FUENTE_PDF, 'normal');
    y += 4;
  }

  // Mensaje de agradecimiento — se pinta como pie de página fijo en cada página (ver más abajo),
  // tanto en la del presupuesto como en la de términos y condiciones.
  const mensajeGracias = idioma === 'fr' ? config?.mensaje_gracias_fr : config?.mensaje_gracias_es;

  // ---- Pie de página personalizado ----
  if (configPlantilla.piePagina) {
    let yPie = esOrientativo ? y + 10 : y + 40;
    if (yPie > 270) {
      doc.addPage();
      yPie = 20;
    }
    doc.setFont(FUENTE_PDF, 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...GRIS_TEXTO);
    doc.text(doc.splitTextToSize(configPlantilla.piePagina, anchoContenido), 105, yPie, {
      align: 'center',
    });
  }

  // ---- Términos y condiciones ----
  // Si el presupuesto trae unos términos propios (pestaña "Condiciones"), sustituyen a los
  // generales de Configuración solo para este documento.
  const tcCrudo =
    p.terminos_condiciones ||
    (esOrientativo
      ? idioma === 'fr'
        ? config?.tc_fr_orientativo || config?.tc_fr
        : config?.tc_es_orientativo || config?.tc_es
      : idioma === 'fr'
        ? config?.tc_fr
        : config?.tc_es);
  if (tcCrudo && (opciones?.incluirTyC ?? true)) {
    const tc = renderizarTC(tcCrudo, p.plan_pago, idioma, {
      fechaEmision: p.fecha_emision,
      fechaValidez: p.fecha_validez,
      diasValidez,
    });
    const { fontSize: fontSizeTc, lineHeight: lineHeightTc } = tamanoFuenteTC(config?.tc_tamano);
    const dibujarCabeceraTC = () => {
      doc.addPage();
      doc.setFillColor(...colorOscuroRgb);
      doc.rect(0, 0, 210, 18, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont(FUENTE_PDF, 'bold');
      doc.setFontSize(11);
      doc.text(t.tyc, margen, 12);
      doc.setTextColor(30, 30, 30);
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setFontSize(fontSizeTc);
    };
    dibujarCabeceraTC();

    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(fontSizeTc);
    doc.text(`${t.validez}: ${p.fecha_validez ?? '—'}`, margen, 23);
    doc.setFont(FUENTE_PDF, 'normal');

    // Deja hueco por debajo (el mensaje de agradecimiento y el pie de página fijos se dibujan a
    // partir de y=280 en cada página) — si un bloque no cabe entero, pasa a una página nueva en
    // vez de seguir escribiendo fuera del área visible.
    const yTcMax = 270;
    let yTc = 36;
    for (const bloque of parsearTextoEnriquecido(tc)) {
      const indent = bloque.tipo === 'lista' ? 2 : 0;
      const lineas = doc.splitTextToSize(bloque.texto, anchoContenido - indent);
      const altoBloque = lineas.length * lineHeightTc + 3;
      if (yTc + altoBloque > yTcMax) {
        dibujarCabeceraTC();
        yTc = 30;
      }
      doc.setFont(FUENTE_PDF, estiloFuente(bloque.negrita, bloque.cursiva));
      doc.text(lineas, margen + indent, yTc);
      yTc += altoBloque;
    }
    doc.setFont(FUENTE_PDF, 'normal');
  }

  // ---- Pie de página ----
  if (opciones?.incluirPie ?? true) {
    const totalPaginas = totalPaginasPdf(doc);
    const primeraPaginaConPie = incluirPortada ? 2 : 1;
    for (let i = primeraPaginaConPie; i <= totalPaginas; i++) {
      doc.setPage(i);
      if (mensajeGracias && i >= paginaResumenPago) {
        doc.setFont(FUENTE_PDF, 'italic');
        doc.setFontSize(11);
        doc.setTextColor(...colorRgb);
        doc.text(doc.splitTextToSize(mensajeGracias, anchoContenido), 105, 280, {
          align: 'center',
        });
      }
      piePaginaNumerado(doc, margen, entidad.razon_social ?? '', i, totalPaginas, t.pagina);
    }
  }

  return { doc, cajaFirma: cajaFirmaDocumenso };
}
