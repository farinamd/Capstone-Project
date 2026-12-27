// Membaca "daftar produk.xlsx": bagian Bar dan Kitchen bersebelahan, masing-masing diawali kolom "Nama Barang".
const text = cell => {
  const value = cell.value;
  if (value && typeof value === 'object') {
    return String(value.result ?? value.text ?? (value.richText || []).map(part => part.text).join('')).trim();
  }
  return String(value ?? '').trim();
};

const CATEGORY_RULES = {
  bar: [
    ['Kemasan', /cup gelas|tutup|sedotan|plastik|paper|takeaway/i],
    ['Sirup', /syrup|sirup/i],
    ['Susu dan krimer', /susu|uht|krim|creme|cream|yogh?urt|milk|skm/i],
    ['Bubuk', /powder|bubuk/i],
    ['Pemanis', /gula|madu|sauce|jam\b/i],
    ['Kopi', /\bkopi\b|coffee/i],
  ],
  kitchen: [
    ['Lainnya', /sarung tangan|tissue|sendok|sedotan/i],
    ['Tepung', /tepung/i],
    ['Bahan baking', /baking|fermipan|soda kue|coklat|choco|cocoa|compound|vanili|almond|kismis|callebaut/i],
    ['Telur dan dairy', /butter|cheese|keju|cream|susu|yogurt|telur|uht/i],
    ['Bumbu', /garam|gula|bubuk|penyedap|extrahot|tomato|mayona|island|santan|minyak|pala|kayu manis|parsley/i],
  ],
};
export const guessCategory = (name, warehouse) => CATEGORY_RULES[warehouse].find(([, pattern]) => pattern.test(name))?.[0] || 'Lainnya';

export function parseProducts(worksheet) {
  const sections = [];
  let headerRow = 0;
  worksheet.eachRow((row, number) => {
    if (headerRow) return;
    row.eachCell((cell, column) => { if (text(cell).toLowerCase() === 'nama barang') { headerRow = number; sections.push({ name: column }); } });
  });
  if (!sections.length) throw new Error('Kolom "Nama Barang" tidak ditemukan. Gunakan format daftar produk.');
  sections.forEach((section, index) => {
    const end = sections[index + 1]?.name ?? worksheet.columnCount + 1;
    for (let column = section.name + 1; column < end; column += 1) {
      const header = text(worksheet.getRow(headerRow).getCell(column)).toLowerCase();
      if (header === 'keterangan satuan') section.note = column;
      if (header === 'limitasi') section.min = column;
      if (header === 'satuan') section.unit = column;
    }
    let title = '';
    for (let number = 1; number < headerRow; number += 1) title ||= text(worksheet.getRow(number).getCell(section.name));
    section.warehouse = /kitchen/i.test(title) ? 'kitchen' : /bar/i.test(title) ? 'bar' : '';
    if (!section.warehouse) throw new Error('Judul bagian harus memuat "BAR" atau "KITCHEN".');
  });

  const items = [];
  for (let number = headerRow + 1; number <= worksheet.rowCount; number += 1) {
    const row = worksheet.getRow(number);
    for (const section of sections) {
      const name = text(row.getCell(section.name));
      if (!name) continue;
      const remarks = [];
      const unitText = section.unit ? text(row.getCell(section.unit)) : '';
      // Tanpa kolom "Keterangan Satuan" (Kitchen), kolom "Satuan" berisi ukuran kemasan dan dihitung per pcs.
      let note = section.note ? text(row.getCell(section.note)) : unitText;
      let unit = section.note ? unitText : 'pcs';
      if (section.note && !unit) { unit = 'pcs'; remarks.push('Satuan kosong, dipakai pcs'); }
      if (/^\d+([.,]\d+)?$/.test(note)) { remarks.push(`Keterangan "${note}" tidak jelas, dikosongkan`); note = ''; }
      const rawMin = section.min ? text(row.getCell(section.min)) : '';
      let min = Number(rawMin.replace(',', '.'));
      if (!rawMin || !Number.isFinite(min) || min < 0) { min = 0; remarks.push('Limitasi kosong, dipakai 0'); }
      items.push({ name, warehouse: section.warehouse, category: guessCategory(name, section.warehouse), unit, min, note, remarks });
    }
  }

  // Nama kembar dengan ukuran berbeda diberi ukurannya.
  const key = item => item.name.toLowerCase();
  const counts = items.reduce((map, item) => map.set(key(item), (map.get(key(item)) || 0) + 1), new Map());
  for (const item of items.filter(entry => counts.get(key(entry)) > 1)) {
    const size = item.note.split('/').slice(item.note.includes('/') ? 1 : 0).join('/').trim();
    if (size) item.name = `${item.name} (${size})`;
  }
  return items;
}
