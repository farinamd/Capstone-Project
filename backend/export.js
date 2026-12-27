import ExcelJS from 'exceljs';

export async function exportWorkbook({ filename, sheets }) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PATAWI';
  workbook.created = new Date();

  for (const sheet of sheets) {
    const worksheet = workbook.addWorksheet(sheet.name);
    if (sheet.title) worksheet.addRow([sheet.title]).font = { bold: true };
    const header = worksheet.addRow(sheet.headers);
    header.font = { bold: true };
    header.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFDCFCE7' },
    };
    for (const row of sheet.rows) worksheet.addRow(row);
    worksheet.columns.forEach(column => {
      column.width = Math.max(12, ...sheet.rows.map(row => String(row[column.number - 1] ?? '').length + 2));
    });
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return { filename, buffer };
}

export function excelFilename(prefix, outlet, from, to) {
  const safe = value => String(value || 'semua')
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
  const period = from || to ? `${from || 'awal'}-${to || 'akhir'}` : 'semua-periode';
  return `${safe(prefix)}-${safe(outlet || 'semua-outlet')}-${safe(period)}.xlsx`;
}
