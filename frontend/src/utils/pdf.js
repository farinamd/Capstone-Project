// PDF riwayat dan rekap stok. Dimuat saat tombol ditekan agar halaman awal tetap ringan.
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { number } from './format.js';

export function tablePdf({ title, note, headers, rows }) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const { width, height } = doc.internal.pageSize;
  const numeric = headers.map((_, index) => index).filter(index => typeof rows[0]?.[index] === 'number');
  const change = headers.indexOf('Perubahan');
  const cells = row => row.map((value, index) => typeof value === 'number' ? `${index === change && value > 0 ? '+' : ''}${number(value)}` : value ?? '');
  doc.setFont('helvetica', 'bold').setFontSize(14).text(title, 14, 16);
  doc.setFont('helvetica', 'normal').setFontSize(9).text(note, 14, 22);
  autoTable(doc, {
    head: [headers],
    body: rows.map(cells),
    startY: 27,
    margin: { left: 14, right: 14, bottom: 16 },
    theme: 'grid',
    styles: { fontSize: 8, cellPadding: 2, overflow: 'linebreak' },
    headStyles: { fillColor: [47, 74, 56], textColor: 255 },
    columnStyles: Object.fromEntries(numeric.map(index => [index, { halign: 'right' }])),
    didParseCell: cell => { if (cell.section === 'head' && numeric.includes(cell.column.index)) cell.cell.styles.halign = 'right'; },
  });
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page).setFontSize(8).text(`Halaman ${page} dari ${pages}`, width - 14, height - 8, { align: 'right' });
  }
  return doc;
}
