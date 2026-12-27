import ExcelJS from 'exceljs';

const formulaPrefix = /^[\t\r\n ]*[=+\-@]/;
const safeText = value => {
  const text = String(value ?? '');
  return formulaPrefix.test(text) ? `'${text}` : text;
};

export async function downloadExcel(filename, sheets) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PATAWI';

  for (const { name, title, headers, rows } of sheets) {
    const sheet = workbook.addWorksheet(name);
    const headerRow = title ? 2 : 1;
    sheet.columns = headers.map((header, index) => ({ width: Math.min(48, Math.max(12, ...[header, ...rows.map(row => row[index])].map(value => String(value ?? '').length + 2))) }));
    if (title) sheet.addRow([safeText(title)]).font = { bold: true };
    sheet.addRow(headers.map(safeText)).font = { bold: true };
    sheet.views = [{ state: 'frozen', ySplit: headerRow }];

    for (const row of rows) {
      const cells = row.map(value => typeof value === 'string' ? safeText(value) : value ?? null);
      const added = sheet.addRow(cells);
      added.eachCell(cell => {
        if (typeof cell.value === 'number') cell.numFmt = '#,##0.###';
      });
    }

    sheet.autoFilter = {
      from: { row: headerRow, column: 1 },
      to: { row: headerRow + rows.length, column: headers.length },
    };
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
