import { card, table, badge, level, minimumLabel, button, input, select, options, materialDetail, actions, modal, errorBox, bindForm, toast, confirm } from '../components/ui.js';
import { escape as e, number, stockStatus, token } from '../utils/format.js';
import { stockQuantity } from '../utils/units.js';
import { CATEGORIES_BY_WAREHOUSE } from '../services/seed.js';
import { stockOf, outletStockOf } from '../services/data.js';
import { service } from '../services/api.js';
function editMaterial(ctx, id) {
  const saved = ctx.data.materials.find(m => m.id === id);
  const m = saved ? { ...saved, units: [...(saved.units || [])] } : { name:'',category:'',warehouse:'',unit:'',units:[],min:0,opening:0 };
  const operation = token();
  const warehouseOptions = [{ value: 'kitchen', label: 'Gudang Kitchen' }, { value: 'bar', label: 'Gudang Bar' }];
  const hasHistory = id && (ctx.data.ledger.some(row => row.materialId === id) || ctx.data.requests.some(request => request.items.some(item => item.materialId === id)));
  const categoryField = () => select('Kategori', 'category', CATEGORIES_BY_WAREHOUSE[m.warehouse] || [], m.category, 'Pilih kategori', 'required');
  modal(id ? 'Ubah data bahan' : 'Tambah bahan baku', `<form id="material-form">${input('Nama bahan','name',m.name,'required maxlength="100"')}${select('Gudang','warehouse',warehouseOptions,m.warehouse,'Pilih gudang','required')}<div class="category-field">${categoryField()}</div>${input('Satuan dasar','unit',m.unit,'required maxlength="30"', hasHistory ? 'Mengganti satuan tidak mengonversi angka stok.' : 'Satuan dasar menjadi unit pencatatan stok.')}${input('Batas minimum','min',m.min,'required type="number" min="0" step="0.001"')}${id ? '' : input('Jumlah awal','opening','0','required type="number" min="0" step="0.001"')}<div class="form-section"><div class="between"><h3>Satuan alternatif</h3><button type="button" class="btn secondary small" data-add-unit>Tambah satuan</button></div><p class="muted helper">Faktor menyatakan jumlah satuan dasar dalam satu satuan alternatif. Satuan yang sudah dipakai transaksi terkunci.</p><div class="alternative-unit-list"></div></div><p class="notice">${id ? 'Stok hanya berubah melalui transaksi. Satuan dasar dengan riwayat tidak dapat diubah.' : 'Jumlah awal akan dicatat otomatis sebagai Stok awal.'}</p>${errorBox()}<button type="submit" class="btn primary">Simpan bahan</button></form>`, dialog => {
    const form = dialog.querySelector('form');
    let units = [...m.units];
    const unitRows = items => items.map((unit, index) => `<div class="alternative-unit-row">${input('Nama satuan alternatif',`unit-name-${index}`,unit.name,'required maxlength="30" data-unit-name')}${input(`Faktor ke ${form.elements.unit.value || 'satuan dasar'}`,`unit-factor-${index}`,unit.factor,'required type="number" min="0.001" step="0.001" data-unit-factor')}<button type="button" class="btn danger-outline small" data-remove-unit="${index}">Hapus</button></div>`).join('');
    const renderUnits = () => { dialog.querySelector('.alternative-unit-list').innerHTML = unitRows(units); };
    const collectUnits = () => [...dialog.querySelectorAll('.alternative-unit-row')].map(row => ({
      name: row.querySelector('[data-unit-name]').value,
      factor: row.querySelector('[data-unit-factor]').value,
    }));
    dialog.querySelector('[data-add-unit]').addEventListener('click', () => { units = [...collectUnits(), { name:'', factor:'' }]; renderUnits(); });
    dialog.querySelector('.alternative-unit-list').addEventListener('click', event => {
      const remove = event.target.closest('[data-remove-unit]');
      if (!remove) return;
      units = collectUnits(); units.splice(Number(remove.dataset.removeUnit), 1); renderUnits();
    });
    form.elements.warehouse.addEventListener('change', () => {
      m.warehouse = form.elements.warehouse.value;
      m.category = '';
      dialog.querySelector('.category-field').innerHTML = categoryField();
    });
    form.elements.unit.addEventListener('input', () => { units = collectUnits(); renderUnits(); });
    renderUnits();
    bindForm(form, async values => { const unit = values.unit.trim(); if (id && unit && unit !== m.unit && !await confirm('Ubah satuan dasar?', `Satuan ${m.name} akan diganti dari ${m.unit} menjadi ${unit}, termasuk pada riwayat lama. Angka stok, batas minimum, jumlah transaksi, dan faktor satuan alternatif tidak dikonversi.`)) return; await service.saveMaterial(ctx.user.id,{...values,units:collectUnits(),id},operation); dialog.close(); toast('Data bahan berhasil disimpan.'); ctx.refresh(); });
  });
}
function outletStock(ctx) {
  const warehouses = [{ value: 'kitchen', label: 'Gudang Kitchen' }, { value: 'bar', label: 'Gudang Bar' }];
  return {
    html: card(`Stok outlet ${e(ctx.outlet)}`, 'Bertambah saat kiriman gudang diterima, berkurang saat pemakaian dicatat.', `<div class="toolbar"><div class="filter-grow">${input('Cari nama bahan','search','','type="search" placeholder="Cari nama bahan"')}${select('Gudang','warehouse',warehouses,'','Semua gudang')}</div></div><div id="material-results"></div>`),
    mount(root) {
      const draw = () => {
        const search = root.querySelector('#search').value.toLowerCase(), warehouse = root.querySelector('#warehouse').value;
        const rows = ctx.data.materials.filter(m => m.name.toLowerCase().includes(search) && (!warehouse || m.warehouse === warehouse));
        root.querySelector('#material-results').innerHTML = table(['Nama bahan','Gudang','Kategori','Stok outlet','Stok gudang'], rows.map(m => [e(m.name), m.warehouse === 'kitchen' ? 'Kitchen' : 'Bar', e(m.category), `<strong class="numeric">${stockQuantity(outletStockOf(ctx.data, ctx.outlet, m.id), m)}</strong>`, stockQuantity(stockOf(ctx.data, m.id), m)]));
      };
      root.querySelector('#search').addEventListener('input', draw);
      root.querySelector('#warehouse').addEventListener('change', draw);
      draw();
    },
  };
}
function importProducts(ctx) {
  const operation = token();
  modal('Impor dari Excel', `<form id="import-form">${input('File daftar produk (.xlsx)','file','','type="file" accept=".xlsx" required')}<p class="muted helper">Barang baru masuk dengan stok 0. Isi jumlah nyatanya lewat Stok Opname. Barang yang namanya sudah ada tidak diubah.</p><div class="import-preview"></div>${errorBox()}<button type="submit" class="btn primary" disabled>Simpan</button></form>`, dialog => {
    const form = dialog.querySelector('form'), preview = dialog.querySelector('.import-preview'), submit = form.querySelector('[type="submit"]');
    const existing = new Set(ctx.data.materials.map(m => m.name.toLowerCase()));
    let items = [];
    form.querySelector('[type="file"]').addEventListener('change', async event => {
      items = []; submit.disabled = true; preview.textContent = 'Membaca file…';
      try {
        const file = event.target.files[0];
        if (!file) { preview.textContent = ''; return; }
        const [{ default: ExcelJS }, { parseProducts }] = await Promise.all([import('exceljs'), import('../utils/product-import.js')]);
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(await file.arrayBuffer());
        const rows = parseProducts(workbook.worksheets[0]);
        items = rows.filter(row => !existing.has(row.name.toLowerCase()));
        const attention = items.filter(row => row.remarks.length).length;
        preview.innerHTML = `<p><strong>${items.length}</strong> barang akan ditambahkan, <strong>${rows.length - items.length}</strong> sudah ada, <strong>${attention}</strong> perlu dicek.</p>` + table(['Nama barang','Gudang','Kategori','Satuan','Keterangan isi','Minimum','Catatan'], rows.map(row => [e(row.name), row.warehouse === 'kitchen' ? 'Kitchen' : 'Bar', e(row.category), e(row.unit), e(row.note || '—'), number(row.min), e(existing.has(row.name.toLowerCase()) ? 'Sudah ada, dilewati' : row.remarks.join('. '))]));
        submit.disabled = !items.length;
      } catch (error) {
        preview.textContent = error.message || 'File tidak dapat dibaca.';
      }
    });
    bindForm(form, async () => {
      if (!items.length) return;
      const result = await service.importMaterials(ctx.user.id, items.map(({ remarks: _remarks, ...item }) => item), operation);
      dialog.close(); toast(`${result.added} barang berhasil diimpor.`); ctx.refresh();
    });
  });
}
export function materials(ctx) {
  if (ctx.user.role === 'staff') return outletStock(ctx);
  const canEdit = ctx.user.role === 'admin';
  const warehouses = [{ value: 'kitchen', label: 'Gudang Kitchen' }, { value: 'bar', label: 'Gudang Bar' }];
  const statuses = ctx.data.materials.map(m => stockStatus(stockOf(ctx.data,m.id),m.min));
  const summary = `<div class="data-strip" aria-label="Kondisi persediaan"><span><strong>${number(statuses.length)}</strong> jenis bahan</span>${['Aman','Menipis','Habis'].map(status=>`<span>${badge(status)} <strong>${number(statuses.filter(s=>s===status).length)}</strong></span>`).join('')}<div class="warehouse-filter">${select('Gudang','warehouse',warehouses,'','Semua gudang')}</div></div>`;
  return {
    html: summary + card('', '', `<div class="toolbar"><div class="filter-grow">${input('Cari nama bahan','search','','type="search" placeholder="Cari nama bahan"')}${select('Kategori','category',[...new Set(ctx.data.materials.map(m=>m.category))],'','Semua kategori')}${select('Status stok','status',['Aman','Menipis','Habis'],'','Semua status')}</div>${canEdit ? `<div class="button-row">${button('Impor dari Excel','import')}${button('Tambah bahan','add','','primary')}</div>` : ''}</div><div id="material-results"></div><p id="result-count" class="table-caption"></p>`),
    mount(root) {
      const warehouseFilter = root.querySelector('#warehouse');
      const categoryFilter = root.querySelector('#category');
      const updateCategories = reset => {
        const warehouse = warehouseFilter.value;
        const previous = categoryFilter.value;
        const categories = warehouse
          ? [...new Set([...CATEGORIES_BY_WAREHOUSE[warehouse], ...ctx.data.materials.filter(material => material.warehouse === warehouse).map(material => material.category)])]
          : [...new Set(ctx.data.materials.map(material => material.category))];
        const selected = !reset && categories.includes(previous) ? previous : '';
        categoryFilter.innerHTML = options(categories, selected, 'Semua kategori');
      };
      function draw() {
        const search = root.querySelector('#search').value.toLowerCase(), warehouse = warehouseFilter.value, category = categoryFilter.value, status = root.querySelector('#status').value;
        const rows = ctx.data.materials.filter(m=>m.name.toLowerCase().includes(search) && (!warehouse || m.warehouse===warehouse) && (!category || m.category===category) && (!status || stockStatus(stockOf(ctx.data,m.id),m.min)===status));
        root.querySelector('#material-results').innerHTML = table(['Nama bahan','Gudang','Kategori','Satuan dasar','Stok tersedia','Batas minimum','Level stok','Status','Aksi'],rows.map(m=>{const stock=stockOf(ctx.data,m.id);return [`<button class="text-button material-name" data-action="detail" data-id="${m.id}">${e(m.name)}</button>${m.note ? `<small class="muted block">${e(m.note)}</small>` : ''}`,m.warehouse==='kitchen'?'Kitchen':'Bar',e(m.category),e(m.unit),`<strong class="numeric ${stock===0?'negative':''}">${stockQuantity(stock,m)}</strong>`,`<span class="muted numeric">${minimumLabel(m.min,m.unit)}</span>`,level(stock,m.min,m.unit,m.units),badge(stockStatus(stock,m.min)),canEdit ? button('Ubah','edit',m.id,'text-button') : button('Detail','detail',m.id,'text-button')];}));
        root.querySelector('#result-count').textContent = `${rows.length} dari ${ctx.data.materials.length} jenis bahan`;
      }
      warehouseFilter.addEventListener('change',()=>{updateCategories(true);draw();});
      categoryFilter.addEventListener('change',draw);
      root.querySelectorAll('.toolbar input,.toolbar select:not(#category)').forEach(el=>el.addEventListener('input',draw));
      updateCategories(false);
      actions(root,{ import:()=>importProducts(ctx),add:()=>editMaterial(ctx),edit:id=>editMaterial(ctx,id),detail:id=>materialDetail(ctx,id) }); draw();
    },
  };
}
