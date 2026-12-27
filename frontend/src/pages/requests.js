import { card, table, badge, button, input, select, options, textarea, errorBox, materialOptions, materialUnitOptions, periodFields, validatePeriod, bindForm, actions, requestDetail, confirm, showError, toast, empty } from '../components/ui.js';
import { escape as e, quantity, today, formatDate, inPeriod, STATUSES, stockStatus, token } from '../utils/format.js';
import { stockOf, ValidationError } from '../services/data.js';
import { service } from '../services/api.js';
import { stockQuantity, unitConversionLabel } from '../utils/units.js';
function requestList(ctx, rows) {
  if (!rows.length) return empty('Tidak ada permintaan yang ditemukan.', 'Coba ubah pencarian atau periode yang dipilih.');
  return `<div class="request-list">${rows.slice().reverse().map(r=>`<div class="request-row"><div><button class="text-button" data-action="detail" data-id="${r.id}">${r.id}</button><span class="muted"> · ${formatDate(r.date)} · ${e(ctx.data.users.find(u=>u.id===r.userId)?.name)}</span><small>${r.items.map(i=>e(ctx.data.materials.find(m=>m.id===i.materialId)?.name)).join(', ')}</small>${r.reason ? `<small class="negative">Alasan: ${e(r.reason)}</small>`:''}</div><div>${badge(r.status)} ${r.hasDifference ? badge('Selisih') : ''}</div></div>`).join('')}</div>`;
}
export function requests(ctx) {
  const staff = ctx.user.role === 'staff', draft = [];
  const own = ctx.data.requests.filter(r=>!staff || r.userId===ctx.user.id);
  const create = card('Permintaan baru','Nomor permintaan diberikan otomatis saat dikirim.',`<form id="request-item-form"><div class="form-section"><h3>Informasi permintaan</h3>${input('Tanggal','date',today(),'type="date" required max="'+today()+'"')}</div><h3>Tambah bahan ke permintaan</h3><div class="form-grid">${select('Bahan','materialId',materialOptions(ctx.data),'','Pilih bahan','required')}${select('Satuan input','unit',[],'','Pilih bahan dahulu','required disabled')}${input('Jumlah diminta','qty','','type="number" min="0.001" step="0.001" required placeholder="0"')}<div class="field-wide"><p id="request-conversion" class="muted helper"></p>${input('Catatan bahan (opsional)','itemNote','','placeholder="Kebutuhan menu harian" maxlength="300"')}</div></div><div id="request-stock" class="stock-box">Pilih bahan untuk melihat stok tersedia dan satuannya.</div>${errorBox()}<button class="btn secondary" type="submit">Tambah ke daftar</button></form><div class="section-gap divider"><h3>Daftar bahan yang diminta</h3><p class="muted helper">Tambahkan beberapa bahan, lalu periksa sebelum dikirim ke Admin Gudang.</p><div id="draft-items"></div></div><form id="request-send-form" class="section-gap">${textarea('Catatan permintaan (opsional)','note','','maxlength="1000"')}${errorBox()}<button type="submit" class="btn primary" id="send-request" disabled>Kirim permintaan</button></form>`);
  const list = card('Status permintaan barang','Pantau permintaan dan penerimaannya.',`<div class="list-filters">${input('Cari permintaan','search','','type="search" placeholder="Nomor, pengaju, atau nama bahan"')}${select('Status','status',STATUSES,'','Semua status')}<div class="form-grid">${periodFields()}</div><p id="period-error" class="negative" role="alert"></p></div><div id="request-results"></div>`);
  return {
    html: staff ? create : list,
    mount(root) {
      if (staff) {
        const outlet = ctx.outlet || '';
        const drawDraft=()=>{
          root.querySelector('#draft-items').innerHTML=table(['Bahan','Jumlah dikonversi','Stok saat ini','Aksi'],draft.map(i=>{const m=ctx.data.materials.find(m=>m.id===i.materialId);return [`${e(m.name)}${i.note?`<small class="muted block">${e(i.note)}</small>`:''}`,unitConversionLabel(i.qty,m,i.unit),stockQuantity(stockOf(ctx.data,m.id),m),button('Hapus','remove',m.id,'text-button negative')];}),'Belum ada bahan dalam daftar.','Pilih bahan dan jumlah di atas, lalu klik Tambah ke daftar.');
          root.querySelector('#send-request').disabled=!draft.length;
        };
        actions(root,{remove:id=>{draft.splice(draft.findIndex(i=>i.materialId===id),1);drawDraft();}});
        const itemForm=root.querySelector('#request-item-form');
        const unitField=itemForm.elements.unit;
        const updateItemPreview=()=>{
          const m=ctx.data.materials.find(m=>m.id===itemForm.elements.materialId.value);
          if(!m){unitField.disabled=true;unitField.innerHTML=options([],'','Pilih bahan dahulu');root.querySelector('#request-stock').textContent='Pilih bahan untuk melihat stok tersedia dan satuannya.';root.querySelector('#request-conversion').textContent='';return;}
          const qty=Number(itemForm.elements.qty.value||0);
          root.querySelector('#request-stock').innerHTML=`Stok gudang tersedia: <strong>${stockQuantity(stockOf(ctx.data,m.id),m)}</strong>`;
          root.querySelector('#request-conversion').innerHTML=qty>0?unitConversionLabel(qty,m,unitField.value||m.unit):'Konversi ke satuan dasar akan ditampilkan di sini.';
        };
        const updateUnits=()=>{
          const m=ctx.data.materials.find(m=>m.id===itemForm.elements.materialId.value);
          unitField.disabled=!m;
          unitField.innerHTML=options(m?materialUnitOptions(m):[],'','Pilih bahan dahulu');
          if(m)unitField.value=m.unit;
          updateItemPreview();
        };
        itemForm.elements.materialId.addEventListener('change',updateUnits);
        unitField.addEventListener('change',updateItemPreview);
        itemForm.elements.qty.addEventListener('input',updateItemPreview);
        bindForm(itemForm,values=>{
          if(draft.some(i=>i.materialId===values.materialId))throw new ValidationError('Bahan sudah ada dalam daftar. Hapus baris untuk mengganti jumlah.','materialId');
          if(!Number.isFinite(Number(values.qty))||Number(values.qty)<=0)throw new ValidationError('Jumlah harus lebih dari nol.','qty');
          draft.push({materialId:values.materialId,qty:Number(values.qty),unit:values.unit,note:values.itemNote.trim()});itemForm.elements.qty.value='';itemForm.elements.itemNote.value='';updateItemPreview();drawDraft();
        });
        let operation=token();
        bindForm(root.querySelector('#request-send-form'),async values=>{
          await service.createRequest(ctx.user.id,{date:itemForm.elements.date.value,items:draft,note:values.note,outlet},operation);
          operation=token();
          toast('Permintaan terkirim. Admin gudang akan diberi tahu.');
          ctx.refresh();
        });
        updateUnits();drawDraft();
        return;
      }
      const drawList = () => {
        const q=root.querySelector('#search').value.toLowerCase(),status=root.querySelector('#status').value,from=root.querySelector('#from').value,to=root.querySelector('#to').value;
        try { validatePeriod(from,to);root.querySelector('#period-error').textContent=''; }
        catch(err){root.querySelector('#period-error').textContent=err.message;root.querySelector('#request-results').innerHTML='';return;}
        root.querySelector('#request-results').innerHTML=requestList(ctx,own.filter(r=>(!status||r.status===status)&&inPeriod(r.date,from,to)&&`${r.id} ${ctx.data.users.find(u=>u.id===r.userId)?.name} ${r.items.map(i=>ctx.data.materials.find(m=>m.id===i.materialId)?.name).join(' ')}`.toLowerCase().includes(q)));
      };
      root.querySelectorAll('.list-filters input,.list-filters select').forEach(el=>el.addEventListener('input',drawList));
      actions(root,{detail:id=>requestDetail(ctx,id)});
      drawList();
    },
  };
}
export function approvals(ctx) {
  const pending=ctx.data.requests.filter(r=>r.status==='Diajukan');
  let selected=pending.find(r=>r.id===ctx.params.get('request'))?.id||pending[0]?.id;
  return {
    html:`<div class="approval-grid">${card('Menunggu persetujuan',`${pending.length} permintaan`,`<div id="approval-list"></div>`)}<div id="approval-detail"></div></div>`,
    mount(root){
      const draw=()=>{
        root.querySelector('#approval-list').innerHTML=pending.length?pending.map(r=>`<button type="button" class="approval-item ${selected===r.id?'selected':''}" data-action="select" data-id="${r.id}"><div class="between"><strong>${r.id}</strong><small>${formatDate(r.date)}</small></div><span class="muted">${e(ctx.data.users.find(u=>u.id===r.userId)?.name)} · Outlet ${e(r.outlet || 'BKR')}</span><span>${r.items.map(i=>e(ctx.data.materials.find(m=>m.id===i.materialId)?.name)).join(', ')}</span></button>`).join(''):empty('Tidak ada antrean persetujuan.','Permintaan baru akan muncul di sini.');
        const r=pending.find(r=>r.id===selected);
        root.querySelector('#approval-detail').innerHTML=r?card(r.id,`Diajukan ${e(ctx.data.users.find(u=>u.id===r.userId)?.name)} (Staf Produksi) pada ${formatDate(r.date,true)}`,`${badge(r.status)}${table(['Bahan','Jumlah diminta','Stok saat ini','Batas minimum','Kondisi stok'],r.items.map(i=>{const m=ctx.data.materials.find(m=>m.id===i.materialId),stock=stockOf(ctx.data,m.id);return [`${e(m.name)}${i.note?`<small class="block muted">${e(i.note)}</small>`:''}`,`<strong>${quantity(i.qty,m.unit)}</strong>`,stockQuantity(stock,m),quantity(m.min,m.unit),badge(stockStatus(stock,m.min))];}))}<div class="section-gap"><strong>Catatan pengaju</strong><p class="note-box">${e(r.note||'Tidak ada catatan.')}</p></div><form id="decision-form">${textarea('Alasan penolakan (wajib jika ditolak)','reason','','placeholder="Tulis alasan di sini" maxlength="1000"')}${errorBox()}<div class="button-row"><button type="button" class="btn primary" data-action="approve">Setujui permintaan</button><button type="button" class="btn danger-outline" data-action="reject">Tolak permintaan</button></div></form><p class="muted helper">Stok gudang berkurang saat permintaan disetujui.</p>`):card('Semua sudah ditinjau','',empty('Tidak ada permintaan yang perlu ditinjau.','Lihat Status Permintaan untuk rincian permintaan yang sudah diproses.'));
      };
      let busy=false;
      const decide=async approved=>{
        if(busy)return; const form=root.querySelector('#decision-form'),reason=form.elements.reason.value;
        if(!approved&&!reason.trim()){showError(form,new ValidationError('Alasan penolakan wajib diisi.','reason'));return;}
        busy=true;
        try{
          if(!await confirm(approved?'Setujui permintaan?':'Tolak permintaan?',`${selected} akan ${approved?'disetujui':'ditolak'}. Keputusan yang disimpan tidak dapat diubah.`,approved?'Ya, setujui':'Ya, tolak',!approved))return;
          await service.decide(ctx.user.id,selected,approved,reason,token());toast(`Permintaan berhasil ${approved?'disetujui':'ditolak'}.`);ctx.refresh();
        }catch(err){showError(form,err);}finally{busy=false;}
      };
      actions(root,{select:id=>{selected=id;draw();},approve:()=>decide(true),reject:()=>decide(false)});draw();
    },
  };
}
