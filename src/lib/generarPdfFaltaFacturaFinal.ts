import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { cargarConfigCompleta, urlABase64, dimensionesImagen, ajustarCaja, GRIS_BORDE, GRIS_TEXTO, hexARgb, totalPaginasPdf, piePaginaNumerado } from './pdfEmpresa';
import { configPlantillaDesde } from '../modules/finanzas/DocumentoPreview';
import { registrarFuentePoppins, FUENTE_PDF } from './fuentePdf';
import { formatearPrecio } from '../modules/finanzas/lineas';

export type FilaFaltaFinal = {
  numero: string;
  cliente: string;
  direccion: string;
  obra: string;
  pais: 'FR' | 'ES';
  total: number;
  cobrado: number;
  pendiente: number;
};

export type IdiomaListado = 'es' | 'fr';

export const TEXTOS_FALTA_FINAL = {
  es: {
    titulo: 'Presupuestos con factura final pendiente',
    generado: (f: string) => `Generado el ${f} · aceptados con algún cobro y sin factura final emitida`,
    presupuestos: 'Presupuestos',
    total: 'Total con IVA',
    cobrado: 'Cobrado',
    pendiente: 'Pendiente',
    presupuesto: 'Presupuesto',
    cliente: 'Cliente',
    direccion: 'Dirección',
    obra: 'Obra',
    pais: 'País',
    pct: '% cobrado',
    subtotal: 'Subtotal',
    totalGeneral: 'Total',
    paises: { FR: 'Francia', ES: 'España' },
    pagina: 'Página',
    locale: 'es',
  },
  fr: {
    titulo: 'Devis en attente de facture finale',
    generado: (f: string) => `Édité le ${f} · devis acceptés avec un acompte encaissé et sans facture finale`,
    presupuestos: 'Devis',
    total: 'Total TTC',
    cobrado: 'Encaissé',
    pendiente: 'Reste à encaisser',
    presupuesto: 'Devis',
    cliente: 'Client',
    direccion: 'Adresse',
    obra: 'Chantier',
    pais: 'Pays',
    pct: '% encaissé',
    subtotal: 'Sous-total',
    totalGeneral: 'Total',
    paises: { FR: 'France', ES: 'Espagne' },
    pagina: 'Page',
    locale: 'fr',
  },
} as const;

const pct = (f: { total: number; cobrado: number }) => (f.total > 0 ? `${Math.round((f.cobrado / f.total) * 100)} %` : '—');

/** Listado interno de presupuestos aceptados con anticipo cobrado y sin factura final (Facturas → Por cobrar,
 * petición de Gabriel 2026-12-14): resumen arriba, una tabla por país con subtotal y total general. */
