import { CATEGORIES_BY_WAREHOUSE, DATA_KEY, KITCHEN_SAMPLE_MATERIALS, LEGACY_DATA_KEY, PREVIOUS_DATA_KEY, seedData } from './seed.js';
import { today, round, inPeriod } from '../utils/format.js';
import { unitFactor } from '../utils/units.js';
export class ValidationError extends Error {
  constructor(message, field = '') { super(message); this.field = field; }
}
const fail = (condition, message, field) => { if (condition) throw new ValidationError(message, field); };
export const stockOf = (data, id) => round(data.ledger.filter(l => l.materialId === id).reduce((sum, l) => sum + l.change, 0));
function migrateLegacyData(data) {
  data.version = 3;
  for (const material of data.materials) {
    material.warehouse = Object.entries(CATEGORIES_BY_WAREHOUSE).find(([, categories]) => categories.includes(material.category))?.[0] || 'bar';
    material.units ||= [];
  }
  let adjustmentNumber = Math.max(0, ...data.adjustments.map(row => Number(row.id.split('-')[1]) || 0));
  let ledgerNumber = Math.max(0, ...data.ledger.map(row => Number(String(row.id).replace(/^h/, '')) || 0));
  for (const { opening, ...sample } of KITCHEN_SAMPLE_MATERIALS) {
    if (data.materials.some(material => material.id === sample.id)) continue;
    data.materials.push(sample);
    adjustmentNumber += 1;
    const id = `PS-${String(adjustmentNumber).padStart(3, '0')}`;
    const before = stockOf(data, sample.id);
    const difference = round(opening - before);
    data.adjustments.push({ id, materialId: sample.id, date: today(), userId: 'u2', before, physical: opening, difference, note: 'Saldo awal' });
    ledgerNumber += 1;
    data.ledger.push({ id: `h${ledgerNumber}`, materialId: sample.id, change: difference, before, after: opening, type: 'Penyesuaian', ref: id, date: today(), time: '09:00', userId: 'u2', unit: sample.unit });
  }
  return data;
}
function migrateVersionTwoData(data) {
  data.version = 3;
  for (const material of data.materials) material.units ||= [];
  return data;
}
export const outletStockOf = (data, outlet, id) => round((data.outletLedger || []).filter(l => l.outlet === outlet && l.materialId === id).reduce((sum, l) => sum + l.change, 0));
export function stockReport(data, from, to) {
  return data.materials.map(m => {
    const rows = data.ledger.filter(l => l.materialId === m.id);
    const period = rows.filter(l => inPeriod(l.date, from, to));
    const opening = round(rows.filter(l => from && l.date < from).reduce((s, l) => s + l.change, 0));
    const sum = type => round(period.filter(l => l.type === type).reduce((s, l) => s + l.change, 0));
    const received = sum('Penerimaan'), used = Math.abs(sum('Pemakaian')), adjusted = round(sum('Penyesuaian') + sum('Stok awal'));
    const issued = Math.abs(sum('Pengeluaran'));
    return { ...m, opening, received, used, issued, adjusted, closing: round(opening + received - issued - used + adjusted) };
  });
}
export function requestReport(data, from, to) {
  return data.requests.filter(r => inPeriod(r.date, from, to)).flatMap(r => {
    const received = r.items.map(i => round(data.receipts.filter(t => t.requestId === r.id && (!to || t.date <= to)).flatMap(t => t.items).filter(t => t.materialId === i.materialId).reduce((sum, t) => sum + t.qty, 0)));
    const decisionIsLater = to && (r.decidedAt || r.date) > to;
    if (r.status === 'Diterima') {
      const arrived = !to || r.receivedAt <= to;
      return r.items.map(i => ({ ...i, id: r.id, date: r.date, userId: r.userId, status: decisionIsLater ? 'Diajukan' : arrived ? 'Diterima' : 'Disetujui', received: arrived ? i.received : 0 }));
    }
    const status = decisionIsLater || r.status === 'Diajukan' ? 'Diajukan' : r.status === 'Ditolak' ? 'Ditolak' : received.every((qty, idx) => qty === r.items[idx].qty) ? 'Diterima Lengkap' : received.some(qty => qty > 0) ? 'Diterima Sebagian' : 'Disetujui';
    return r.items.map((i, idx) => ({ ...i, id: r.id, date: r.date, userId: r.userId, status, received: received[idx] }));
  });
}
function assignOutlet(user, outlet) {
  if (user.role !== 'staff') { delete user.outlet; return; }
  fail(!['BKR', 'Cilacap'].includes(outlet), 'Pilih outlet untuk Staf Produksi.', 'outlet');
  user.outlet = outlet;
}
export function createStore(storage) {
  function read() {
    const raw = storage.getItem(DATA_KEY);
    if (!raw) {
      const previous = storage.getItem(PREVIOUS_DATA_KEY), legacy = storage.getItem(LEGACY_DATA_KEY);
      const d = previous ? migrateVersionTwoData(JSON.parse(previous)) : legacy ? migrateLegacyData(JSON.parse(legacy)) : seedData();
      storage.setItem(DATA_KEY, JSON.stringify(d));
      return d;
    }
    let d = JSON.parse(raw);
    if (d.version === 2) {
      d = migrateVersionTwoData(d);
      storage.setItem(DATA_KEY, JSON.stringify(d));
    }
    if (d.version !== 3 || !Array.isArray(d.ledger) || !Array.isArray(d.users) || !Array.isArray(d.materials) || d.materials.some(material => !Array.isArray(material.units))) throw new Error('Data demo tidak dapat dibaca. Reset data demo untuk memulai ulang.');
    return d;
  }
  function actor(data, id, roles) {
    const u = data.users.find(u => u.id === id && u.active && (!u.registration || u.registration.status === 'approved'));
    fail(!u || !roles.includes(u.role), 'Akun Anda tidak memiliki akses untuk tindakan ini.');
    return u;
  }
  function date(value) {
    fail(!/^\d{4}-\d{2}-\d{2}$/.test(value || '') || Number.isNaN(Date.parse(value)) || new Date(`${value}T12:00:00`).toISOString().slice(0, 10) !== value || value > today(), 'Pilih tanggal yang valid, paling lambat hari ini.', 'date');
  }
  function amount(value, field = 'qty', zero = false) {
    fail(value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) || Number(value) < 0 || (!zero && Number(value) === 0) || round(value) !== Number(value), `Jumlah harus ${zero ? 'nol atau positif' : 'lebih dari nol'}, maksimal 3 angka desimal.`, field);
    return Number(value);
  }
  function material(data, id) { const m = data.materials.find(m => m.id === id); fail(!m, 'Pilih bahan yang tersedia.', 'materialId'); return m; }
  function quantityInBase(data, m, value, selectedUnit, field = 'qty', zero = false) {
    const inputQty = amount(value, field, zero);
    const inputUnit = selectedUnit === undefined ? m.unit : String(selectedUnit).trim();
    const factor = unitFactor(m, inputUnit);
    fail(!Number.isFinite(factor) || factor <= 0, 'Pilih satuan input yang valid.', 'unit');
    const qty = amount(round(inputQty * factor), field, zero);
    return { qty, unit: m.unit, inputQty, inputUnit, inputFactor: factor };
  }
  function unitHasBeenUsed(data, materialId, unitName) {
    const includes = item => item.materialId === materialId && item.inputUnit === unitName;
    return data.ledger.some(row => row.materialId === materialId && row.inputUnit === unitName)
      || data.requests.some(request => request.items.some(includes))
      || data.receipts.some(receipt => receipt.items.some(includes))
      || data.usages.some(usage => usage.materialId === materialId && usage.inputUnit === unitName)
      || data.adjustments.some(adjustment => adjustment.materialId === materialId && adjustment.inputUnit === unitName);
  }
  function materialHasHistory(data, materialId) {
    return data.ledger.some(row => row.materialId === materialId)
      || data.requests.some(request => request.items.some(item => item.materialId === materialId))
      || data.receipts.some(receipt => receipt.items.some(item => item.materialId === materialId))
      || data.usages.some(usage => usage.materialId === materialId)
      || data.adjustments.some(adjustment => adjustment.materialId === materialId);
  }
  function materialUnits(data, m, inputUnits, baseUnit) {
    const source = inputUnits === undefined ? m?.units || [] : inputUnits;
    fail(!Array.isArray(source), 'Daftar satuan alternatif tidak valid.', 'units');
    const names = new Set([baseUnit.toLowerCase()]);
    const units = source.map(unit => {
      fail(!unit || typeof unit !== 'object', 'Satuan alternatif tidak valid.', 'units');
      const name = String(unit.name || '').trim();
      fail(!name || name.length > 30, 'Nama satuan alternatif wajib diisi, maksimal 30 karakter.', 'units');
      fail(names.has(name.toLowerCase()), 'Nama satuan harus unik dan berbeda dari satuan dasar.', 'units');
      names.add(name.toLowerCase());
      return { name, factor: amount(unit.factor, 'units') };
    });
    for (const previous of m?.units || []) {
      if (!unitHasBeenUsed(data, m.id, previous.name)) continue;
      const next = units.find(unit => unit.name === previous.name);
      fail(!next || next.factor !== previous.factor, `Satuan ${previous.name} sudah dipakai transaksi dan tidak dapat diubah atau dihapus.`, 'units');
    }
    return units;
  }
  function next(data, collection, prefix) { return `${prefix}-${String(Math.max(0, ...data[collection].map(x => Number(x.id.split('-')[1]) || 0)) + 1).padStart(3, '0')}`; }
  function commit(op, fn) {
    const data = read();
    fail(!op, 'Identitas transaksi tidak tersedia. Muat ulang halaman.');
    fail(data.operations.includes(op), 'Transaksi ini sudah disimpan.');
    const result = fn(data);
    data.operations.push(op);
    storage.setItem(DATA_KEY, JSON.stringify(data));
    return result;
  }
  function movement(data, materialId, change, type, ref, value, userId, input = {}) {
    const before = stockOf(data, materialId);
    const after = round(before + change);
    fail(after < 0, 'Jumlah melebihi stok tersedia.', 'qty');
    const m = material(data, materialId);
    data.ledger.push({ id: crypto.randomUUID(), materialId, change, before, after, type, ref, date: value, time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':'), userId, unit: m.unit, inputUnit: input.inputUnit || m.unit, inputQty: input.inputQty ?? Math.abs(change), inputFactor: input.inputFactor || 1 });
  }
  return {
    read,
    reset(userId) { const d = read(); actor(d, userId, ['owner']); storage.setItem(DATA_KEY, JSON.stringify(seedData())); },
    recover() { storage.setItem(DATA_KEY, JSON.stringify(seedData())); },
    login(username, password) {
      const d = read(); const u = d.users.find(u => u.username === String(username).trim().toLowerCase());
      fail(!u || d.demoCredentials[u.id] !== password, 'Nama pengguna atau kata sandi salah, atau akun tidak aktif.', 'password');
      fail(u.registration?.status === 'pending', 'Akun Anda masih menunggu persetujuan Superadmin. Silakan hubungi Superadmin.', 'password');
      fail(u.registration?.status === 'rejected', 'Pendaftaran akun Anda ditolak. Hubungi Superadmin untuk informasi lebih lanjut.', 'password');
      fail(!u.active, 'Nama pengguna atau kata sandi salah, atau akun tidak aktif.', 'password');
      return { ...u };
    },
    register(input, op) { return commit(op, d => {
      fail(!input || typeof input !== 'object', 'Data pendaftaran tidak valid.');
      const name = String(input.name || '').trim();
      const username = String(input.username || '').trim().toLowerCase();
      fail(!name || name.length > 80, 'Isi nama lengkap, maksimal 80 karakter.', 'name');
      fail(!/^[a-z0-9._-]{3,40}$/.test(username), 'Gunakan 3–40 huruf kecil, angka, titik, garis bawah, atau tanda hubung.', 'username');
      fail(d.users.some(u => u.username === username), 'Nama pengguna sudah digunakan. Silakan pilih nama lain.', 'username');
      fail(typeof input.password !== 'string' || input.password.length < 6 || input.password.length > 128, 'Kata sandi harus terdiri dari 6–128 karakter.', 'password');
      fail(input.password !== input.confirmPassword, 'Konfirmasi kata sandi tidak cocok.', 'confirmPassword');
      // Registration cannot supply an ID, role, active flag, or review decision.
      // Optional metadata keeps existing accounts and saved version-1 data valid.
      const u = {
        id: crypto.randomUUID(), name, username, role: 'staff', active: false,
        registration: { status: 'pending', submittedAt: new Date().toISOString() },
      };
      d.users.push(u); d.demoCredentials[u.id] = input.password;
      return { ...u };
    }); },
    reviewRegistration(userId, id, input, op) { return commit(op, d => {
      actor(d, userId, ['owner']);
      const u = d.users.find(u => u.id === id);
      fail(!u || u.registration?.status !== 'pending', 'Pendaftaran sudah diproses atau tidak tersedia.');
      fail(typeof input?.approved !== 'boolean', 'Pilih keputusan pendaftaran yang valid.');
      const reason = String(input.reason || '').trim();
      fail(input.approved && !['admin', 'staff'].includes(input.role), 'Pilih peran Admin Gudang atau Staf Produksi.', 'role');
      fail(!input.approved && (!reason || reason.length > 500), 'Alasan penolakan wajib diisi, maksimal 500 karakter.', 'reason');
      u.active = input.approved;
      if (input.approved) { u.role = input.role; assignOutlet(u, input.outlet); }
      Object.assign(u.registration, {
        status: input.approved ? 'approved' : 'rejected',
        reviewedAt: new Date().toISOString(), reviewedBy: userId,
        reason: input.approved ? '' : reason,
      });
      return u;
    }); },
    createRequest(userId, input, op) { return commit(op, d => {
      actor(d, userId, ['staff']); date(input.date);
      const outlet = String(input.outlet || 'BKR').trim();
      fail(!['BKR', 'Cilacap'].includes(outlet), 'Pilih outlet yang valid.', 'outlet');
      fail(!input.items?.length, 'Tambahkan minimal satu bahan ke daftar.');
      const ids = new Set();
      const items = input.items.map(i => { const m = material(d, i.materialId); fail(ids.has(m.id), 'Bahan yang sama tidak boleh berulang.'); ids.add(m.id); return { materialId: m.id, ...quantityInBase(d, m, i.qty, i.unit), received: 0, note: String(i.note || '').trim() }; });
      const r = { id: next(d, 'requests', 'PB'), date: input.date, userId, outlet, items, note: String(input.note || '').trim(), status: 'Diajukan', reason: '' };
      d.requests.push(r); return r;
    }); },
    decide(userId, id, approved, reason, op) { return commit(op, d => {
      actor(d, userId, ['owner']); const r = d.requests.find(r => r.id === id);
      fail(!r || r.status !== 'Diajukan', 'Permintaan sudah diproses atau tidak tersedia.');
      fail(!approved && !String(reason || '').trim(), 'Alasan penolakan wajib diisi.', 'reason');
      r.status = approved ? 'Disetujui' : 'Ditolak'; r.reason = approved ? '' : String(reason).trim(); r.decidedBy = userId; r.decidedAt = today(); return r;
    }); },
    receive(userId, input, op) { return commit(op, d => {
      actor(d, userId, ['admin']); date(input.date);
      const r = d.requests.find(r => r.id === input.requestId);
      fail(!r || !['Disetujui', 'Diterima Sebagian'].includes(r.status), 'Pilih permintaan yang disetujui atau diterima sebagian.', 'requestId');
      fail(input.date < r.date || input.date < (r.decidedAt || r.date) || d.receipts.some(t => t.requestId === r.id && t.date > input.date), 'Tanggal penerimaan tidak boleh sebelum persetujuan atau penerimaan sebelumnya.', 'date');
      const ids = new Set();
      const items = (input.items || []).map(i => {
        fail(ids.has(i.materialId), 'Bahan penerimaan tidak boleh berulang.'); ids.add(i.materialId);
        const ri = r.items.find(x => x.materialId === i.materialId);
        fail(!ri, 'Bahan tidak terdapat dalam permintaan.');
        const m = material(d, i.materialId);
        const converted = quantityInBase(d, m, i.qty, i.unit, `qty-${i.materialId}`, true);
        const qty = converted.qty;
        fail(qty > round(ri.qty - ri.received), 'Jumlah diterima melebihi sisa kebutuhan.', `qty-${i.materialId}`);
        return { materialId: i.materialId, ...converted };
      }).filter(i => i.qty > 0);
      fail(!items.length, 'Isi minimal satu jumlah penerimaan lebih dari nol.');
      const t = { id: next(d, 'receipts', 'TR'), requestId: r.id, date: input.date, userId, note: String(input.note || '').trim(), items };
      items.forEach(i => { const ri = r.items.find(x => x.materialId === i.materialId); ri.received = round(ri.received + i.qty); movement(d, i.materialId, i.qty, 'Penerimaan', t.id, t.date, userId, i); });
      r.status = r.items.every(i => i.received === i.qty) ? 'Diterima Lengkap' : 'Diterima Sebagian';
      d.receipts.push(t); return t;
    }); },
    use(userId, input, op) { return commit(op, d => {
      actor(d, userId, ['staff']); date(input.date); const m = material(d, input.materialId);
      const converted = quantityInBase(d, m, input.qty, input.unit);
      fail(converted.qty > stockOf(d, input.materialId), 'Jumlah melebihi stok tersedia.', 'qty');
      const t = { id: next(d, 'usages', 'PK'), date: input.date, materialId: input.materialId, ...converted, note: String(input.note || '').trim(), userId };
      movement(d, t.materialId, -converted.qty, 'Pemakaian', t.id, t.date, userId, converted); d.usages.push(t); return t;
    }); },
    adjust(userId, input, op) { return commit(op, d => {
      actor(d, userId, ['admin']); date(input.date); material(d, input.materialId);
      fail(!String(input.note || '').trim(), 'Alasan penyesuaian wajib diisi.', 'note');
      const m = material(d, input.materialId), converted = quantityInBase(d, m, input.physical, input.unit, 'physical', true);
      const physical = converted.qty, before = stockOf(d, input.materialId);
      fail(input.expected !== undefined && Number(input.expected) !== before, 'Stok berubah sejak form dibuka. Muat ulang halaman sebelum menyesuaikan.');
      const t = { id: next(d, 'adjustments', 'PS'), date: input.date, materialId: input.materialId, before, physical, ...converted, difference: round(physical - before), note: String(input.note).trim(), userId };
      movement(d, t.materialId, t.difference, 'Penyesuaian', t.id, t.date, userId, converted); d.adjustments.push(t); return t;
    }); },
    saveMaterial(userId, input, op) { return commit(op, d => {
      actor(d, userId, ['admin']);
      for (const field of ['name', 'category', 'unit', 'warehouse']) fail(!String(input[field] || '').trim(), 'Kolom ini wajib diisi.', field);
      fail(!Object.hasOwn(CATEGORIES_BY_WAREHOUSE, input.warehouse), 'Pilih gudang yang valid.', 'warehouse');
      fail(!CATEGORIES_BY_WAREHOUSE[input.warehouse].includes(input.category.trim()), 'Kategori tidak sesuai dengan gudang yang dipilih.', 'category');
      fail(d.materials.some(m => m.id !== input.id && m.name.toLowerCase() === input.name.trim().toLowerCase()), 'Nama bahan sudah digunakan.', 'name');
      const min = amount(input.min, 'min', true);
      let m = input.id ? material(d, input.id) : { id: crypto.randomUUID() };
      const opening = input.id ? 0 : amount(input.opening, 'opening', true);
      const baseUnit = input.unit.trim();
      const units = materialUnits(d, input.id ? m : null, input.units, baseUnit);
      // Ganti satuan dasar hanya mengganti label (angka tidak dikonversi), termasuk pada catatan lama.
      const relabel = (materialId, from, to) => [
        ...d.ledger, ...(d.outletLedger || []), ...d.requests.flatMap(r => r.items), ...d.receipts.flatMap(t => t.items || [t]), ...d.usages, ...d.adjustments,
      ].filter(row => row.materialId === materialId).forEach(row => {
        if (row.unit === from) row.unit = to;
        if (row.inputUnit === from) row.inputUnit = to;
      });
      if (input.id && m.unit !== baseUnit) relabel(m.id, m.unit, baseUnit);
      Object.assign(m, { name: input.name.trim(), category: input.category.trim(), warehouse: input.warehouse, unit: baseUnit, units, min });
      if (!input.id) {
        d.materials.push(m);
        const id = next(d, 'adjustments', 'PS');
        const adjustment = { id, materialId: m.id, date: today(), userId, before: 0, physical: opening, difference: opening, note: 'Saldo awal' };
        movement(d, m.id, opening, 'Penyesuaian', id, adjustment.date, userId);
        d.adjustments.push(adjustment);
      }
      return m;
    }); },
    saveUser(userId, input, op) { return commit(op, d => {
      actor(d, userId, ['owner']);
      fail(!String(input.name || '').trim(), 'Nama wajib diisi.', 'name');
      const username = String(input.username || '').trim().toLowerCase();
      fail(!/^[a-z0-9._-]{3,40}$/.test(username), 'Gunakan 3–40 huruf kecil, angka, titik, garis bawah, atau tanda hubung.', 'username');
      fail(d.users.some(u => u.id !== input.id && u.username === username), 'Nama pengguna sudah digunakan.', 'username');
      fail(!['owner', 'admin', 'staff'].includes(input.role), 'Pilih role yang valid.', 'role');
      fail(input.id === userId && (!input.active || input.role !== 'owner'), 'Superadmin tidak dapat menonaktifkan atau mengubah role akun yang sedang digunakan.');
      let u = input.id ? d.users.find(u => u.id === input.id) : { id: crypto.randomUUID() };
      fail(!u, 'Akun tidak ditemukan.');
      fail(u.registration && u.registration.status !== 'approved', 'Pendaftaran harus ditinjau melalui tindakan Tinjau.');
      fail((!input.id || input.password) && String(input.password || '').length < 6, 'Kata sandi demo minimal 6 karakter.', 'password');
      Object.assign(u, { name: input.name.trim(), username, role: input.role, active: Boolean(input.active) });
      assignOutlet(u, input.outlet);
      if (!input.id) d.users.push(u);
      if (input.password) d.demoCredentials[u.id] = input.password;
      return u;
    }); },
    toggleUser(userId, id, op) { return commit(op, d => {
      actor(d, userId, ['owner']); fail(id === userId, 'Akun yang sedang digunakan tidak dapat dinonaktifkan.');
      const u = d.users.find(u => u.id === id); fail(!u, 'Akun tidak ditemukan.');
      fail(u.registration && u.registration.status !== 'approved', 'Pendaftaran harus ditinjau melalui tindakan Tinjau.');
      u.active = !u.active; return u;
    }); },
  };
}
export const service = createStore(globalThis.localStorage || { getItem: () => null, setItem: () => {} });
