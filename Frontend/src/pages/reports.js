import { card, table, badge, periodFields, validatePeriod, errorBox, bindForm, actions, requestDetail, toast } from '../components/ui.js';
import { stockReport, requestReport } from '../services/data.js';
import { icon } from '../components/icons.js';
import { escape as e, number, formatDate, today, monthStart, downloadCsv } from '../utils/format.js';
export function reports(ctx) {
  let from=monthStart(),to=today(),tab='stock',hasPreview=true;
  const stockHeaders=['Bahan','Satuan','Saldo awal','Penerimaan','Pengeluaran','Pemakaian','Stok Opname','Saldo akhir'];
  const requestHeaders=['Nomor permintaan','Tanggal','Pengaju','Bahan','Satuan','Diminta','Diterima s.d. akhir periode','Status s.d. akhir periode'];
  const exportRows=()=>tab==='stock'?stockReport(ctx.data,from,to).map(m=>[m.name,m.unit,number(m.opening),number(m.received),number(m.issued),number(m.used),number(m.adjusted),number(m.closing)]):requestReport(ctx.data,from,to).map(r=>[r.id,formatDate(r.date),ctx.data.users.find(u=>u.id===r.userId)?.name,ctx.data.materials.find(m=>m.id===r.materialId)?.name,r.unit,number(r.qty),number(r.received),r.status]);
  const excelRows=()=>tab==='stock'?stockReport(ctx.data,from,to).map(m=>[m.name,m.unit,m.opening,m.received,m.issued,m.used,m.adjusted,m.closing]):requestReport(ctx.data,from,to).map(r=>[r.id,r.date,ctx.data.users.find(u=>u.id===r.userId)?.name,ctx.data.materials.find(m=>m.id===r.materialId)?.name,r.unit,r.qty,r.received,r.status]);
  return {
    html:card('Periode laporan','Pilih rentang tanggal untuk meninjau pergerakan stok atau permintaan.',`<form id="report-form" class="report-form"><div class="button-row align-bottom">${periodFields(from,to)}<button type="submit" class="btn primary">Tampilkan laporan</button></div>${errorBox()}</form>`)+`<section class="card print-report"><div class="tabs" role="tablist" aria-label="Jenis laporan"><button type="button" role="tab" id="stock-tab" aria-controls="report-preview" data-action="stock" aria-selected="true">Laporan stok</button><button type="button" role="tab" id="requests-tab" aria-controls="report-preview" data-action="requests" aria-selected="false" tabindex="-1">Permintaan dan penerimaan</button></div><div class="between report-heading wrap"><div><h2 id="report-title"></h2><p id="report-period" class="muted"></p></div><div class="button-row report-actions"><button type="button" class="btn secondary small" data-action="csv">${icon('download')}Ekspor CSV</button><button type="button" class="btn secondary small" data-action="excel">${icon('download')}Export Excel</button><button type="button" class="btn secondary small" data-action="print">${icon('print')}Cetak laporan</button></div></div><div id="report-summary" class="data-strip report-summary" aria-label="Ringkasan laporan"></div><div id="report-preview" role="tabpanel" aria-labelledby="stock-tab"></div><p class="muted table-caption">Kuantitas ditampilkan per bahan dan satuan. Tidak ada penjumlahan lintas satuan.</p></section>`,
    mount(root){
      const draw=()=>{
        root.querySelector('#report-title').textContent=tab==='stock'?'Laporan stok':'Laporan permintaan dan penerimaan';
        root.querySelector('#report-period').textContent=`PATAWI · ${formatDate(from,true)} – ${formatDate(to,true)}`;
        root.querySelectorAll('[role="tab"]').forEach(el=>{const active=el.dataset.action===tab;el.setAttribute('aria-selected',active);el.tabIndex=active?0:-1;});
        root.querySelector('#report-preview').setAttribute('aria-labelledby',tab==='stock'?'stock-tab':'requests-tab');
        const rows=tab==='stock'?stockReport(ctx.data,from,to):requestReport(ctx.data,from,to);
        const uniqueRequests=new Map(tab==='stock'?[]:rows.map(r=>[r.id,r]));
        const summary=tab==='stock'?
          [[rows.length,'bahan dalam laporan'],[rows.filter(m=>m.received>0).length,'bahan dengan penerimaan'],[rows.filter(m=>m.used>0).length,'bahan dengan pemakaian']]:
          [[uniqueRequests.size,'permintaan dalam periode'],[[...uniqueRequests.values()].filter(r=>r.status==='Diajukan').length,'menunggu persetujuan'],[[...uniqueRequests.values()].filter(r=>r.status==='Diterima Lengkap').length,'diterima lengkap']];
        root.querySelector('#report-summary').innerHTML=summary.map(([count,label])=>`<span><strong>${number(count)}</strong> ${label}</span>`).join('');
        if(tab==='stock')root.querySelector('#report-preview').innerHTML=table(stockHeaders,rows.map(m=>[e(m.name),e(m.unit),number(m.opening),`<span class="positive">${number(m.received)}</span>`,number(m.issued),number(m.used),number(m.adjusted),`<strong>${number(m.closing)}</strong>`]));
        else root.querySelector('#report-preview').innerHTML=table(requestHeaders,rows.map(r=>[`<button type="button" class="text-button" data-action="detail" data-id="${r.id}">${r.id}</button>`,formatDate(r.date),e(ctx.data.users.find(u=>u.id===r.userId)?.name),e(ctx.data.materials.find(m=>m.id===r.materialId)?.name),e(r.unit),number(r.qty),number(r.received),badge(r.status)]));
      };
      const form=root.querySelector('#report-form');
      bindForm(form,v=>{validatePeriod(v.from,v.to);if(!v.from||!v.to)throw new Error('Tanggal awal dan akhir wajib diisi.');from=v.from;to=v.to;hasPreview=true;draw();toast('Laporan berhasil diperbarui.');});
      form.querySelectorAll('input').forEach(el=>{el.required=true;el.max=today();});
      actions(root,{stock:()=>{tab='stock';draw();},requests:()=>{tab='requests';draw();},detail:id=>requestDetail(ctx,id),csv:()=>{if(hasPreview)downloadCsv(`patawi2-${tab}-${from}-${to}.csv`,tab==='stock'?stockHeaders:requestHeaders,exportRows());},excel:async()=>{if(hasPreview){const { downloadExcel }=await import('../utils/excel.js');await downloadExcel(`patawi2-${tab}-${from}-${to}.xlsx`,[{name:tab==='stock'?'Laporan stok':'Permintaan',headers:tab==='stock'?stockHeaders:requestHeaders,rows:excelRows()}]);toast('File Excel laporan berhasil diunduh.');}},print:()=>window.print()});
      root.querySelector('.tabs').addEventListener('keydown',ev=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(ev.key))return;ev.preventDefault();tab=ev.key==='Home'?'stock':ev.key==='End'?'requests':tab==='stock'?'requests':'stock';draw();root.querySelector('[role="tab"][aria-selected="true"]').focus();});draw();
    },
  };
}
