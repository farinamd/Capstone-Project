import { card, table, input, select, materialOptions, actions, transactionDetail, transactionLabel, toast } from '../components/ui.js';
import { escape as e, number, formatDate, inPeriod } from '../utils/format.js';
import { HISTORY_HEADERS, PERIOD_NAMES, warehouseName, jakartaToday, weekRange, monthRange, buildRecap, recapValues, recapTitle, recapFilename, periodLabel } from '../utils/recap.js';

const warehouses = [{ value: 'kitchen', label: 'Gudang Kitchen' }, { value: 'bar', label: 'Gudang Bar' }];
const modes = Object.entries(PERIOD_NAMES).map(([value, label]) => ({ value, label }));
const types = ['Penerimaan', 'Pemakaian', { value: 'Penyesuaian', label: 'Stok Opname' }, 'Stok awal', 'Pengeluaran'];
const change = value => `<span class="numeric ${value > 0 ? 'positive' : value < 0 ? 'negative' : ''}">${value > 0 ? '+' : ''}${number(value)}</span>`;

export function history(ctx) {
  const today = jakartaToday();
  return {
    html: card('Pergerakan stok', 'Riwayat bersifat hanya baca. Minggu dihitung Senin–Minggu, zona waktu Asia/Jakarta.', `<div class="tabs" role="tablist" aria-label="Jenis tampilan"><button type="button" role="tab" id="transactions-tab" data-action="transactions" aria-controls="history-panel" aria-selected="true">Riwayat Transaksi</button><button type="button" role="tab" id="recap-tab" data-action="recap" aria-controls="history-panel" aria-selected="false">Rekap</button></div><form id="history-filters" class="filter-grid">${select('Periode', 'mode', modes, '', 'Semua periode')}<div data-period="week">${input('Tanggal dalam minggu', 'week', today, 'type="date"')}</div><div data-period="month">${input('Bulan', 'month', today.slice(0, 7), 'type="month"')}</div><div data-period="range">${input('Dari tanggal', 'from', today, 'type="date"')}</div><div data-period="range">${input('Sampai tanggal', 'to', today, 'type="date"')}</div>${select('Gudang', 'warehouse', warehouses, '', 'Semua gudang')}${select('Bahan', 'materialId', materialOptions(ctx.data), '', 'Semua bahan')}<div data-type-filter>${select('Jenis transaksi', 'type', types, '', 'Semua jenis')}</div></form><p id="filter-error" class="negative" role="alert"></p><div class="button-row history-export-actions"><button type="button" class="btn secondary small" data-action="export-recap" hidden>Export rekap Excel</button></div>`)
      + card('<span id="history-title">Riwayat transaksi</span>', 'Kuantitas dan saldo sebelum/sesudah ditampilkan terpisah dari satuannya.', `<p id="history-count" class="table-caption"></p><div id="history-panel" role="tabpanel"></div>`),
    mount(root) {
      const form = root.querySelector('#history-filters');
      const materialById = new Map(ctx.data.materials.map(material => [material.id, material]));
      const exportButton = root.querySelector('[data-action="export-recap"]');
      // Periode tiap tab disimpan sendiri: transaksi mulai dari semua data, rekap dari minggu berjalan.
      const chosen = { transactions: '', recap: 'week' };
      let tab = 'transactions', recap = null;

      const range = values => {
        if (values.mode === 'week') return values.week ? weekRange(values.week) : null;
        if (values.mode === 'month') return values.month ? monthRange(values.month) : null;
        if (values.mode === 'range') return values.from && values.to && values.from <= values.to ? { from: values.from, to: values.to } : null;
        return { from: '', to: '' };
      };

      const draw = () => {
        const values = Object.fromEntries(new FormData(form));
        chosen[tab] = values.mode;
        form.querySelectorAll('[data-period]').forEach(el => { el.hidden = el.dataset.period !== values.mode; });
        form.querySelector('[data-type-filter]').hidden = tab === 'recap';
        root.querySelector('#history-title').textContent = tab === 'recap' ? 'Rekap per bahan' : 'Riwayat transaksi';
        root.querySelectorAll('[role="tab"]').forEach(el => el.setAttribute('aria-selected', String(el.dataset.action === tab)));
        exportButton.hidden = tab !== 'recap';
        const period = range(values);
        root.querySelector('#filter-error').textContent = period ? '' : 'Lengkapi tanggal periode. Tanggal awal tidak boleh melewati tanggal akhir.';
        recap = null;
        exportButton.disabled = true;
        if (!period) {
          root.querySelector('#history-count').textContent = '';
          root.querySelector('#history-panel').innerHTML = '';
          return;
        }
        if (tab === 'recap') {
          const rows = buildRecap(ctx.data, { ...period, warehouse: values.warehouse, materialId: values.materialId });
          recap = { rows, mode: values.mode, ...period };
          exportButton.disabled = !rows.length;
          root.querySelector('#history-count').textContent = `${periodLabel(period.from, period.to)} · ${rows.length} bahan`;
          root.querySelector('#history-panel').innerHTML = table(HISTORY_HEADERS, rows.map(row => [
            e(row.tanggal), row.waktu, e(row.bahan), row.gudang, e(row.jenis), change(row.perubahan), e(row.satuan),
            number(row.sebelum), `<strong class="numeric">${number(row.sesudah)}</strong>`, e(row.petugas), row.referensi,
          ]));
          return;
        }
        const rows = ctx.data.ledger.slice().reverse().sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time)).filter(row => {
          const material = materialById.get(row.materialId);
          return inPeriod(row.date, period.from, period.to) && (!values.warehouse || material?.warehouse === values.warehouse)
            && (!values.materialId || row.materialId === values.materialId) && (!values.type || row.type === values.type);
        });
        root.querySelector('#history-count').textContent = `${rows.length} perubahan stok tercatat`;
        root.querySelector('#history-panel').innerHTML = table(HISTORY_HEADERS, rows.map(row => {
          const material = materialById.get(row.materialId);
          return [
            formatDate(row.date), e(row.time), e(material?.name), warehouseName(material?.warehouse), transactionLabel(row.type), change(row.change),
            e(row.unit), number(row.before), `<strong class="numeric">${number(row.after)}</strong>`, e(ctx.data.users.find(person => person.id === row.userId)?.name),
            `<button type="button" class="text-button" data-action="detail" data-id="${e(row.ref)}">${e(row.ref)}</button>`,
          ];
        }));
      };

      const show = next => {
        tab = next;
        // Rekap selalu punya periode, jadi "Semua periode" tidak berlaku di sana.
        form.elements.mode.options[0].disabled = tab === 'recap';
        form.elements.mode.value = chosen[tab];
        draw();
      };
      form.addEventListener('input', draw);
      form.addEventListener('change', draw);
      actions(root, {
        transactions: () => show('transactions'),
        recap: () => show('recap'),
        detail: id => transactionDetail(ctx, id),
        'export-recap': async () => {
          if (!recap) return;
          const { downloadExcel } = await import('../utils/excel.js');
          await downloadExcel(recapFilename(recap.mode, recap.from, recap.to), [{ name: 'Rekap', title: recapTitle(recap.mode, recap.from, recap.to), headers: HISTORY_HEADERS, rows: recap.rows.map(recapValues) }]);
          toast('File Excel rekap berhasil diunduh.');
        },
      });
      draw();
    },
  };
}
