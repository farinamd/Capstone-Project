import { escape as e, number, stockStatus, quantity, formatDate, roleName } from '../utils/format.js';
import { stockOf } from '../services/data.js';
import { icon } from './icons.js';
import { stockQuantity } from '../utils/units.js';
const STOCK_LEVEL_SCALE_MULTIPLIER = 10;
export const button = (label, action, id = '', kind = 'secondary') => `<button type="button" class="btn ${kind}" data-action="${action}" data-id="${e(id)}">${label}</button>`;
export const badge = status => `<span class="badge ${({ Aman: 'green', Disetujui: 'green', Aktif: 'green', Menipis: 'amber', 'Diterima Sebagian': 'amber', 'Menunggu persetujuan': 'amber', Habis: 'red', Ditolak: 'red', Nonaktif: 'muted-badge', Diajukan: 'blue', Diterima: 'teal', Selisih: 'amber', 'Diterima Lengkap': 'teal' })[status] || ''}">${e(status)}</span>`;
export const typeName = type => type === 'Penyesuaian' ? 'Stok Opname' : type;
export const transactionLabel = type => `<span class="transaction-label transaction-type ${type === 'Penerimaan' ? 'type-receipt' : type === 'Pemakaian' ? 'type-usage' : 'type-adjustment'}">${e(typeName(type))}</span>`;
export const minimumLabel = (min, unit) => min > 0 ? quantity(min, unit) : 'Minimum belum diatur';
export function level(stock, min, unit = '', units = []) {
  const status = stockStatus(stock, min);
  const stockLabel = stockQuantity(stock, { unit, units });
  const label = min > 0
    ? `${stockLabel} / min ${number(min)} ${e(unit)}`
    : `${stockLabel} · Minimum belum diatur`;
  if (!(min > 0)) return `<div class="stock-level-summary">${label}</div>`;
  const statusClass = { Aman: 'green', Menipis: 'amber', Habis: 'red' }[status];
  const percent = Math.max(0, Math.min(100, stock / (min * STOCK_LEVEL_SCALE_MULTIPLIER) * 100));
  const marker = 100 / STOCK_LEVEL_SCALE_MULTIPLIER;
  return `<div class="stock-level-wrap"><div class="stock-level" role="img" aria-label="Stok ${stockLabel}, minimum ${quantity(min, unit)}; skala 0 sampai ${STOCK_LEVEL_SCALE_MULTIPLIER} kali minimum"><span class="stock-level-fill ${statusClass}" style="width:${percent}%"></span><i style="left:${marker}%"></i></div><small class="stock-level-caption">${label}</small><small class="stock-level-scale">Skala bar: 0–${STOCK_LEVEL_SCALE_MULTIPLIER}× minimum</small></div>`;
}
export const empty = (message = 'Belum ada data.', detail = 'Data akan tampil di sini setelah dicatat.') => `<div class="empty"><span class="empty-mark">${icon('empty')}</span><strong>${e(message)}</strong><p>${e(detail)}</p></div>`;
export const PAGE_SIZE = 20;
const pager = total => `<nav class="pager" aria-label="Halaman tabel"><button type="button" class="btn secondary small" data-page="-1" aria-label="Halaman sebelumnya" disabled>&lt;</button><span aria-live="polite">1–${PAGE_SIZE} dari ${total}</span><button type="button" class="btn secondary small" data-page="1" aria-label="Halaman berikutnya">&gt;</button></nav>`;
// Satu pendengar untuk semua tabel, termasuk yang digambar ulang atau berada di dialog.
globalThis.document?.addEventListener('click', event => {
  const button = event.target.closest?.('.pager [data-page]');
  if (!button) return;
  const box = button.closest('.paged'), rows = [...box.querySelectorAll('tbody tr')];
  const last = Math.ceil(rows.length / PAGE_SIZE) - 1;
  const page = Math.min(last, Math.max(0, Number(box.dataset.current || 0) + Number(button.dataset.page)));
  box.dataset.current = page;
  rows.forEach((row, index) => { row.hidden = Math.floor(index / PAGE_SIZE) !== page; });
  box.querySelector('.pager span').textContent = `${page * PAGE_SIZE + 1}–${Math.min(rows.length, (page + 1) * PAGE_SIZE)} dari ${rows.length}`;
  box.querySelector('[data-page="-1"]').disabled = page === 0;
  box.querySelector('[data-page="1"]').disabled = page === last;
});
export function table(headers, rows, emptyMessage = 'Tidak ada data yang ditemukan.', emptyDetail = 'Coba ubah filter atau tambahkan data baru.') {
  if (!rows.length) return empty(emptyMessage, emptyDetail);
  const html = `<div class="table-scroll" tabindex="0" role="region" aria-label="Tabel ${e(headers[0])}"><table><thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map((row, position) => `<tr${position >= PAGE_SIZE ? ' hidden' : ''}>${row.map((cell,index) => `<td data-label="${e(headers[index])}">${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  return rows.length > PAGE_SIZE ? `<div class="paged">${html}${pager(rows.length)}</div>` : html;
}
export const card = (title, sub, body, classes = '') => `<section class="card ${classes}"><div class="card-heading"><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${body}</section>`;
export const options = (items, selected = '', placeholder = '') => `${placeholder ? `<option value="">${e(placeholder)}</option>` : ''}${items.map(i => { const value = typeof i === 'string' ? i : i.value; const label = typeof i === 'string' ? i : i.label; return `<option value="${e(value)}" ${value === selected ? 'selected' : ''}>${e(label)}</option>`; }).join('')}`;
export const materialUnitOptions = material => [
  { value: material.unit, label: material.unit },
  ...(material.units || []).map(unit => ({ value: unit.name, label: unit.name })),
];
export const field = (label, name, input, hint = '') => `<div class="field"><label for="${name}">${label}</label>${input}${hint ? `<small>${hint}</small>` : ''}<span class="field-error" data-error="${name}"></span></div>`;
export const input = (label, name, value = '', attrs = '', hint = '') => field(label, name, `<input id="${name}" name="${name}" value="${e(value)}" ${attrs}>`, hint);
export const select = (label, name, items, selected = '', placeholder = '', attrs = '', hint = '') => field(label, name, `<select id="${name}" name="${name}" ${attrs}>${options(items, selected, placeholder)}</select>`, hint);
export const textarea = (label, name, value = '', attrs = '') => field(label, name, `<textarea id="${name}" name="${name}" rows="3" ${attrs}>${e(value)}</textarea>`);
export const errorBox = () => '<p class="form-error" role="alert" tabindex="-1" hidden></p>';
export const materialOptions = data => data.materials.map(m => ({ value: m.id, label: `${m.name} (${m.unit})` }));
export function periodFields(from = '', to = '') {
  return `${input('Dari tanggal', 'from', from, 'type="date"')}${input('Sampai tanggal', 'to', to, 'type="date"')}`;
}
export function validatePeriod(from, to) { if (from && to && from > to) throw new Error('Tanggal awal tidak boleh melewati tanggal akhir.'); }
export function toast(message, kind = 'success') {
  const el = document.createElement('div'); el.className = `toast ${kind}`;
  el.innerHTML = `${icon(kind === 'error' ? 'alert' : 'check')}<span>${e(message)}</span>`;
  document.querySelector('#toasts').append(el); setTimeout(() => el.remove(), 4500);
}
export function showError(form, err) {
  const box = form.querySelector('.form-error');
  if (box) { box.textContent = err.message || 'Terjadi kesalahan. Silakan coba lagi.'; box.hidden = false; }
  const control = err.field && form.elements?.namedItem(err.field);
  if (control) {
    control.setAttribute('aria-invalid', 'true');
    const inline = form.querySelector(`[data-error="${err.field}"]`);
    if (inline) { inline.textContent = err.message; inline.id = `error-${control.id}`; control.setAttribute('aria-describedby', inline.id); }
    control.focus();
  } else box?.focus();
}
export function bindForm(form, handler) {
  if (!form) return;
  let pending = false;
  form.addEventListener('invalid', ev => {
    ev.preventDefault(); const inline = form.querySelector(`[data-error="${ev.target.name}"]`);
    if (inline) {
      const v = ev.target.validity;
      inline.textContent = v.valueMissing ? 'Kolom ini wajib diisi.' : v.rangeOverflow ? `Nilai tidak boleh melebihi ${ev.target.max}.` : v.rangeUnderflow ? `Nilai minimal ${ev.target.min}.` : v.stepMismatch ? 'Gunakan maksimal 3 angka desimal.' : 'Periksa nilai pada kolom ini.';
      inline.id = `validation-${ev.target.id}`;
      ev.target.setAttribute('aria-describedby', inline.id);
    }
    ev.target.setAttribute('aria-invalid', 'true');
  }, true);
  form.addEventListener('input', ev => { ev.target.removeAttribute('aria-invalid'); const inline = form.querySelector(`[data-error="${ev.target.name}"]`); if (inline) inline.textContent = ''; });
  form.addEventListener('submit', async ev => {
    ev.preventDefault(); if (pending) return;
    form.querySelectorAll('.field-error').forEach(el => el.textContent = '');
    form.querySelectorAll('[aria-invalid]').forEach(el => el.removeAttribute('aria-invalid'));
    const err = form.querySelector('.form-error'); if (err) err.hidden = true;
    pending = true;
    const buttons = [...form.querySelectorAll('button[type="submit"]')];
    buttons.forEach(b => { b.dataset.label = b.textContent; b.disabled = true; b.textContent = form.id === 'login-form' ? 'Masuk…' : 'Menyimpan…'; });
    form.setAttribute('aria-busy', 'true');
    try { await new Promise(resolve => setTimeout(resolve, 160)); await handler(Object.fromEntries(new FormData(form)), form); }
    catch (error) { showError(form, error); }
    finally { pending = false; form.removeAttribute('aria-busy'); buttons.forEach(b => { b.disabled = false; b.textContent = b.dataset.label; }); }
  });
}
export function actions(root, handlers) {
  root.addEventListener('click', ev => {
    const el = ev.target.closest('[data-action]');
    if (!el || !root.contains(el) || !handlers[el.dataset.action]) return;
    ev.preventDefault(); Promise.resolve(handlers[el.dataset.action](el.dataset.id, el)).catch(error => toast(error.message, 'error'));
  });
}
export function modal(title, content, mount) {
  const previous = document.activeElement;
  const dialog = document.createElement('dialog'); dialog.className = 'modal';
  const titleId = `dialog-${crypto.randomUUID()}`;
  dialog.setAttribute('aria-labelledby', titleId);
  dialog.innerHTML = `<div class="modal-head"><h2 id="${titleId}">${e(title)}</h2><button class="icon-button" type="button" aria-label="Tutup dialog" data-close>${icon('close')}</button></div><div class="modal-body">${content}</div>`;
  // Keep label, datalist and input IDs unique when a page also has these fields.
  const idMap = new Map();
  dialog.querySelectorAll('.modal-body [id]').forEach(el => {
    const old = el.id; el.id = `${titleId}-${old}`; idMap.set(old, el.id);
  });
  for (const attr of ['for', 'list', 'aria-describedby', 'aria-labelledby']) {
    dialog.querySelectorAll(`[${attr}]`).forEach(el => {
      el.setAttribute(attr, el.getAttribute(attr).split(' ').map(id => idMap.get(id) || id).join(' '));
    });
  }
  document.querySelector('#modal-root').append(dialog);
  dialog.querySelector('[data-close]').onclick = () => dialog.close();
  dialog.addEventListener('click', ev => { if (ev.target === dialog) { const r = dialog.getBoundingClientRect(); if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) dialog.close(); } });
  dialog.addEventListener('close', () => { dialog.remove(); if (previous?.isConnected) previous.focus(); }, { once: true });
  dialog.showModal(); mount?.(dialog); return dialog;
}
export function confirm(title, message, label = 'Ya, simpan', danger = false) {
  return new Promise(resolve => {
    let accepted = false;
    const d = modal(title, `<p>${e(message)}</p><div class="button-row end"><button type="button" class="btn secondary" data-cancel>Batal</button><button type="button" class="btn ${danger ? 'danger' : 'primary'}" data-confirm>${e(label)}</button></div>`);
    d.querySelector('[data-cancel]').onclick = () => d.close();
    d.querySelector('[data-confirm]').onclick = () => { accepted = true; d.close(); };
    d.addEventListener('close', () => resolve(accepted), { once: true });
  });
}
export function materialDetail(ctx, id) {
  const m = ctx.data.materials.find(m => m.id === id); if (!m) return;
  const stock = stockOf(ctx.data, id);
  const units = (m.units || []).map(unit => `${e(unit.name)} (${number(unit.factor)} ${e(m.unit)})`).join(', ') || 'Belum ada';
  modal(m.name, `<dl class="detail-grid"><div><dt>Gudang</dt><dd>${m.warehouse === 'kitchen' ? 'Kitchen' : 'Bar'}</dd></div><div><dt>Kategori</dt><dd>${e(m.category)}</dd></div><div><dt>Satuan dasar</dt><dd>${e(m.unit)}</dd></div><div><dt>Keterangan isi</dt><dd>${e(m.note || '—')}</dd></div><div><dt>Satuan alternatif</dt><dd>${units}</dd></div><div><dt>Stok tersedia</dt><dd>${stockQuantity(stock, m)}</dd></div><div><dt>Batas minimum</dt><dd>${minimumLabel(m.min, m.unit)}</dd></div><div><dt>Status</dt><dd>${badge(stockStatus(stock, m.min))}</dd></div></dl>${level(stock, m.min, m.unit, m.units)}`);
}
export function requestDetail(ctx, id) {
  const r = ctx.data.requests.find(r => r.id === id); if (!r || (ctx.user.role === 'staff' && r.userId !== ctx.user.id && r.outlet !== ctx.outlet)) return toast('Anda tidak memiliki akses ke permintaan ini.', 'error');
  const user = ctx.data.users.find(u => u.id === r.userId);
  modal(`Rincian ${r.id}`, `<div class="between"><p>${formatDate(r.date, true)} · ${e(user?.name)} · Outlet ${e(r.outlet || 'BKR')}</p>${badge(r.status)}${r.hasDifference ? badge('Selisih') : ''}</div>${r.receiveNote ? `<div class="notice"><strong>Catatan penerimaan outlet</strong><p>${e(r.receiveNote)}</p></div>` : ''}${table(['Bahan', 'Diminta', 'Diterima'], r.items.map(i => { const m = ctx.data.materials.find(m => m.id === i.materialId); return [`${e(m?.name)}${i.note ? `<small class="block muted">${e(i.note)}</small>` : ''}`, quantity(i.qty, i.unit), quantity(i.received, i.unit)]; }))}<p><strong>Catatan pengaju</strong><br>${e(r.note || 'Tidak ada catatan.')}</p>${r.reason ? `<div class="notice danger-notice"><strong>Alasan penolakan</strong><p>${e(r.reason)}</p></div>` : ''}${r.decidedBy ? `<p class="muted">Diproses oleh ${e(ctx.data.users.find(u => u.id === r.decidedBy)?.name)}.</p>` : ''}`);
}
export function transactionDetail(ctx, ref) {
  const d = ctx.data;
  const receipt = d.receipts.find(t => t.id === ref), usage = d.usages.find(t => t.id === ref), adjustment = d.adjustments.find(t => t.id === ref);
  const t = receipt || usage || adjustment;
  if (!t && d.requests.some(r => r.id === ref)) return requestDetail(ctx, ref);
  if (!t) return toast('Transaksi tidak ditemukan.', 'error');
  if ((receipt || adjustment) && ctx.user.role === 'staff' || usage && ctx.user.role !== 'owner' && (ctx.user.role !== 'staff' || usage.userId !== ctx.user.id)) return toast('Anda tidak memiliki akses ke transaksi ini.', 'error');
  const type = receipt ? 'Penerimaan' : usage ? 'Pemakaian' : 'Stok Opname';
  const items = receipt ? t.items : [{ materialId: t.materialId, qty: usage ? t.qty : t.difference }];
  const movements = d.ledger.filter(l => l.ref === ref);
  // Pemakaian baru tidak mengubah stok gudang, jadi tidak ada stok sebelum dan sesudah.
  const headers = movements.length ? ['Bahan', 'Perubahan', 'Stok sebelum', 'Stok sesudah'] : ['Bahan', 'Jumlah dipakai'];
  const body = `<p>${formatDate(t.date, true)} · ${e(d.users.find(u => u.id === t.userId)?.name)} (${e(roleName(d.users.find(u => u.id === t.userId)?.role))})</p>${receipt?.requestId ? `<p>Permintaan: <button class="text-button" data-action="request" data-id="${t.requestId}">${t.requestId}</button></p>` : ''}${table(headers, items.map(i => { const m = d.materials.find(m => m.id === i.materialId), l = movements.find(l => l.materialId === i.materialId); if (!movements.length) return [e(m?.name), quantity(i.qty, m.unit)]; return [e(m?.name), quantity(usage ? -i.qty : i.qty, l?.unit || m.unit), quantity(l?.before || 0, l?.unit || m.unit), quantity(l?.after || 0, l?.unit || m.unit)]; }))}<p><strong>${adjustment ? 'Alasan' : 'Catatan'}</strong><br>${e(t.note || 'Tidak ada catatan.')}</p>`;
  modal(`${type} ${t.id}`, body, root => actions(root, { request: id => requestDetail(ctx, id) }));
}
