import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { GRIS_BORDE, cabeceraDocumento, piePaginaNumerado } from './pdfEmpresa';
import { registrarFuentePoppins, FUENTE_PDF } from './fuentePdf';
import { etiquetaCuenta } from './asientosContables';
import type { CuentaGranLibro } from './granLibro';

function fmt(n: number) {
  return new Intl.NumberFormat('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

function fechaFr(iso: string) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

function finalY(doc: jsPDF): number {
  return (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
}

// Grand livre de l'exercice: una tabla por cuenta con report à nouveau, movimientos, saldo acumulado y
// totales. A4, márgenes de 15 mm.
export async function generarPdfGranLibro(
  ejercicio: { inicio: string; fin: string },
  cuentas: CuentaGranLibro[],
): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  await registrarFuentePoppins(doc);
  const { colorRgb, margen, entidad } = await cabeceraDocumento(doc, 'GRAND LIVRE');
  doc.setFont(FUENTE_PDF, 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(80, 80, 80);
  doc.text(`Exercice du ${fechaFr(ejercicio.inicio)} au ${fechaFr(ejercicio.fin)}`, margen, 35);

  let y = 40;
  for (const cuenta of cuentas) {
    if (y > 260) {
      doc.addPage();
      y = 20;
    }
    autoTable(doc, {
      startY: y,
      margin: { left: margen, right: margen, bottom: 18 },
      head: [
        [{ content: etiquetaCuenta(cuenta.cuenta), colSpan: 7 }],
        ['Date', 'Journal', 'N° écriture', 'Libellé', 'Débit', 'Crédit', 'Solde'],
      ],
      body: [
        ...(cuenta.aNouveau !== 0
          ? [
              [
                fechaFr(ejercicio.inicio),
                'AN',
                '',
                'Report à nouveau',
                cuenta.aNouveau > 0 ? fmt(cuenta.aNouveau) : '',
                cuenta.aNouveau < 0 ? fmt(-cuenta.aNouveau) : '',
                fmt(cuenta.aNouveau),
              ],
            ]
          : []),
        ...cuenta.movimientos.map((m) => [
          fechaFr(m.fecha),
          m.diario,
          m.numero,
          m.concepto,
          m.debe ? fmt(m.debe) : '',
          m.haber ? fmt(m.haber) : '',
          fmt(m.saldo),
        ]),
        [
          '',
          '',
          '',
          'Total de l’exercice',
          fmt(cuenta.totalDebe),
          fmt(cuenta.totalHaber),
          fmt(cuenta.saldoFinal),
        ],
      ],
      styles: {
        font: FUENTE_PDF,
        fontSize: 7,
        lineColor: GRIS_BORDE,
        lineWidth: 0.1,
        cellPadding: 1,
      },
      headStyles: { fillColor: colorRgb, textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
      columnStyles: {
        0: { cellWidth: 17 },
        1: { cellWidth: 12 },
        2: { cellWidth: 18 },
        4: { halign: 'right', cellWidth: 20 },
        5: { halign: 'right', cellWidth: 20 },
        6: { halign: 'right', cellWidth: 22 },
      },
      didParseCell: (data) => {
        if (data.row.section === 'body' && data.row.index === data.table.body.length - 1)
          data.cell.styles.fontStyle = 'bold';
      },
    });
    y = finalY(doc) + 6;
  }

  const totalPaginas = doc.getNumberOfPages();
  for (let i = 1; i <= totalPaginas; i++) {
    doc.setPage(i);
    piePaginaNumerado(
      doc,
      margen,
      `${entidad.razon_social ?? 'Reformas Ordoñez'} · Grand livre ${ejercicio.fin.slice(0, 4)}`,
      i,
      totalPaginas,
      'Page',
    );
  }
  doc.save(`grand-livre-${ejercicio.fin.slice(0, 4)}.pdf`);
}
