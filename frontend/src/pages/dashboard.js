import { typeName, table, button, empty, actions, requestDetail, transactionDetail, materialDetail, badge, minimumLabel } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { escape as e, number, quantity, formatDate, today, stockStatus } from '../utils/format.js';
import { stockQuantity } from '../utils/units.js';
import { stockOf, outletStockOf } from '../services/data.js';

const OUTLETS = ['BKR', 'Cilacap'];
const outletFilter = selected => `<label class="outlet-filter">Outlet <select id="dashboard-outlet"><option value="">Semua outlet</option>${OUTLETS.map(name => `<option value="${name}" ${name === selected ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`;
const bindOutletFilter = (root, ctx) => root.querySelector('#dashboard-outlet')?.addEventListener('change', event => {
  ctx.navigate(event.target.value ? `dashboard?outlet=${event.target.value}` : 'dashboard');
});

// Pantauan Superadmin dan Admin Gudang untuk satu outlet: stok outlet, permintaan, dan pergerakannya.
function outletView(ctx, outlet) {
  const d = ctx.data;
  const material = id => d.materials.find(m => m.id === id);
  const requests = d.requests.filter(r => r.outlet === outlet);
  const stock = d.materials.map(m => ({ ...m, stock: outletStockOf(d, outlet, m.id) })).filter(m => m.stock > 0);
  const moves = d.outletLedger.filter(l => l.outlet === outlet);
  const latest = moves.slice().reverse().sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time));
  const metrics = [
    ['Menunggu persetujuan', requests.filter(r => r.status === 'Diajukan').length, 'Menunggu Admin Gudang'],
    ['Menunggu diterima', requests.filter(r => r.status === 'Disetujui' && r.stockDeducted).length, 'Sudah disetujui, belum dikonfirmasi'],
    ['Pemakaian hari ini', moves.filter(l => l.type === 'Pemakaian' && l.date === today()).length, 'Dicatat staf outlet'],
    ['Bahan di outlet', stock.length, 'Stok lebih dari nol'],
  ];
  const card = (title, note, body) => `<section class="card"><div class="section-heading"><div><h2>${title}</h2><p>${note}</p></div></div>${body}</section>`;
  return {
    html: `<div class="dashboard-intro"><div><h2>Outlet ${outlet}</h2><p>Pantau stok, permintaan, dan pemakaian outlet ini.</p></div>${outletFilter(outlet)}</div>
      <section class="operational-metrics" aria-label="Ringkasan outlet">${metrics.map(([label, value, hint]) => `<div class="metric"><span class="metric-label">${label}</span><strong class="metric-value">${number(value)}</strong><span class="metric-hint">${hint}</span></div>`).join('')}</section>
      ${card(`Stok outlet ${outlet}`, 'Barang yang sudah diterima dikurangi pemakaian.', table(['Bahan baku', 'Stok outlet'], stock.map(m => [e(m.name), `<strong>${stockQuantity(m.stock, m)}</strong>`]), 'Belum ada stok di outlet ini.', 'Stok muncul setelah kiriman gudang dikonfirmasi.'))}
      ${card('Permintaan outlet', 'Terbaru di atas.', table(['Nomor', 'Tanggal', 'Bahan', 'Status'], requests.slice().reverse().map(r => [`<button type="button" class="text-button" data-action="request" data-id="${e(r.id)}">${e(r.id)}</button>`, formatDate(r.date), r.items.map(i => e(material(i.materialId)?.name)).join(', '), `${badge(r.status)} ${r.hasDifference ? badge('Selisih') : ''}`]), 'Belum ada permintaan dari outlet ini.', ''))}
      ${card('Pergerakan stok outlet', 'Penerimaan dari gudang dan pemakaian.', table(['Waktu', 'Bahan baku', 'Jenis', 'Perubahan', 'Stok sesudah', 'Petugas'], latest.map(l => [`${formatDate(l.date)} <span class="muted">· ${e(l.time)}</span>`, e(material(l.materialId)?.name), e(l.type), `<span class="numeric ${l.change > 0 ? 'positive' : 'negative'}">${l.change > 0 ? '+' : ''}${quantity(l.change, l.unit)}</span>`, quantity(l.after, l.unit), e(d.users.find(u => u.id === l.userId)?.name)]), 'Belum ada pergerakan stok.', ''))}`,
    mount(root) {
      bindOutletFilter(root, ctx);
      actions(root, { request: id => requestDetail(ctx, id) });
    },
  };
}

export function dashboard(ctx) {
  const { data: d, user: u } = ctx;
  const owner = u.role === 'owner', admin = u.role === 'admin';
  const chosen = ctx.params.get('outlet');
  if ((owner || admin) && OUTLETS.includes(chosen)) return outletView(ctx, chosen);
  const stocks = d.materials.map(m => ({ ...m, stock: stockOf(d, m.id) }));
  // Compare each stock with its own minimum, never quantities in different units.
  const low = stocks.filter(m => m.stock === 0 || m.stock < m.min)
    .sort((a, b) => (a.stock > 0) - (b.stock > 0) || a.stock / (a.min || 1) - b.stock / (b.min || 1));
  const out = low.filter(m => m.stock === 0);
  const pending = d.requests.filter(r => r.status === 'Diajukan');
  const own = d.requests.filter(r => r.userId === u.id);
  const ownPending = own.filter(r => r.status === 'Diajukan');
  const receiptsToday = d.receipts.filter(t => t.date === today());
  const usageToday = d.usages.filter(t => t.userId === u.id && t.date === today());
  const incoming = d.requests.filter(r => r.status === 'Disetujui' && r.stockDeducted && r.outlet === ctx.outlet);
  const metrics = owner ? [
    ['Menunggu persetujuan', pending.length, 'Menunggu Admin Gudang', 'requests', 'amber'],
    ['Stok perlu perhatian', low.length, 'Termasuk bahan yang habis', 'materials', 'amber'],
    ['Bahan habis', out.length, 'Stok tersedia nol', 'materials', 'red'],
    ['Bahan terdaftar', stocks.length, 'Seluruh bahan baku', 'materials', ''],
  ] : admin ? [
    ['Menunggu persetujuan', pending.length, 'Permintaan dari outlet', 'approvals', 'amber'],
    ['Bahan habis', out.length, 'Stok gudang nol', 'materials', 'red'],
    ['Stok perlu perhatian', low.length, 'Di bawah minimum atau habis', 'materials', 'amber'],
    ['Penerimaan hari ini', receiptsToday.length, 'Transaksi barang masuk', 'receipts', ''],
  ] : [
    ['Stok gudang menipis', low.length, 'Di bawah minimum atau habis', 'materials', 'amber'],
    ['Permintaan menunggu', ownPending.length, 'Menunggu Admin Gudang', 'requests', ''],
    ['Pemakaian hari ini', usageToday.length, 'Transaksi yang Anda catat', 'usages', ''],
    ['Menunggu diterima', incoming.length, 'Kiriman gudang untuk outlet ini', 'outletReceipts', 'amber'],
  ];
  const approving = admin && pending.length > 0;
  const attentionCount = owner || admin ? pending.length : low.length;
  const attentionTitle = owner
    ? pending.length ? `${number(pending.length)} permintaan menunggu Admin Gudang` : 'Seluruh permintaan sudah ditinjau'
    : approving ? `${number(pending.length)} permintaan menunggu keputusan Anda`
    : admin ? 'Tidak ada permintaan menunggu persetujuan'
    : low.length ? `${number(low.length)} bahan perlu diperiksa sebelum produksi` : 'Persediaan bahan memenuhi batas minimum';
  const attentionDescription = owner ? 'Pantau kebutuhan tim produksi.'
    : approving ? 'Stok gudang berkurang saat permintaan disetujui.'
    : admin ? 'Catat barang dari supplier begitu sampai di gudang.'
    : `${number(out.length)} bahan habis. Ajukan kebutuhan bahan dan catat setiap pemakaian hari ini.`;
  const attentionAction = owner ? ['requests', 'Lihat permintaan'] : approving ? ['approvals', 'Tinjau permintaan'] : admin ? ['receipts', 'Catat barang masuk'] : ['requests', 'Buat permintaan'];
  const recentRequests = (admin ? pending : owner ? d.requests : own)
    .slice().reverse().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  const queue = recentRequests.length ? `<div class="request-list dashboard-requests">${recentRequests.map(r => {
    const review = admin && r.status === 'Diajukan';
    return `<article class="request-row"><div class="request-meta"><button type="button" class="text-button" data-action="request" data-id="${e(r.id)}">${e(r.id)}</button>${badge(r.status)}</div><p class="request-materials">${r.items.map(i => e(d.materials.find(m => m.id === i.materialId)?.name)).join(', ')}</p><div class="request-foot"><small>${formatDate(r.date)}${owner || admin ? ` · ${e(d.users.find(person => person.id === r.userId)?.name)}` : ''}</small>${review ? `<a class="text-button" href="#/approvals?request=${encodeURIComponent(r.id)}">Tinjau</a>` : ''}</div></article>`;
  }).join('')}</div>` : empty(admin ? 'Tidak ada antrean.' : 'Belum ada permintaan.', admin ? 'Permintaan baru dari outlet akan muncul di sini.' : 'Permintaan barang akan tampil setelah diajukan.');
  // Display only the transaction details available to this role.
  const latest = d.ledger.filter(l => owner || (admin ? ['Penerimaan', 'Penyesuaian', 'Stok awal', 'Pengeluaran'].includes(l.type) : l.userId === u.id && l.type === 'Pemakaian'))
    .slice().reverse().sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time)).slice(0, 5);
  // Pemakaian staf dibaca dari catatan pemakaian, bukan riwayat stok gudang.
  const ownUsages = d.usages.filter(t => t.userId === u.id)
    .slice().reverse().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 5);
  const latestReceipts = d.receipts.slice().reverse().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 2);
  const lowTable = table(['Bahan baku', 'Stok tersedia', 'Minimum', 'Kondisi'], low.slice(0, 6).map(m => [
    `<button type="button" class="text-button material-name" data-action="material" data-id="${e(m.id)}">${e(m.name)}</button><span class="mobile-stock-info">${badge(stockStatus(m.stock,m.min))}</span>`,
    `<strong class="${m.stock === 0 ? 'negative' : ''}">${stockQuantity(m.stock, m)}</strong><small class="mobile-stock-info muted">${minimumLabel(m.min,m.unit)}</small>`,
    `<span class="muted">${minimumLabel(m.min,m.unit)}</span>`, badge(stockStatus(m.stock, m.min)),
  ]), 'Semua bahan memenuhi batas minimum.', 'Bahan dengan stok menipis atau habis akan muncul di sini.');
  return {
    html: `<div class="dashboard-intro"><div><h2>Ringkasan operasional</h2><p>${owner ? 'Pantau persediaan dan keputusan pembelian.' : admin ? 'Kelola barang masuk dan ketepatan stok gudang.' : 'Pantau kebutuhan bahan untuk produksi hari ini.'}</p></div><div class="button-row">${owner ? `${outletFilter('')}<a class="btn secondary" href="#/reports">${icon('reports')}Lihat laporan</a>` : admin ? `${outletFilter('')}<a class="btn secondary" href="#/adjustments">${icon('adjustments')}Stok opname</a>` : `<a class="btn primary" href="#/usages">${icon('plus')}Catat pemakaian</a>`}</div></div>
      <section class="operational-metrics" aria-label="Ringkasan operasional">${metrics.map(([label, value, hint, route, tone]) => `<a href="#/${route}" class="metric" data-metric="${e(label)}"><span class="metric-label">${label}</span><strong class="metric-value ${value > 0 ? tone === 'red' ? 'negative' : tone === 'amber' ? 'warning-text' : '' : ''}">${number(value)}</strong><span class="metric-hint">${hint}</span></a>`).join('')}</section>
      <section class="attention-strip ${attentionCount ? '' : 'attention-clear'}" aria-label="Perlu tindakan"><span class="attention-icon">${icon(attentionCount ? 'alert' : 'check')}</span><div><h2>${attentionTitle}</h2><p>${attentionDescription}</p></div><a class="btn primary" href="#/${attentionAction[0]}">${attentionAction[1]}</a></section>
      <div class="dashboard-workspace"><section class="card stock-overview"><div class="section-heading"><div><div class="heading-with-count"><h2>Prioritas stok</h2><span class="count-label">${number(low.length)} bahan</span></div><p>Stok habis dan bahan di bawah batas minimum.</p></div><a class="text-button" href="#/materials">Lihat semua</a></div>${lowTable}<div class="section-foot">${icon('materials')}<span>${number(stocks.length - low.length)} dari ${number(stocks.length)} bahan memenuhi batas minimum.${low.length > 6 ? ` Menampilkan 6 dari ${number(low.length)} bahan prioritas.` : ''}</span></div></section>
      <aside class="operations-rail"><div class="section-heading"><div><h2>${admin ? 'Antrean persetujuan' : owner ? 'Permintaan terbaru' : 'Permintaan Anda'}</h2><p>${admin ? 'Menunggu keputusan Anda.' : 'Perkembangan permintaan barang.'}</p></div></div>${queue}<a class="rail-link" href="#/${admin ? 'approvals' : 'requests'}">${admin ? 'Lihat persetujuan' : 'Lihat permintaan barang'}</a>${admin ? `<div class="recent-receipts"><h3>Penerimaan terakhir</h3>${latestReceipts.length ? latestReceipts.map(t => `<div class="receipt-preview">${icon('receipts')}<div>${button(e(t.id), 'transaction', t.id, 'text-button')}<small>${formatDate(t.date)} · ${number(t.items.length)} jenis bahan</small></div></div>`).join('') : '<p class="muted">Belum ada penerimaan tercatat.</p>'}</div>` : ''}</aside></div>
      <section class="card activity-section"><div class="section-heading"><div><h2>${!owner && !admin ? 'Pemakaian terbaru Anda' : 'Aktivitas stok terbaru'}</h2><p>${admin ? 'Penerimaan barang, pengeluaran, dan stok opname gudang.' : !owner ? 'Riwayat bahan yang Anda gunakan untuk produksi.' : 'Jejak penerimaan, pengeluaran, dan stok opname.'}</p></div><a class="text-button" href="#/${!owner && !admin ? 'usages' : 'history'}">Lihat riwayat</a></div>${!owner && !admin ? table(['Tanggal', 'Bahan baku', 'Nomor', 'Jumlah'], ownUsages.map(t => [
        formatDate(t.date),
        e(d.materials.find(m => m.id === t.materialId)?.name),
        `<button type="button" class="text-button" data-action="transaction" data-id="${e(t.id)}">${e(t.id)}</button>`,
        `<span class="numeric">${quantity(t.qty, d.materials.find(m => m.id === t.materialId)?.unit)}</span>`,
      ]), 'Belum ada pemakaian yang Anda catat.') : table(['Waktu', 'Bahan baku', 'Transaksi', 'Perubahan', 'Stok akhir'], latest.map(l => [
        `${formatDate(l.date)} <span class="muted">· ${e(l.time)}</span>`,
        e(d.materials.find(m => m.id === l.materialId)?.name),
        `<button type="button" class="text-button transaction-type ${l.type === 'Penerimaan' ? 'type-receipt' : l.type === 'Pemakaian' ? 'type-usage' : 'type-adjustment'}" data-action="transaction" data-id="${e(l.ref)}">${e(typeName(l.type))}</button><small class="block muted">${e(l.ref)}</small>`,
        `<span class="numeric ${l.change > 0 ? 'positive' : l.change < 0 ? 'negative' : ''}">${l.change > 0 ? '+' : ''}${quantity(l.change, l.unit)}</span>`, `<strong class="numeric">${stockQuantity(l.after, d.materials.find(m => m.id === l.materialId))}</strong>`,
      ]), 'Belum ada aktivitas stok.', 'Transaksi akan tampil di sini setelah dicatat.')}</section>`,
    mount(root) {
      bindOutletFilter(root, ctx);
      actions(root, { request: id => requestDetail(ctx, id), transaction: id => transactionDetail(ctx, id), material: id => materialDetail(ctx, id) });
    },
  };
}
