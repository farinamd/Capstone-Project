import assert from 'node:assert/strict';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { parseProducts } from '../src/utils/product-import.js';

test('membaca dua bagian daftar produk, nama kembar, dan data kosong', () => {
  const sheet = new ExcelJS.Workbook().addWorksheet('Sheet1');
  sheet.addRow([null, 'PRODUK BAR', null, null, null, null, 'PRODUK KITCHEN']);
  sheet.addRow([null, 'Nama Barang', 'Keterangan Satuan', 'LIMITASI', 'Satuan', null, 'Nama Barang', 'Satuan', 'Limitasi']);
  sheet.addRow([null, 'Jus Apel', 'pack/6 pcs/1500 ml', 12, 'pcs', null, 'Minyak goreng', '2000ml', 24]);
  sheet.addRow([null, 'Jus Apel', 'pack/6 pcs/1000 ml', 12, 'pcs', null, 'Sosis']);
  const items = parseProducts(sheet);
  assert.deepEqual(items.map(item => item.name), ['Jus Apel (6 pcs/1500 ml)', 'Minyak goreng', 'Jus Apel (6 pcs/1000 ml)', 'Sosis']);
  assert.deepEqual([items[1].warehouse, items[1].unit, items[1].note, items[1].min], ['kitchen', 'pcs', '2000ml', 24]);
  assert.deepEqual([items[3].min, items[3].category, items[3].remarks.length], [0, 'Lainnya', 1]);
});
