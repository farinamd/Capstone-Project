import { card, table, badge, input, select, options, textarea, materialOptions, materialUnitOptions, errorBox, bindForm, actions, transactionDetail, confirm, toast, empty } from '../components/ui.js';
import { escape as e, number, quantity, today, formatDate, fullDate, stockStatus, token, round } from '../utils/format.js';
import { stockOf, outletStockOf } from '../services/data.js';
import { service } from '../services/api.js';
import { stockQuantity, toBaseQuantity, unitConversionLabel, unitFactor } from '../utils/units.js';
function updateUnitOptions(field, material) {
  field.disabled = !material;
  field.innerHTML = options(material ? materialUnitOptions(material) : [], '', material ? 'Pilih satuan' : 'Pilih bahan dahulu');
  if (material) field.value = material.unit;
}
function transactionList(ctx, kind) {
  const list=(kind==='receipt'?ctx.data.receipts:kind==='usage'?ctx.data.usages:ctx.data.adjustments).filter(t=>kind!=='usage'||ctx.user.role!=='staff'||t.userId===ctx.user.id).slice().reverse();
  return table(['Nomor / tanggal','Bahan','Jumlah / perubahan','Petugas','Aksi'],list.map(t=>{
    const items=kind==='receipt'?t.items:[{materialId:t.materialId,qty:kind==='usage'?t.qty:t.difference}];
    return [`<strong>${t.id}</strong><small class="block muted">${formatDate(t.date)}</small>`,items.map(i=>e(ctx.data.materials.find(m=>m.id===i.materialId)?.name)).join('<br>'),items.map(i=>{const change=kind==='usage'?-i.qty:i.qty;return `<span class="numeric ${change>0?'positive':change<0?'negative':''}">${change>0?'+':''}${quantity(change,ctx.data.materials.find(m=>m.id===i.materialId)?.unit)}</span>`;}).join('<br>'),e(ctx.data.users.find(u=>u.id===t.userId)?.name),`<button type="button" class="text-button" data-action="detail" data-id="${t.id}">Detail</button>`];
  }));
}
function adjustmentList(ctx) {
  const lastPhysical=new Map();
  const rows=ctx.data.adjustments.map(t=>{
    // Stok awal = hasil opname sebelumnya untuk bahan yang sama; nol bila belum pernah diopname.
    const opening=lastPhysical.get(t.materialId)??0;
    lastPhysical.set(t.materialId,t.physical);
    const m=ctx.data.materials.find(m=>m.id===t.materialId);
    const amount=value=>m?stockQuantity(value,m):number(value);
    return [`<strong>${t.id}</strong><small class="block muted">${formatDate(t.date)}</small>`,e(m?.name),amount(opening),amount(t.before),amount(t.physical),`<span class="numeric ${t.difference>0?'positive':t.difference<0?'negative':''}">${t.difference>0?'+':''}${quantity(t.difference,m?.unit)}</span>`,`<strong>${amount(t.physical)}</strong>`,e(ctx.data.users.find(u=>u.id===t.userId)?.name),`<button type="button" class="text-button" data-action="detail" data-id="${t.id}">Detail</button>`];
  }).reverse();
  return table(['Nomor / tanggal','Bahan','Stok awal','Stok sistem','Stok fisik','Selisih','Stok akhir','Petugas','Aksi'],rows);
}
export function receipts(ctx) {
  const admin=ctx.user.role==='admin';
  const names=ctx.data.materials.map(m=>`<option value="${e(m.name)}"></option>`).join('');
  const form=card('Catat barang masuk','Barang dari supplier yang masuk ke gudang.',`<form id="receipt-form">${input('Nama barang','materialName','','type="search" list="receipt-materials" required autocomplete="off" placeholder="Ketik untuk mencari"')}<datalist id="receipt-materials">${names}</datalist><p class="muted helper">Barang belum terdaftar? <a href="#/materials">Tambah Bahan Baku</a> dulu.</p><div class="form-grid">${input('Jumlah masuk','qty','','type="number" min="0.001" step="0.001" required placeholder="0"')}${select('Satuan','unit',[],'','Pilih barang dahulu','required disabled')}${input('Tanggal terima','date',today(),`type="date" max="${today()}" required`)}</div><div id="receipt-preview" class="stock-box">Pilih barang untuk melihat stoknya.</div>${textarea('Catatan (opsional)','note','','placeholder="Contoh: kiriman supplier pagi" maxlength="1000"')}${errorBox()}<button type="submit" class="btn primary">Simpan penerimaan</button></form>`);
  return {
    html:(admin?form:'')+card('Riwayat penerimaan','Barang masuk yang sudah dicatat.',transactionList(ctx,'receipt')),
    mount(root){
      actions(root,{detail:id=>transactionDetail(ctx,id)}); if(!admin)return;
      const form=root.querySelector('#receipt-form'),unitField=form.elements.unit;let operation=token(),current='';
      const selected=()=>{const name=form.elements.materialName.value.trim().toLowerCase();return ctx.data.materials.find(m=>m.name.toLowerCase()===name);};
      const update=()=>{
        const m=selected();
        if((m?.id||'')!==current){current=m?.id||'';updateUnitOptions(unitField,m);}
        const box=root.querySelector('#receipt-preview');
        if(!m){box.textContent=form.elements.materialName.value?'Pilih barang dari daftar yang muncul.':'Pilih barang untuk melihat stoknya.';return;}
        const stock=stockOf(ctx.data,m.id),added=toBaseQuantity(Number(form.elements.qty.value||0),m,unitField.value||m.unit);
        box.innerHTML=`<span>Stok sekarang: <strong>${stockQuantity(stock,m)}</strong></span><span>Setelah diterima: <strong>${stockQuantity(round(stock+(Number.isFinite(added)?added:0)),m)}</strong></span>`;
      };
      form.addEventListener('input',update);form.addEventListener('change',update);
      bindForm(form,async values=>{
        const m=selected();
        if(!m)throw Object.assign(new Error('Barang belum terdaftar. Pilih dari daftar atau tambahkan di Tambah Bahan Baku.'),{field:'materialName'});
        const t=await service.receive(ctx.user.id,{materialId:m.id,qty:values.qty,unit:values.unit,date:values.date,note:values.note},operation);
        operation=token();toast(`Penerimaan ${t.id} berhasil disimpan.`);ctx.refresh();
      });
    },
  };
}
export function usages(ctx) {
  const staff=ctx.user.role==='staff';
  const inOutlet=ctx.data.materials.filter(m=>outletStockOf(ctx.data,ctx.outlet,m.id)>0);
  const incoming=ctx.data.requests.filter(r=>r.status==='Disetujui'&&r.stockDeducted&&r.outlet===ctx.outlet).length;
  const stockHint=`Hanya bahan yang sudah diterima outlet dan stoknya masih ada yang bisa dipilih.${incoming?` <a class="text-button" href="#/outletReceipts">${incoming} kiriman menunggu dikonfirmasi</a>`:''}`;
  const form=card('Catat pemakaian','Mengurangi stok outlet. Stok gudang tidak berubah.',`<form id="usage-form">${input('Tanggal','date',today(),`required type="date" max="${today()}"`)}${select('Bahan','materialId',materialOptions({materials:inOutlet}),inOutlet[0]?.id,inOutlet.length?'Pilih bahan':'Belum ada stok di outlet','required',stockHint)}${select('Satuan input','unit',[],'','Pilih bahan dahulu','required disabled')}<p id="usage-conversion" class="muted helper"></p><div id="available-stock" class="stock-box"></div>${input('Jumlah dipakai','qty','','type="number" min="0.001" step="0.001" required placeholder="0"')}${input('Catatan (opsional)','note','','placeholder="Contoh: produksi latte sore" maxlength="1000"')}${errorBox()}<div class="between wrap"><button type="submit" class="btn primary">Simpan pemakaian</button><span id="remaining-stock" class="muted"></span></div></form>`);
  const todayUsage=ctx.data.usages.filter(t=>t.date===today()&&(!staff||t.userId===ctx.user.id));
  const side=card('Pemakaian hari ini',fullDate(),`${table(['Jam','Bahan','Jumlah','Dicatat oleh'],todayUsage.map(t=>{const m=ctx.data.materials.find(m=>m.id===t.materialId);return[e(t.time||ctx.data.ledger.find(l=>l.ref===t.id)?.time||'—'),e(m.name),quantity(t.qty,m.unit),e(ctx.data.users.find(u=>u.id===t.userId)?.name)];}),'Belum ada pemakaian hari ini.')}`);
  return {
    html:(staff?`<div class="two-columns">${form}${side}</div>`:'')+card(staff?'Riwayat pemakaian Anda':'Daftar pemakaian','Rincian bahan yang digunakan untuk produksi.',transactionList(ctx,'usage')),
    mount(root){
      actions(root,{detail:id=>transactionDetail(ctx,id)});if(!staff)return;
      const form=root.querySelector('#usage-form');let operation=token();
      const unitField=form.elements.unit;
      const update=()=>{const m=ctx.data.materials.find(m=>m.id===form.elements.materialId.value);if(!m)return;const qty=Number(form.elements.qty.value||0),unit=unitField.value||m.unit,factor=unitFactor(m,unit),stock=outletStockOf(ctx.data,ctx.outlet,m.id),converted=toBaseQuantity(qty,m,unit);root.querySelector('#available-stock').innerHTML=`<span>Stok outlet ${e(ctx.outlet)}</span><strong>${stockQuantity(stock,m)}</strong>`;root.querySelector('#remaining-stock').innerHTML=`Sisa setelah disimpan: <strong class="${converted>stock?'negative':''}">${stockQuantity(round(stock-(Number.isFinite(converted)?converted:0)),m)}</strong>`;form.elements.qty.max=factor?round(stock/factor):0;root.querySelector('#usage-conversion').innerHTML=qty>0?unitConversionLabel(qty,m,unitField.value||m.unit):'Konversi ke satuan dasar akan ditampilkan di sini.';};
      const updateUnits=()=>{const m=ctx.data.materials.find(m=>m.id===form.elements.materialId.value);updateUnitOptions(unitField,m);update();};
      form.addEventListener('input',update);unitField.addEventListener('change',update);form.elements.materialId.addEventListener('change',updateUnits);
      bindForm(form,async values=>{const t=await service.use(ctx.user.id,values,operation);operation=token();toast(`Pemakaian ${t.id} berhasil disimpan.`);ctx.refresh();});update();
      updateUnits();
    },
  };
}
export function adjustments(ctx) {
  const admin=ctx.user.role==='admin';
  const form=card('Catat stok opname','Isi jumlah nyata di gudang, bukan angka tambah atau kurang.',`<form id="adjustment-form"><div class="form-grid">${input('Tanggal','date',today(),`required type="date" max="${today()}"`)}${select('Bahan','materialId',materialOptions(ctx.data),ctx.data.materials[0]?.id,'Pilih bahan','required')}${select('Satuan input','unit',[],'','Pilih bahan dahulu','required disabled')}${input('Input Stok Fisik Gudang','physical','','type="number" min="0" step="0.001" required placeholder="0"')}</div><p id="adjustment-conversion" class="muted helper"></p><div class="stock-box" id="system-stock"></div><div class="stock-box" id="stock-difference"></div>${textarea('Alasan (wajib jika ada selisih)','note','','placeholder="Contoh: barang rusak atau salah hitung" maxlength="1000"')}${errorBox()}<button type="submit" class="btn primary">Simpan stok opname</button></form>`);
  return {
    html:(admin?form:'')+card('Daftar stok opname','Stok awal adalah hasil opname sebelumnya, stok sistem adalah stok sesaat sebelum opname ini, dan stok akhir adalah stok setelahnya.',adjustmentList(ctx)),
    mount(root){
      actions(root,{detail:id=>transactionDetail(ctx,id)});if(!admin)return;
      const form=root.querySelector('#adjustment-form');let operation=token(),expected=0;
      const unitField=form.elements.unit;
      const update=()=>{const m=ctx.data.materials.find(m=>m.id===form.elements.materialId.value);if(!m)return;expected=stockOf(ctx.data,m.id);const unit=unitField.value||m.unit,physical=Number(form.elements.physical.value||0),physicalBase=toBaseQuantity(physical,m,unit);root.querySelector('#system-stock').innerHTML=`<span>Stok sistem saat ini</span><strong>${stockQuantity(expected,m)}</strong>`;root.querySelector('#adjustment-conversion').innerHTML=form.elements.physical.value?unitConversionLabel(physical,m,unit):'Stok fisik akan dikonversi ke satuan dasar.';const diff=round((Number.isFinite(physicalBase)?physicalBase:0)-expected);form.elements.note.required=form.elements.physical.value!==''&&diff!==0;root.querySelector('#stock-difference').innerHTML=form.elements.physical.value===''?'<span>Selisih</span><span class="muted">Isi stok fisik terlebih dahulu</span>':`<span>Selisih (satuan dasar)</span><strong class="${diff<0?'negative':'positive'}">${diff>0?'+':''}${quantity(diff,m.unit)}</strong>`;};
      const updateUnits=()=>{const m=ctx.data.materials.find(m=>m.id===form.elements.materialId.value);updateUnitOptions(unitField,m);update();};
      form.addEventListener('input',update);unitField.addEventListener('change',update);form.elements.materialId.addEventListener('change',updateUnits);
      bindForm(form,async values=>{const m=ctx.data.materials.find(m=>m.id===values.materialId),physical=toBaseQuantity(values.physical,m,values.unit);if(!await confirm('Simpan stok opname?',`Stok ${m.name} akan menjadi ${stockQuantity(physical,m)}. Selisih dan alasan akan dicatat dalam satuan dasar.`))return;const t=await service.adjust(ctx.user.id,{...values,expected},operation);operation=token();toast(`Stok opname ${t.id} berhasil disimpan.`);ctx.refresh();});updateUnits();
    },
  };
}
