import assert from 'node:assert/strict';
import test from 'node:test';
import { HISTORY_HEADERS, buildRecap, jakartaToday, monthRange, periodLabel, recapValues, weekRange } from '../src/utils/recap.js';

const move = (change, type, date, time = '09:00', userId = 'u1') => ({ materialId: 'a', change, type, date, time, userId, ref: type, before: 1 });
const data = {
  users: [{ id: 'u1', name: 'Sari' }, { id: 'u2', name: 'Rani' }],
  materials: [{ id: 'a', name: 'Gula', warehouse: 'bar', unit: 'kg' }, { id: 'b', name: 'Garam', warehouse: 'kitchen', unit: 'kg' }],
  adjustments: [],
  ledger: [
    move(10, 'Stok awal', '2026-12-21'),
    move(5, 'Penerimaan', '2026-12-22'),
    move(-3, 'Pengeluaran', '2026-12-23', '10:00', 'u2'),
    move(-1, 'Penyesuaian', '2026-12-27', '23:59'),
    move(2, 'Penerimaan', '2026-12-28', '00:00'),
  ],
};

test('periode mingguan Senin-Minggu, bulanan, dan zona Jakarta', () => {
  assert.deepEqual(weekRange('2026-12-25'), { from: '2026-12-21', to: '2026-12-27' });
  assert.deepEqual(weekRange('2026-12-27'), { from: '2026-12-21', to: '2026-12-27' });
  assert.deepEqual(monthRange('2026-12'), { from: '2026-12-01', to: '2026-12-31' });
  assert.equal(periodLabel('2026-12-21', '2026-12-27'), '21–27 Des 2026');
  assert.equal(periodLabel('2026-12-01', '2026-12-31'), '1–31 Des 2026');
  assert.equal(jakartaToday(new Date('2026-12-27T16:59:00Z')), '2026-12-27');
  assert.equal(jakartaToday(new Date('2026-12-27T17:00:00Z')), '2026-12-28');
});

test('rekap: stok awal bukan Masuk, saldo antarperiode tersambung, bahan tanpa transaksi tetap tampil', () => {
  const [gula, garam] = buildRecap(data, weekRange('2026-12-25'));
  assert.equal(recapValues(gula).length, HISTORY_HEADERS.length);
  assert.deepEqual([gula.perubahan, gula.sebelum, gula.sesudah], [1, 10, 11]);
  assert.equal(gula.jenis, 'Masuk 5 · Keluar 3 · Opname -1');
  assert.deepEqual([gula.petugas, gula.referensi, gula.waktu], ['Sari, Rani', '3 transaksi', '—']);
  assert.deepEqual([garam.perubahan, garam.jenis, garam.petugas], [0, 'Tidak ada transaksi', '—']);
  const [next] = buildRecap(data, weekRange('2026-12-28'));
  assert.deepEqual([next.sebelum, next.perubahan, next.sesudah], [11, 2, 13]);
  assert.equal(buildRecap(data, { ...weekRange('2026-12-25'), warehouse: 'kitchen' }).length, 1);
});
