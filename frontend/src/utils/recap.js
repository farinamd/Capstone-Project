// Periode dan rekap stok gudang. Dipakai halaman Riwayat Stok dan export di backend.
import { number, round } from './format.js';

export const HISTORY_HEADERS = ['Tanggal', 'Waktu', 'Bahan', 'Gudang', 'Jenis', 'Perubahan', 'Satuan', 'Stok sebelum', 'Stok sesudah', 'Petugas', 'Referensi'];
// Rekap meringkas banyak transaksi per bahan, jadi tidak punya kolom Waktu.
export const RECAP_HEADERS = HISTORY_HEADERS.filter(header => header !== 'Waktu');
export const PERIOD_NAMES = { week: 'Mingguan', month: 'Bulanan', range: 'Pilih Tanggal' };
export const warehouseName = warehouse => warehouse === 'kitchen' ? 'Kitchen' : warehouse === 'bar' ? 'Bar' : '—';

export const jakartaToday = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

// Tanggal kalender dihitung di UTC supaya tidak bergeser oleh zona waktu perangkat.
const utc = value => new Date(`${value}T00:00:00Z`);
const iso = date => date.toISOString().slice(0, 10);

export function weekRange(anchor) {
  const day = utc(anchor);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  const from = iso(day);
  day.setUTCDate(day.getUTCDate() + 6);
  return { from, to: iso(day) };
}

export function monthRange(anchor) {
  const [year, month] = anchor.split('-').map(Number);
  return { from: iso(new Date(Date.UTC(year, month - 1, 1))), to: iso(new Date(Date.UTC(year, month, 0))) };
}

export function periodLabel(from, to) {
  const part = (value, options) => new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', ...options }).format(utc(value));
  const full = value => part(value, { day: 'numeric', month: 'short', year: 'numeric' });
  if (from === to) return full(from);
  if (from.slice(0, 7) === to.slice(0, 7)) return `${Number(from.slice(8))}–${full(to)}`;
  if (from.slice(0, 4) === to.slice(0, 4)) return `${part(from, { day: 'numeric', month: 'short' })} – ${full(to)}`;
  return `${full(from)} – ${full(to)}`;
}

// Jumlah awal bahan: tipe "Stok awal", atau "Saldo awal" pada data contoh lama.
const isOpening = (data, row) => row.type === 'Stok awal' || (row.type === 'Penyesuaian' && Number(row.before) === 0
  && ['Saldo awal', 'Stok awal'].includes(data.adjustments.find(entry => entry.id === row.ref)?.note));

const signed = value => `${value > 0 ? '+' : ''}${number(value)}`;

export function buildRecap(data, { from, to, warehouse = '', materialId = '' }) {
  const period = periodLabel(from, to);
  const sum = rows => round(rows.reduce((total, row) => total + Number(row.change), 0));
  return data.materials
    .filter(material => (!warehouse || material.warehouse === warehouse) && (!materialId || material.id === materialId))
    .flatMap(material => {
      const all = data.ledger.filter(row => row.materialId === material.id);
      // Bahan yang baru dibuat setelah periode ini belum ada saat itu.
      if (all.length && all.every(row => row.date > to)) return [];
      const inside = all.filter(row => row.date >= from && row.date <= to);
      const moves = inside.filter(row => !isOpening(data, row));
      const opening = round(sum(all.filter(row => row.date < from)) + sum(inside.filter(row => isOpening(data, row))));
      const counted = moves.filter(row => row.type === 'Penyesuaian');
      const others = moves.filter(row => row.type !== 'Penyesuaian');
      const incoming = sum(others.filter(row => row.change > 0));
      const outgoing = Math.abs(sum(others.filter(row => row.change < 0)));
      const opname = sum(counted);
      const change = round(incoming - outgoing + opname);
      const officers = [...new Set(moves.map(row => data.users.find(user => user.id === row.userId)?.name || row.userId))];
      return [{
        tanggal: period,
        bahan: material.name,
        gudang: warehouseName(material.warehouse),
        jenis: moves.length ? `Masuk ${number(incoming)} · Keluar ${number(outgoing)} · Opname ${signed(opname)}` : 'Tidak ada transaksi',
        perubahan: change,
        satuan: material.unit,
        sebelum: opening,
        sesudah: round(opening + change),
        petugas: officers.join(', ') || '—',
        referensi: `${moves.length} transaksi`,
        transaksi: moves.filter(row => Number(row.change) !== 0).length,
      }];
    });
}

// Urutan nilai mengikuti RECAP_HEADERS.
export const recapValues = row => [row.tanggal, row.bahan, row.gudang, row.jenis, row.perubahan, row.satuan, row.sebelum, row.sesudah, row.petugas, row.referensi];
export const recapTitle = (mode, from, to) => `Rekap Stok${mode && mode !== 'range' ? ` ${PERIOD_NAMES[mode]}` : ''} ${periodLabel(from, to)}`;
export const recapFilename = (mode, from, to) => `rekap-stok-${({ week: 'mingguan', month: 'bulanan' })[mode] || 'tanggal'}-${from}-${to}.xlsx`;
