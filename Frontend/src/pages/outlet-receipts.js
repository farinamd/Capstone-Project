import { card, table, badge, input, textarea, errorBox, bindForm, confirm, toast, empty } from '../components/ui.js';
import { escape as e, quantity, formatDate, token } from '../utils/format.js';
import { outletStockOf } from '../services/data.js';
import { service } from '../services/api.js';

export function outletReceipts(ctx) {
  const mine = ctx.data.requests.filter(r => r.outlet === ctx.outlet && r.stockDeducted);
  const waiting = mine.filter(r => r.status === 'Disetujui');
  const received = mine.filter(r => r.status === 'Diterima').slice().reverse();
  const selected = waiting.find(r => r.id === ctx.params.get('request')) || waiting[0];
  const material = id => ctx.data.materials.find(m => m.id === id);
  const list = waiting.length
    ? `<div class="button-row">${waiting.map(r => `<a class="btn small ${r.id === selected.id ? 'primary' : 'secondary'}" href="#/outletReceipts?request=${encodeURIComponent(r.id)}">${e(r.id)} · ${formatDate(r.date)}</a>`).join('')}</div>`
    : empty('Tidak ada barang yang menunggu diterima.', 'Permintaan yang disetujui Admin Gudang untuk outlet ini akan muncul di sini.');
  const form = selected ? card(`Terima ${selected.id}`, 'Isi sesuai jumlah yang benar-benar sampai di outlet.', `<form id="outlet-receipt-form">${table(['Bahan', 'Disetujui', 'Stok outlet saat ini', 'Jumlah diterima'], selected.items.map(i => {
    const m = material(i.materialId);
    return [e(m.name), quantity(i.qty, m.unit), quantity(outletStockOf(ctx.data, ctx.outlet, m.id), m.unit), input(`Diterima: ${m.name} (${m.unit})`, `qty-${m.id}`, i.qty, 'type="number" min="0" step="0.001" required')];
  }))}${textarea('Catatan (wajib jika jumlah berbeda)', 'note', '', 'maxlength="1000"')}${errorBox()}<button type="submit" class="btn primary">Konfirmasi penerimaan</button></form>`) : '';
  return {
    html: card('Menunggu diterima', `Outlet ${e(ctx.outlet)}`, list) + form + card('Sudah diterima', 'Barang yang sudah masuk stok outlet.', table(['Nomor', 'Diterima pada', 'Bahan', 'Status'], received.map(r => [
      e(r.id), formatDate(r.receivedAt),
      r.items.map(i => `${e(material(i.materialId)?.name)}: ${quantity(i.received, i.unit)}`).join('<br>'),
      `${badge(r.status)} ${r.hasDifference ? badge('Selisih') : ''}${r.receiveNote ? `<small class="block muted">${e(r.receiveNote)}</small>` : ''}`,
    ]), 'Belum ada penerimaan dari gudang.')),
    mount(root) {
      let operation = token();
      bindForm(root.querySelector('#outlet-receipt-form'), async values => {
        if (!await confirm('Konfirmasi penerimaan?', `Stok outlet ${ctx.outlet} akan bertambah. Penerimaan ${selected.id} hanya bisa dikonfirmasi sekali.`)) return;
        await service.confirmReceipt(ctx.user.id, selected.id, { note: values.note, items: selected.items.map(i => ({ materialId: i.materialId, qty: values[`qty-${i.materialId}`] })) }, operation);
        operation = token();
        toast(`${selected.id} diterima. Stok outlet bertambah.`);
        ctx.navigate('outletReceipts');
      });
    },
  };
}
