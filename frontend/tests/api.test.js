import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import test, { after, before } from 'node:test';
import ExcelJS from 'exceljs';
import { createApp } from '../../backend/app.js';
import { createStore } from '../../backend/store.js';
import { today } from '../src/utils/format.js';

let server;
let baseUrl;
let store;
let testDatabase;

before(async () => {
  testDatabase = `patawi_test_${process.pid}_${Date.now()}`;
  store = await createStore({ database: testDatabase, cleanupDatabase: true });
  server = createServer(createApp({ store }));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await store?.close();
  if (server?.listening) {
    server.close();
    await once(server, 'close');
  }
});

async function login(username, password = 'patawi123') {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  return { response, data: await response.json() };
}

function request(pathname, token, options = {}) {
  const headers = { ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

test('requires a valid bearer session and does not expose password hashes', async () => {
  const health = await fetch(`${baseUrl}/api/health`);
  assert.equal(health.status, 200);

  const invalid = await login('owner', 'wrong-password');
  assert.equal(invalid.response.status, 401);

  const { response, data } = await login('owner');
  assert.equal(response.status, 200);
  assert.equal(data.user.role, 'owner');
  assert.equal('passwordHash' in data.user, false);

  const stateResponse = await request('/api/state', data.token);
  const state = await stateResponse.json();
  assert.equal(stateResponse.status, 200);
  assert.equal(state.users.some(user => 'passwordHash' in user), false);
  assert.equal('demoCredentials' in state, false);
});

test('records supplier goods once, adds to stock, with role enforcement', async () => {
  const [staff, owner, admin] = await Promise.all(['produksi', 'owner', 'gudang'].map(async name => (await login(name)).data.token));
  assert.equal((await request('/api/reports/stock', staff)).status, 403);
  const stock = () => store.snapshot().ledger.filter(row => row.materialId === 'm11').reduce((sum, row) => sum + row.change, 0);
  const post = (token, body, key) => request('/api/receipts', token, { method: 'POST', headers: { 'Idempotency-Key': key }, body });
  const before = stock();
  const body = { materialId: 'm11', qty: 2.5, date: today() };
  assert.equal((await post(owner, body, 'receipt-owner-001')).status, 403);
  assert.equal((await post(admin, { ...body, qty: 0 }, 'receipt-zero-0001')).status, 400);
  assert.equal((await post(admin, { ...body, qty: -1 }, 'receipt-neg-00001')).status, 400);
  const saved = await (await post(admin, body, 'receipt-save-0001')).json();
  assert.equal((await (await post(admin, body, 'receipt-save-0001')).json()).id, saved.id);
  assert.equal(stock(), before + 2.5);

  const reopened = await createStore({ database: testDatabase });
  const persisted = reopened.snapshot();
  assert.equal(persisted.receipts.find(row => row.id === saved.id).requestId, null);
  assert.equal(persisted.ledger.filter(row => row.ref === saved.id).length, 1);
  await reopened.close();
});

test('validates stock consumption and invalidates a logged-out session', async () => {
  const { data } = await login('produksi');
  const excessive = await request('/api/usages', data.token, {
    method: 'POST',
    headers: { 'Idempotency-Key': 'usage-excess-0001' },
    body: { date: today(), materialId: 'm3', qty: -1 },
  });
  assert.equal(excessive.status, 400);
  assert.equal((await excessive.json()).field, 'qty');

  // Pemakaian dicatat tanpa mengubah stok gudang, juga saat melebihi sisa gudang.
  const ledger = JSON.stringify(store.snapshot().ledger);
  const used = await request('/api/usages', data.token, {
    method: 'POST',
    headers: { 'Idempotency-Key': 'usage-outlet-0001' },
    body: { date: today(), materialId: 'm3', qty: 999 },
  });
  assert.equal(used.status, 400);
  assert.match((await used.json()).error, /di outlet BKR tidak cukup/);
  assert.equal(JSON.stringify(store.snapshot().ledger), ledger);

  const logout = await request('/api/auth/logout', data.token, { method: 'POST' });
  assert.equal(logout.status, 204);
  const afterLogout = await request('/api/state', data.token);
  assert.equal(afterLogout.status, 401);
});

test('filters stock status, protects request status, records opening stock and exports history', async () => {
  const staffLogin = await login('produksi');
  const ownerLogin = await login('owner');
  const adminLogin = await login('gudang');

  const listResponse = await request('/api/materials?gudang=bar&status=AMAN', ownerLogin.data.token);
  const list = await listResponse.json();
  const summaryResponse = await request('/api/materials/summary?gudang=bar&status=AMAN', ownerLogin.data.token);
  const summary = await summaryResponse.json();
  assert.equal(summary.AMAN, list.length);
  assert.equal(summary.total, list.length);

  const forbiddenStatus = await request('/api/request-status', staffLogin.data.token);
  assert.equal(forbiddenStatus.status, 403);

  const materialResponse = await request('/api/materials', adminLogin.data.token, {
    method: 'POST',
    headers: { 'Idempotency-Key': 'material-api-alias-0001' },
    body: {
      name: 'Tes bahan API',
      kategori: 'Kopi',
      gudang: 'bar',
      stok_awal: 5,
      satuan_beli: 'karung',
      satuan_pakai: 'kg',
      konversi: 10,
      batas_minimum: 2,
    },
  });
  assert.equal(materialResponse.status, 201);
  const material = await materialResponse.json();
  assert.equal(material.stock, 5);
  assert.equal(material.satuan_beli, 'karung');
  assert.equal(material.satuan_pakai, 'kg');

  const historyResponse = await request(`/api/history?materialId=${material.id}`, ownerLogin.data.token);
  const history = await historyResponse.json();
  assert.equal(history.some(row => row.type === 'Stok awal' && row.change === 5), true);

  const exportResponse = await request(`/api/history/export?outlet=BKR&from=2020-01-01&to=${today()}`, ownerLogin.data.token);
  assert.equal(exportResponse.status, 200);
  const contentDisposition = exportResponse.headers.get('content-disposition');
  assert.match(contentDisposition, /bkr/i);
  assert.match(contentDisposition, /2020-01-01/);
  assert.match(contentDisposition, new RegExp(today()));
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(Buffer.from(await exportResponse.arrayBuffer()));
  assert.deepEqual(workbook.worksheets.map(sheet => sheet.name), ['Rekap']);
  assert.equal(workbook.getWorksheet('Rekap').getRow(2).getCell(1).value, 'Tanggal');
});

test('persetujuan Admin Gudang memotong stok satu kali dan menolak jumlah melebihi stok', async () => {
  const [staff, owner, admin] = await Promise.all(['produksi', 'owner', 'gudang'].map(async name => (await login(name)).data.token));
  const post = (path, token, body, key) => request(path, token, { method: 'POST', headers: { 'Idempotency-Key': key }, body });
  const material = await (await post('/api/materials', admin, { name: 'Bahan stok sepuluh', category: 'Kopi', warehouse: 'bar', unit: 'kg', min: 0, opening: 10 }, 'stok10-bahan')).json();
  const stock = () => store.snapshot().ledger.filter(row => row.materialId === material.id).reduce((sum, row) => sum + row.change, 0);
  const ask = (qty, key) => post('/api/requests', staff, { date: today(), items: [{ materialId: material.id, qty }] }, key);
  const decide = (id, token, key) => post(`/api/requests/${id}/decision`, token, { approved: true }, key);

  const total = store.snapshot().requests.length;
  const tooMuch = await ask(11, 'stok10-minta-11');
  assert.equal(tooMuch.status, 400);
  assert.match((await tooMuch.json()).error, /Sisa stok: 10 kg/);
  assert.equal(store.snapshot().requests.length, total);
  assert.equal((await ask(10, 'stok10-minta-10')).status, 201);

  const first = await (await ask(6, 'stok10-minta-6a')).json();
  const second = await (await ask(6, 'stok10-minta-6b')).json();
  assert.equal(stock(), 10);
  assert.equal((await decide(first.id, owner, 'stok10-owner')).status, 403);
  assert.equal((await decide(first.id, staff, 'stok10-staf')).status, 403);
  assert.equal((await decide(first.id, admin, 'stok10-setuju-a')).status, 200);
  assert.equal(stock(), 4);
  assert.equal((await decide(first.id, admin, 'stok10-setuju-a2')).status, 400);
  assert.equal((await decide(second.id, admin, 'stok10-setuju-b')).status, 400);
  assert.equal(stock(), 4);
  assert.equal(store.snapshot().requests.find(row => row.id === second.id).status, 'Diajukan');

  const movement = store.snapshot().ledger.find(row => row.ref === first.id);
  assert.deepEqual([movement.type, movement.before, movement.change, movement.after], ['Pengeluaran', 10, -6, 4]);
  const receipt = await post('/api/receipts', admin, { requestId: first.id, date: today(), items: [{ materialId: material.id, qty: 6 }] }, 'stok10-terima');
  assert.equal(receipt.status, 400);
  assert.equal(stock(), 4);
});

test('stok outlet: terima sekali, terpisah per outlet, pemakaian tidak menyentuh gudang', async () => {
  const at = async username => (await login(username)).data.token;
  const [bkr, cilacap, admin, owner] = await Promise.all([at('produksi'), at('dimas'), at('gudang'), at('owner')]);
  const post = (path, token, body, key) => request(path, token, { method: 'POST', headers: { 'Idempotency-Key': key }, body });
  const material = await (await post('/api/materials', admin, { name: 'Gula outlet', category: 'Pemanis', warehouse: 'bar', unit: 'kg', min: 0, opening: 50 }, 'outlet-bahan')).json();
  const warehouse = () => store.snapshot().ledger.filter(row => row.materialId === material.id).reduce((sum, row) => sum + row.change, 0);
  const outletStock = async token => (await (await request('/api/state', token)).json()).outletLedger.filter(row => row.materialId === material.id).reduce((sum, row) => sum + row.change, 0);

  const made = await (await post('/api/requests', bkr, { date: today(), items: [{ materialId: material.id, qty: 10 }] }, 'outlet-minta')).json();
  assert.equal((await post(`/api/requests/${made.id}/decision`, admin, { approved: true }, 'outlet-setuju')).status, 200);
  assert.equal(warehouse(), 40);
  const confirm = (token, qty, key, note) => post(`/api/requests/${made.id}/confirm`, token, { items: [{ materialId: material.id, qty }], note }, key);

  const other = await (await request('/api/state', cilacap)).json();
  assert.equal(other.requests.some(row => row.id === made.id), false);
  assert.equal((await confirm(cilacap, 10, 'outlet-salah')).status, 404);
  assert.equal((await confirm(admin, 10, 'outlet-admin')).status, 403);
  assert.equal((await confirm(owner, 10, 'outlet-owner')).status, 403);
  assert.equal((await confirm(bkr, 9, 'outlet-tanpa-catatan')).status, 400);
  const done = await (await confirm(bkr, 9, 'outlet-terima', 'Kemasan sobek')).json();
  assert.deepEqual([done.status, done.hasDifference], ['Diterima', true]);
  assert.equal((await confirm(bkr, 9, 'outlet-terima-lagi', 'Ulang')).status, 400);
  assert.equal(warehouse(), 40);
  assert.equal(await outletStock(bkr), 9);
  assert.equal(await outletStock(cilacap), 0);

  assert.equal((await post('/api/usages', bkr, { date: today(), materialId: material.id, qty: 2 }, 'outlet-pakai')).status, 201);
  assert.equal((await post('/api/usages', cilacap, { date: today(), materialId: material.id, qty: 1 }, 'outlet-pakai-lain')).status, 400);
  assert.equal(await outletStock(bkr), 7);
  assert.equal(warehouse(), 40);

  const reopened = await createStore({ database: testDatabase });
  assert.equal(reopened.snapshot().outletLedger.length, store.snapshot().outletLedger.length);
  await reopened.close();
});

test('stok opname: stok disamakan, alasan wajib hanya jika ada selisih', async () => {
  const admin = (await login('gudang')).data.token;
  const post = (path, body, key) => request(path, admin, { method: 'POST', headers: { 'Idempotency-Key': key }, body });
  const material = await (await post('/api/materials', { name: 'Bahan opname', category: 'Kopi', warehouse: 'bar', unit: 'kg', min: 0, opening: 20 }, 'opname-bahan')).json();
  const count = (physical, note, key) => post('/api/adjustments', { date: today(), materialId: material.id, physical, note }, key);
  assert.equal((await count(-1, 'x', 'opname-negatif')).status, 400);
  assert.equal((await count(18, '', 'opname-tanpa-alasan')).status, 400);
  assert.equal((await count(20, '', 'opname-sama')).status, 201);
  const saved = await (await count(18, 'Rusak', 'opname-selisih')).json();
  assert.deepEqual([saved.before, saved.physical, saved.difference, saved.note], [20, 18, -2, 'Rusak']);
});

test('impor bahan: hanya Admin Gudang, nama yang sudah ada dilewati, gagal tidak menyimpan sebagian', async () => {
  const [admin, owner] = await Promise.all(['gudang', 'owner'].map(async name => (await login(name)).data.token));
  const post = (token, items, key) => request('/api/materials/import', token, { method: 'POST', headers: { 'Idempotency-Key': key }, body: { items } });
  const item = { name: 'Impor satu', warehouse: 'bar', category: 'Lainnya', unit: 'pcs', min: 3, note: 'pcs/500 ml' };
  assert.equal((await post(owner, [item], 'impor-owner-01')).status, 403);
  const total = store.snapshot().materials.length;
  assert.equal((await post(admin, [item, { ...item, name: 'Impor dua', category: 'Salah' }], 'impor-gagal-01')).status, 400);
  assert.equal(store.snapshot().materials.length, total);
  const result = await (await post(admin, [item, { ...item, name: 'GULA PASIR' }], 'impor-sukses-01')).json();
  assert.deepEqual(result, { added: 1, skipped: ['GULA PASIR'] });
  const reopened = await createStore({ database: testDatabase });
  const saved = reopened.snapshot().materials.find(row => row.name === 'Impor satu');
  assert.equal(saved.note, 'pcs/500 ml');
  assert.equal(reopened.snapshot().ledger.filter(row => row.materialId === saved.id && row.type === 'Stok awal').length, 1);
  await reopened.close();
});

test('outlet melekat pada akun: wajib untuk staf, berlaku langsung saat diganti Owner', async () => {
  const owner = (await login('owner')).data.token;
  const save = (path, method, body, key) => request(path, owner, { method, headers: { 'Idempotency-Key': key }, body });
  const account = { name: 'Rere', username: 'rere', password: 'patawi123', role: 'staff', active: true };
  assert.equal((await save('/api/users', 'POST', account, 'akun-tanpa-outlet')).status, 400);
  const created = await (await save('/api/users', 'POST', { ...account, outlet: 'BKR' }, 'akun-rere-bkr')).json();
  assert.equal(created.outlet, 'BKR');

  const staff = (await login('rere')).data.token;
  const me = async () => (await (await request('/api/auth/me', staff)).json()).user;
  assert.equal((await me()).outlet, 'BKR');
  assert.equal((await save(`/api/users/${created.id}`, 'PATCH', { ...account, password: '', outlet: 'Cilacap' }, 'akun-rere-pindah')).status, 200);
  assert.equal((await me()).outlet, 'Cilacap');

  const admin = await (await save(`/api/users/${created.id}`, 'PATCH', { ...account, password: '', role: 'admin', outlet: 'BKR' }, 'akun-rere-admin')).json();
  assert.equal('outlet' in admin, false);
});

test('satuan dasar bahan dengan riwayat dapat diganti dan tersimpan tanpa mengubah angka', async () => {
  const admin = (await login('gudang')).data.token;
  const rowsFor = state => [...state.ledger, ...state.requests.flatMap(r => r.items), ...state.receipts.flatMap(t => t.items || [t]), ...state.usages, ...state.adjustments].filter(row => row.materialId === 'm11');
  const read = async () => (await request('/api/state', admin)).json();
  const before = await read();
  const material = before.materials.find(m => m.id === 'm11');
  const total = state => state.ledger.filter(r => r.materialId === 'm11').reduce((sum, r) => sum + r.change, 0);
  const response = await request('/api/materials/m11', admin, { method: 'PATCH', headers: { 'Idempotency-Key': 'unit-rename' }, body: { ...material, unit: 'karung', useUnit: 'karung' } });
  assert.equal(response.status, 200);
  const after = await read();
  assert.equal(after.materials.find(m => m.id === 'm11').unit, 'karung');
  assert.ok(rowsFor(after).every(row => (!row.unit || row.unit === 'karung') && row.inputUnit !== material.unit));
  assert.equal(total(after), total(before));
});
