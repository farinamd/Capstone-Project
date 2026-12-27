import { relativeDate, round } from '../utils/format.js';
export const DATA_KEY = 'patawi2.demo.business.v3';
export const PREVIOUS_DATA_KEY = 'patawi2.demo.business.v2';
export const LEGACY_DATA_KEY = 'patawi2.demo.business.v1';
export const CATEGORIES_BY_WAREHOUSE = {
  bar: ['Kopi', 'Susu dan krimer', 'Pemanis', 'Sirup', 'Bubuk', 'Kemasan', 'Lainnya'],
  kitchen: ['Tepung', 'Bahan baking', 'Telur dan dairy', 'Bumbu', 'Lainnya'],
};
export const KITCHEN_SAMPLE_MATERIALS = [
  { id: 'k1', name: 'Tepung terigu', category: 'Tepung', warehouse: 'kitchen', unit: 'kg', units: [], min: 5, opening: 20 },
  { id: 'k2', name: 'Baking powder', category: 'Bahan baking', warehouse: 'kitchen', unit: 'kg', units: [], min: 1, opening: 3 },
  { id: 'k3', name: 'Telur ayam', category: 'Telur dan dairy', warehouse: 'kitchen', unit: 'butir', units: [], min: 30, opening: 90 },
  { id: 'k4', name: 'Garam', category: 'Bumbu', warehouse: 'kitchen', unit: 'kg', units: [], min: 1, opening: 2 },
];
const warehouseForCategory = category => Object.entries(CATEGORIES_BY_WAREHOUSE).find(([, categories]) => categories.includes(category))?.[0];
export function seedData() {
  const data = {
    version: 3, operations: [],
    users: [
      { id: 'u1', name: 'Bima Santoso', username: 'owner', role: 'owner', active: true },
      { id: 'u2', name: 'Sari Wulandari', username: 'gudang', role: 'admin', active: true },
      { id: 'u3', name: 'Rani Puspita', username: 'produksi', role: 'staff', outlet: 'BKR', active: true },
      { id: 'u4', name: 'Dimas Prakoso', username: 'dimas', role: 'staff', outlet: 'Cilacap', active: true },
    ],
    // Dummy credentials for this offline demonstration only. Never use production passwords.
    demoCredentials: { u1: 'patawi123', u2: 'patawi123', u3: 'patawi123', u4: 'patawi123' },
    materials: [
      ['m1', 'Biji kopi arabika', 'Kopi', 'kg', 10], ['m2', 'Biji kopi robusta', 'Kopi', 'kg', 8],
      ['m3', 'Susu UHT full cream', 'Susu dan krimer', 'liter', 24], ['m4', 'Krimer kental manis', 'Susu dan krimer', 'kaleng', 6],
      ['m5', 'Gula pasir', 'Pemanis', 'kg', 5], ['m6', 'Sirup vanila', 'Sirup', 'botol', 4],
      ['m7', 'Sirup karamel', 'Sirup', 'botol', 4], ['m8', 'Bubuk cokelat', 'Bubuk', 'kg', 3],
      ['m9', 'Bubuk matcha', 'Bubuk', 'kg', 1], ['m10', 'Cup plastik 16 oz', 'Kemasan', 'pak', 10],
      ['m11', 'Tutup cup', 'Kemasan', 'pak', 8], ['m12', 'Sedotan', 'Kemasan', 'pak', 6],
    ].map(([id, name, category, unit, min]) => ({ id, name, category, warehouse: warehouseForCategory(category), unit, units: [], min })),
    requests: [], receipts: [], usages: [], adjustments: [], ledger: [],
  };
  data.materials.push(...KITCHEN_SAMPLE_MATERIALS.map(({ opening, ...material }) => material));
  const item = (materialId, qty, received = 0) => ({ materialId, qty, received, unit: data.materials.find(m => m.id === materialId).unit });
  const request = (id, offset, userId, status, items, note = '', reason = '') => ({ id, date: relativeDate(offset), userId, outlet: userId === 'u4' ? 'Cilacap' : 'BKR', status, items, note, reason, decidedBy: status === 'Diajukan' ? null : 'u1', decidedAt: status === 'Diajukan' ? null : relativeDate(offset) });
  data.requests = [
    request('PB-008', -14, 'u3', 'Diterima Lengkap', [item('m3', 24, 24), item('m10', 12, 12)], 'Persediaan awal pekan.'),
    request('PB-009', -10, 'u4', 'Diterima Sebagian', [item('m10', 10, 6), item('m12', 8, 4)], 'Kemasan untuk layanan bawa pulang.'),
    request('PB-010', -6, 'u3', 'Ditolak', [item('m12', 10)], '', 'Stok masih cukup sampai akhir pekan.'),
    request('PB-011', -3, 'u4', 'Disetujui', [item('m2', 10), item('m8', 5), item('m5', 10)], 'Kebutuhan produksi minggu ini.'),
    request('PB-012', -1, 'u3', 'Diajukan', [item('m3', 24), item('m6', 6), item('m11', 20)], 'Stok susu dan tutup cup menipis, dibutuhkan sebelum akhir pekan.'),
    request('PB-013', 0, 'u4', 'Diajukan', [item('m1', 10), item('m9', 2)], 'Persiapan menu akhir pekan.'),
    request('PB-014', 0, 'u3', 'Diajukan', [item('m10', 12)], 'Tambahan kemasan.'),
  ];
  function movement(materialId, change, type, ref, offset, userId, time = '09:00') {
    const before = round(data.ledger.filter(l => l.materialId === materialId).reduce((s, l) => s + l.change, 0));
    data.ledger.push({ id: `h${data.ledger.length + 1}`, materialId, change, before, after: round(before + change), type, ref, date: relativeDate(offset), time, userId, unit: data.materials.find(m => m.id === materialId).unit });
  }
  const opening = [14.5, 9, 30, 12, 12, 5, 5, 4, 1.2, 18, 0, 11, ...KITCHEN_SAMPLE_MATERIALS.map(m => m.opening)];
  data.materials.forEach((m, i) => {
    const id = `PS-${String(i + 1).padStart(3, '0')}`;
    data.adjustments.push({ id, materialId: m.id, date: relativeDate(-18), userId: 'u2', before: 0, physical: opening[i], difference: opening[i], note: 'Saldo awal' });
    movement(m.id, opening[i], 'Penyesuaian', id, -18, 'u2');
  });
  data.receipts.push({ id: 'TR-001', requestId: 'PB-008', date: relativeDate(-12), userId: 'u2', note: 'Barang lengkap dan kondisi baik.', items: [item('m3', 24), item('m10', 12)] });
  movement('m3', 24, 'Penerimaan', 'TR-001', -12, 'u2'); movement('m10', 12, 'Penerimaan', 'TR-001', -12, 'u2');
  data.receipts.push({ id: 'TR-002', requestId: 'PB-009', date: relativeDate(-7), userId: 'u2', note: 'Sisa kemasan menyusul.', items: [item('m10', 6), item('m12', 4)] });
  movement('m10', 6, 'Penerimaan', 'TR-002', -7, 'u2'); movement('m12', 4, 'Penerimaan', 'TR-002', -7, 'u2');
  [['m3', 30, -5, 'u4'], ['m2', 3, -4, 'u3'], ['m5', 3, -3, 'u4'], ['m8', 1, -2, 'u3'], ['m10', 14, -1, 'u3'], ['m6', 1, -1, 'u4'], ['m6', 1, 0, 'u3'], ['m3', 6, 0, 'u3']].forEach(([materialId, qty, offset, userId], i) => {
    const id = `PK-${String(i + 1).padStart(3, '0')}`;
    data.usages.push({ id, materialId, qty, date: relativeDate(offset), userId, note: 'Produksi menu harian.' });
    movement(materialId, -qty, 'Pemakaian', id, offset, userId, i === 7 ? '09:12' : '08:40');
  });
  const adjustmentId = `PS-${String(data.adjustments.length + 1).padStart(3, '0')}`;
  data.adjustments.push({ id: adjustmentId, materialId: 'm8', date: relativeDate(-1), userId: 'u2', before: 3, physical: 2.5, difference: -0.5, note: 'Selisih hasil penghitungan fisik.' });
  movement('m8', -0.5, 'Penyesuaian', adjustmentId, -1, 'u2', '11:20');
  return data;
}
