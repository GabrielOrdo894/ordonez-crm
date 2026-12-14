import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { cargarConfigCompleta, urlABase64, dimensionesImagen, ajustarCaja, GRIS_BORDE, GRIS_TEXTO, hexARgb, totalPaginasPdf, piePaginaNumerado } from './pdfEmpresa';
import { configPlantillaDesde } from '../modules/finanzas/DocumentoPreview';
import { registrarFuentePoppins, FUENTE_PDF } from './fuentePdf';
import { formatearPrecio } from '../modules/finanzas/lineas';

export type FilaFaltaFinal = { numero: string; cliente: string; direccion: string; obra: string; pais: 'FR' | 'ES'; total: number; cobrado: number; pendiente: number };

/** Listado interno de presupuestos aceptados con anticipo cobrado y sin factura final (Facturas → Por cobrar,
 * petición de Gabriel 2026-12-14). Mismo encabezado que el listado de proveedores. */
export async function generarPdfFaltaFacturaFinal(filas: FilaFaltaFinal[]): Promise<Blob> {
  const config = await cargarConfigCompleta();
  const datos = (config?.datos ?? {}) as { logo_oficial_url?: string; logo_url?: string };
  const logoUrl = datos.logo_oficial_url || datos.logo_url;
  const logo = logoUrl ? await urlABase64(logoUrl) : null;

  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  await registrarFuentePoppins(doc);
  const margen = 15;
  const configPlantilla = configPlantillaDesde((config?.datos as { plantilla_documento?: unknown })?.plantilla_documento);
  const colorRgb = hexARgb(configPlantilla.colorPrimario);

  let xTexto = margen;
  if (logo) {
    const dim = await dimensionesImagen(logo.dataUrl);
    const caja = ajustarCaja(dim.w, dim.h, 16, 16);
    doc.addImage(logo.dataUrl, logo.formato, margen, 8, caja.w, caja.h);
    xTexto = margen + caja.w + 5;
  }
  doc.setTextColor(30, 30, 30);
  doc.setFont(FUENTE_PDF, 'bold');
  doc.setFontSize(10);
  doc.text('Reformas Ordoñez', xTexto, 13);
  doc.setTextColor(...colorRgb);
  doc.setFontSize(15);
  doc.text('PRESUPUESTOS CON FACTURA FINAL PENDIENTE', xTexto, 21);

  doc.setDrawColor(...GRIS_BORDE);
  doc.setLineWidth(0.3);
  doc.line(margen, 26, 210 - margen, 26);

  doc.setFont(FUENTE_PDF, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...GRIS_TEXTO);
  const fecha = new Date().toLocaleDateString('es', { day: '2-digit', month: 'short', year: 'numeric' });
  doc.text(`Generado el ${fecha} · aceptados con algún cobro y sin factura final emitida`, margen, 31);

  const suma = (k: 'total' | 'cobrado' | 'pendiente') => filas.reduce((s, f) => s + f[k], 0);
  autoTable(doc, {
    startY: 36,
    margin: { left: margen, right: margen, bottom: 20 },
    head: [['Presupuesto', 'Cliente', 'Obra', 'País', 'Total con IVA', 'Cobrado', 'Pendiente']],
    body: filas.map((f) => [f.numero, f.direccion ? `${f.cliente}\n${f.direccion}` : f.cliente, f.obra, f.pais, formatearPrecio(f.total), formatearPrecio(f.cobrado), formatearPrecio(f.pendiente)]),
    foot: [[
      'Total',
      `${filas.length} presupuesto${filas.length === 1 ? '' : 's'}`,
      '',
      '',
      formatearPrecio(suma('total')),
      formatearPrecio(suma('cobrado')),
      formatearPrecio(suma('pendiente')),
    ]],
    showFoot: 'lastPage',
    styles: { font: FUENTE_PDF, fontSize: 8, lineColor: GRIS_BORDE, lineWidth: 0.1, valign: 'middle' },
    headStyles: { fillColor: colorRgb, textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [234, 242, 237], textColor: [30, 30, 30], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 244] },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 24 },
      1: { cellWidth: 48 },
      3: { halign: 'center', cellWidth: 10 },
      4: { halign: 'right', cellWidth: 23 },
      5: { halign: 'right', cellWidth: 22 },
      6: { halign: 'right', cellWidth: 22, fontStyle: 'bold' },
    },
    // Cliente: nombre normal y dirección debajo, más pequeña y en gris. autoTable no mezcla estilos en una
    // celda, así que el texto se deja para calcular la altura y se dibuja a mano en didDrawCell.
    willDrawCell: (d) => {
      if (d.section === 'body' && d.column.index === 1) d.cell.text = [];
    },
    didDrawCell: (d) => {
      if (d.section !== 'body' || d.column.index !== 1) return;
      const f = filas[d.row.index];
      const x = d.cell.x + d.cell.padding('left');
      const ancho = d.cell.width - d.cell.padding('left') - d.cell.padding('right');
      let y = d.cell.y + d.cell.padding('top') + 2.6;
      doc.setFont(FUENTE_PDF, 'normal');
      doc.setFontSize(8);
      doc.setTextColor(30, 30, 30);
      const nombre = doc.splitTextToSize(f.cliente, ancho) as string[];
      doc.text(nombre, x, y);
      y += nombre.length * 3.4;
      if (f.direccion) {
        doc.setFontSize(6.5);
        doc.setTextColor(140, 140, 140);
        doc.text(doc.splitTextToSize(f.direccion, ancho) as string[], x, y);
      }
    },
    didParseCell: (d) => {
      if (d.section !== 'body' && d.column.index >= 4) d.cell.styles.halign = 'right';
      if (d.section !== 'body' && d.column.index === 3) d.cell.styles.halign = 'center';
    },
  });

  const totalPaginas = totalPaginasPdf(doc);
  for (let i = 1; i <= totalPaginas; i++) {
    doc.setPage(i);
    piePaginaNumerado(doc, margen, 'Reformas Ordoñez', i, totalPaginas, 'Página');
  }
  return doc.output('blob');
}