export async function generarPdfFaltaFacturaFinal(filas: FilaFaltaFinal[], idioma: IdiomaListado = 'es'): Promise<Blob> {
  const t = TEXTOS_FALTA_FINAL[idioma];
  const config = await cargarConfigCompleta();
  const datos = (config?.datos ?? {}) as { logo_oficial_url?: string; logo_url?: string };
  const logoUrl = datos.logo_oficial_url || datos.logo_url;
  const logo = logoUrl ? await urlABase64(logoUrl) : null;

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  await registrarFuentePoppins(doc);
  const margen = 15;
  const ancho = 210 - margen * 2;
  const configPlantilla = configPlantillaDesde((config?.datos as { plantilla_documento?: unknown })?.plantilla_documento);
  const colorRgb = hexARgb(configPlantilla.colorPrimario);
  const suave: [number, number, number] = [234, 242, 237];

  // Cabecera
  let xTexto = margen;
  if (logo) {
    const dim = await dimensionesImagen(logo.dataUrl);
    const caja = ajustarCaja(dim.w, dim.h, 14, 14);
    doc.addImage(logo.dataUrl, logo.formato, margen, 10, caja.w, caja.h);
    xTexto = margen + caja.w + 4;
  }
  doc.setFont(FUENTE_PDF, 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...GRIS_TEXTO);
  doc.text('REFORMAS ORDOÑEZ', xTexto, 14);
  doc.setFontSize(15);
  doc.setTextColor(30, 30, 30);
  doc.text(t.titulo, xTexto, 21);
  doc.setFont(FUENTE_PDF, 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...GRIS_TEXTO);
  const fecha = new Date().toLocaleDateString(t.locale, { day: '2-digit', month: 'long', year: 'numeric' });
  doc.text(t.generado(fecha), margen, 31);
  doc.setDrawColor(...colorRgb);
  doc.setLineWidth(0.6);
  doc.line(margen, 34, 210 - margen, 34);

  // Resumen: cuatro cifras
  const suma = (k: 'total' | 'cobrado' | 'pendiente', fs = filas) => fs.reduce((s, f) => s + f[k], 0);
  const tarjetas = [
    { etiqueta: t.presupuestos, valor: String(filas.length), destacado: false },
    { etiqueta: t.total, valor: formatearPrecio(suma('total')), destacado: false },
    { etiqueta: t.cobrado, valor: formatearPrecio(suma('cobrado')), destacado: false },
    { etiqueta: t.pendiente, valor: formatearPrecio(suma('pendiente')), destacado: true },
  ];
  const hueco = 3;
  const anchoTarjeta = (ancho - hueco * 3) / 4;
  tarjetas.forEach((c, i) => {
    const x = margen + i * (anchoTarjeta + hueco);
    doc.setFillColor(...(c.destacado ? colorRgb : suave));
    doc.roundedRect(x, 39, anchoTarjeta, 17, 1.5, 1.5, 'F');
    doc.setFont(FUENTE_PDF, 'normal');
    doc.setFontSize(7);
    if (c.destacado) doc.setTextColor(255, 255, 255);
    else doc.setTextColor(...GRIS_TEXTO);
    doc.text(c.etiqueta.toUpperCase(), x + 3.5, 44.5);
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(12);
    if (!c.destacado) doc.setTextColor(30, 30, 30);
    doc.text(c.valor, x + 3.5, 52);
  });

  // Una tabla por país
  let y = 64;
  const grupos = (['FR', 'ES'] as const).map((p) => ({ pais: p, filas: filas.filter((f) => f.pais === p) })).filter((g) => g.filas.length);
  for (const g of grupos) {
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(10);
    doc.setTextColor(...colorRgb);
    doc.text(`${t.paises[g.pais]} · ${g.filas.length}`, margen, y);
    autoTable(doc, {
      startY: y + 2.5,
      margin: { left: margen, right: margen, bottom: 20 },
      theme: 'plain',
      head: [[t.presupuesto, t.cliente, t.obra, t.total, t.cobrado, t.pct, t.pendiente]],
      body: g.filas.map((f) => [
        f.numero,
        f.direccion ? `${f.cliente}\n${f.direccion}` : f.cliente,
        f.obra,
        formatearPrecio(f.total),
        formatearPrecio(f.cobrado),
        pct(f),
        formatearPrecio(f.pendiente),
      ]),
      foot: [[t.subtotal, '', '', formatearPrecio(suma('total', g.filas)), formatearPrecio(suma('cobrado', g.filas)), pct({ total: suma('total', g.filas), cobrado: suma('cobrado', g.filas) }), formatearPrecio(suma('pendiente', g.filas))]],
      showFoot: 'lastPage',
      styles: { font: FUENTE_PDF, fontSize: 7.8, textColor: [55, 55, 55], cellPadding: { top: 2.4, bottom: 2.4, left: 2, right: 2 }, valign: 'middle' },
      headStyles: { fillColor: colorRgb, textColor: 255, fontStyle: 'bold', fontSize: 7.2 },
      footStyles: { fillColor: suave, textColor: [30, 30, 30], fontStyle: 'bold' },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 23, textColor: [30, 30, 30] },
        1: { cellWidth: 46 },
        3: { halign: 'right', cellWidth: 21 },
        4: { halign: 'right', cellWidth: 20 },
        5: { halign: 'right', cellWidth: 14 },
        6: { halign: 'right', cellWidth: 22, fontStyle: 'bold', textColor: [30, 30, 30] },
      },
      didParseCell: (d) => {
        if (d.section !== 'body' && d.column.index >= 3) d.cell.styles.halign = 'right';
      },
      // Líneas finas entre filas en vez de rejilla completa.
      didDrawCell: (d) => {
        if (d.section === 'body') {
          doc.setDrawColor(...GRIS_BORDE);
          doc.setLineWidth(0.1);
          doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
        }
        if (d.section !== 'body' || d.column.index !== 1) return;
        // Cliente: nombre normal y dirección debajo, más pequeña y en gris (autoTable no mezcla estilos).
        const f = g.filas[d.row.index];
        const x = d.cell.x + d.cell.padding('left');
        const anchoTexto = d.cell.width - d.cell.padding('left') - d.cell.padding('right');
        const lineas = doc.splitTextToSize(f.cliente, anchoTexto) as string[];
        const dir = f.direccion ? (doc.splitTextToSize(f.direccion, anchoTexto) as string[]) : [];
        const alto = lineas.length * 3.3 + dir.length * 2.8;
        let yy = d.cell.y + (d.cell.height - alto) / 2 + 2.6;
        doc.setFont(FUENTE_PDF, 'normal');
        doc.setFontSize(7.8);
        doc.setTextColor(30, 30, 30);
        doc.text(lineas, x, yy);
        yy += lineas.length * 3.3;
        if (dir.length) {
          doc.setFontSize(6.3);
          doc.setTextColor(140, 140, 140);
          doc.text(dir, x, yy);
        }
      },
      willDrawCell: (d) => {
        if (d.section === 'body' && d.column.index === 1) d.cell.text = [];
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 9;
  }

  // Total general si hay más de un país
  if (grupos.length > 1) {
    if (y > 270) {
      doc.addPage();
      y = 20;
    }
    doc.setFillColor(...colorRgb);
    doc.roundedRect(margen, y - 5, ancho, 9, 1, 1, 'F');
    doc.setFont(FUENTE_PDF, 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(255, 255, 255);
    doc.text(t.totalGeneral, margen + 3, y + 0.8);
    doc.text(
      `${t.total}: ${formatearPrecio(suma('total'))}   ·   ${t.cobrado}: ${formatearPrecio(suma('cobrado'))}   ·   ${t.pendiente}: ${formatearPrecio(suma('pendiente'))}`,
      210 - margen - 3,
      y + 0.8,
      { align: 'right' },
    );
  }

  const totalPaginas = totalPaginasPdf(doc);
  for (let i = 1; i <= totalPaginas; i++) {
    doc.setPage(i);
    piePaginaNumerado(doc, margen, 'Reformas Ordoñez', i, totalPaginas, t.pagina);
  }
  return doc.output('blob');
}
