import { card, table, input, select, materialOptions, actions, transactionDetail, transactionLabel, typeName, toast } from '../components/ui.js';
import { escape as e, number, formatDate, inPeriod } from '../utils/format.js';
import { HISTORY_HEADERS, RECAP_HEADERS, PERIOD_NAMES, warehouseName, jakartaToday, weekRange, monthRange, buildRecap, recapValues, recapTitle, recapFilename, periodLabel } from '../utils/recap.js';

const warehouses = [{ value: 'kitchen', label: 'Gudang Kitchen' }, { value: 'bar', label: 'Gudang Bar' }];
const modes = Object.entries(PERIOD_NAMES).map(([value, label]) => ({ value, label }));
const types = ['Penerimaan', 'Pemakaian', { value: 'Penyesuaian', label: 'Stok Opname' }, 'Stok awal', 'Pengeluaran'];
const change = value => `<span class="numeric ${value > 0 ? 'positive' : value < 0 ? 'negative' : ''}">${value > 0 ? '+' : ''}${number(value)}</span>`;

export function history(ctx) {
  const today = jakartaToday();
  return {
    html: card('Pergerakan stok', 'Riwayat bersifat hanya baca. Minggu dihitung Senin–Minggu, zona waktu Asia/Jakarta.', `<div class="tabs" role="tablist" aria-label="Jenis tampilan"><button type="button" role="tab" id="transactions-tab" data-action="transactions" aria-controls="history-panel" aria-selected="true">Riwayat Transaksi</button><button type="button" role="tab" id="recap-tab" data-action="recap" aria-controls="history-panel" aria-selected="false">Rekap</button></div><form id="history-filters" class="filter-grid">${select('Periode', 'mode', modes, '', 'Semua periode')}<div data-period="week">${input('Tanggal dalam minggu', 'week', today, 'type="date"')}</div><div data-period="month">${input('Bulan', 'month', today.slice(0, 7), 'type="month"')}</div><div data-period="range">${input('Dari tanggal', 'from', today, 'type="date"')}</div><div data-period="range">${input('Sampai tanggal', 'to', today, 'type="date"')}</div>${select('Gudang', 'warehouse', warehouses, '', 'Semua gudang')}${select('Bahan', 'materialId', materialOptions(ctx.data), '', 'Semua bahan')}<div data-type-filter>${select('Jenis transaksi', 'type', types, '', 'Semua jenis')}</div></form><p id="filter-error" class="negative" role="alert"></p><div class="button-row history-export-actions"><button type="button" class="btn secondary small" data-action="export-excel">Export Excel</button><button type="button" class="btn secondary small" data-action="export-pdf">Export PDF</button></div>`)
      + card('<span id="history-title">Riwayat transaksi</span>', 'Kuantitas dan saldo sebelum/sesudah ditampilkan terpisah dari satuannya.', `<p id="history-count" class="table-caption"></p><div id="history-panel" role="tabpanel"></div>`),
    mount(root) {
      const form = root.querySelector('#history-filters');
      const materialById = new Map(ctx.data.materials.map(material => [material.id, material]));
      const exportButtons = root.querySelectorAll('.history-export-actions button');
      // Periode tiap tab disimpan sendiri: transaksi mulai dari semua data, rekap dari minggu berjalan.
      const chosen = { transactions: '', recap: 'week' };
      let tab = 'transactions', report = null;
      // Data yang diunduh mengikuti tab dan filter yang sedang tampil.
      const setReport = next => {
        report = next?.rows.length ? next : null;
        exportButtons.forEach(button => { button.disabled = !report; });
      };

      const range = values => {
        if (values.mode === 'week') return values.week ? weekRange(values.week) : null;
        if (values.mode === 'month') return values.month ? monthRange(values.month) : null;
        if (values.mode === 'range') return values.from && values.to && values.from <= values.to ? { from: values.from, to: values.to } : null;
        return { from: '', to: '' };
      };

      const filterNote = () => ['warehouse', 'materialId'].map(name => form.elements[name].selectedOptions[0].textContent).join(' · ');

      const draw = () => {
        const values = Object.fromEntries(new FormData(form));
        chosen[tab] = values.mode;
        form.querySelectorAll('[data-period]').forEach(el => { el.hidden = el.dataset.period !== values.mode; });
        form.querySelector('[data-type-filter]').hidden = tab === 'recap';
        root.querySelector('#history-title').textContent = tab === 'recap' ? 'Rekap per bahan' : 'Riwayat transaksi';
        root.querySelectorAll('[role="tab"]').forEach(el => el.setAttribute('aria-selected', String(el.dataset.action === tab)));
        const period = range(values);
        root.querySelector('#filter-error').textContent = period ? '' : 'Lengkapi tanggal periode. Tanggal awal tidak boleh melewati tanggal akhir.';
        setReport(null);
        if (!period) {
          root.querySelector('#history-count').textContent = '';
          root.querySelector('#history-panel').innerHTML = '';
          return;
        }
        if (tab === 'recap') {
          // Hanya bahan yang stoknya bertambah atau berkurang pada periode ini.
          const rows = buildRecap(ctx.data, { ...period, warehouse: values.warehouse, materialId: values.materialId }).filter(row => row.transaksi);
          // Di PDF, Tanggal sudah diwakili judul.
          setReport({
            filename: recapFilename(values.mode, period.from, period.to).replace(/\.xlsx$/, ''), sheet: 'Rekap',
            title: recapTitle(values.mode, period.from, period.to), note: `${filterNote()} · ${rows.length} bahan dengan transaksi`,
            headers: RECAP_HEADERS, rows: rows.map(recapValues), pdfSkip: 1,
          });
          root.querySelector('#history-count').textContent = `${periodLabel(period.from, period.to)} · ${rows.length} bahan`;
          root.querySelector('#history-panel').innerHTML = table(RECAP_HEADERS, rows.map(row => [
            e(row.tanggal), e(row.bahan), row.gudang, e(row.jenis), change(row.perubahan), e(row.satuan),
            number(row.sebelum), `<strong class="numeric">${number(row.sesudah)}</strong>`, e(row.petugas), row.referensi,
          ]));
          return;
        }
        const rows = ctx.data.ledger.slice().reverse().sort((a, b) => b.date.localeCompare(a.date) || b.time.localeCompare(a.time)).filter(row => {
          const material = materialById.get(row.materialId);
          return Number(row.change) !== 0 && inPeriod(row.date, period.from, period.to) && (!values.warehouse || material?.warehouse === values.warehouse)
            && (!values.materialId || row.materialId === values.materialId) && (!values.type || row.type === values.type);
        });
        root.querySelector('#history-count').textContent = `${rows.length} perubahan stok tercatat`;
        const officer = id => ctx.data.users.find(person => person.id === id)?.name || '';
        const label = period.from ? periodLabel(period.from, period.to) : 'Semua periode';
        setReport({
          filename: `riwayat-transaksi-${period.from ? `${period.from}-${period.to}` : 'semua'}`, sheet: 'Riwayat',
          title: `Riwayat Transaksi Stok · ${label}`, note: `${filterNote()} · ${values.type ? typeName(values.type) : 'Semua jenis'} · ${rows.length} transaksi`,
          headers: HISTORY_HEADERS,
          rows: rows.map(row => {
            const material = materialById.get(row.materialId);
            return [formatDate(row.date), row.time, material?.name, warehouseName(material?.warehouse), typeName(row.type), Number(row.change),
              row.unit, Number(row.before), Number(row.after), officer(row.userId), row.ref];
          }),
        });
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
        'export-excel': async () => {
          if (!report) return;
          const { downloadExcel } = await import('../utils/excel.js');
          await downloadExcel(`${report.filename}.xlsx`, [{ name: report.sheet, title: report.title, headers: report.headers, rows: report.rows }]);
          toast('File Excel berhasil diunduh.');
        },
        'export-pdf': async () => {
          if (!report) return;
          const { tablePdf } = await import('../utils/pdf.js');
          tablePdf({ ...report, headers: report.headers.slice(report.pdfSkip), rows: report.rows.map(row => row.slice(report.pdfSkip)) }).save(`${report.filename}.pdf`);
          toast('File PDF berhasil diunduh.');
        },
      });
      draw();
    },
  };
}
