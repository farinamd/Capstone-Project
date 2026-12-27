import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, stockOf, stockReport, requestReport } from '../src/services/data.js';
import { DATA_KEY, LEGACY_DATA_KEY, seedData } from '../src/services/seed.js';
import { level, minimumLabel } from '../src/components/ui.js';
import { today, relativeDate, token } from '../src/utils/format.js';
import { canVisit } from '../src/services/auth.js';
const setup=()=>{const map=new Map();return createStore({getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)});};
const registration = (values={}) => ({name:'Anggota Baru',username:'anggota.baru',password:'contoh123',confirmPassword:'contoh123',...values});

test('indikator level stok memakai skala minimum, status warna, dan label tanpa minimum',()=>{
  const twice=level(20,10,'kg'),tenTimes=level(100,10,'kg'),low=level(5,10,'kg'),empty=level(0,10,'kg');
  assert.match(twice,/width:20%/);
  assert.match(tenTimes,/width:100%/);
  assert.match(twice,/left:10%/);
  assert.match(twice,/stock-level-fill green/);
  assert.match(low,/stock-level-fill amber/);
  assert.match(empty,/stock-level-fill red/);
  const unset=level(14.5,0,'kg');
  assert.match(unset,/14,5 kg · Minimum belum diatur/);
  assert.doesNotMatch(unset,/<i|stock-level"/);
  assert.equal(minimumLabel(undefined,'kg'),'Minimum belum diatur');
});

test('data versi lama dimigrasikan ke gudang dan mendapat bahan kitchen dengan saldo awal',()=>{
  const map=new Map(),legacy=seedData();
  legacy.version=1;
  legacy.materials=legacy.materials.filter(material=>!material.id.startsWith('k'));
  legacy.ledger=legacy.ledger.filter(row=>!row.materialId.startsWith('k'));
  legacy.adjustments=legacy.adjustments.filter(row=>!row.materialId.startsWith('k'));
  legacy.materials.forEach(material=>delete material.warehouse);
  map.set(LEGACY_DATA_KEY,JSON.stringify(legacy));
  const migrated=createStore({getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value)}).read();
  assert.equal(migrated.version,3);
  assert.equal(migrated.materials.find(material=>material.id==='m1').warehouse,'bar');
  assert.equal(migrated.materials.find(material=>material.id==='k1').warehouse,'kitchen');
  assert.equal(stockOf(migrated,'k1'),20);
  assert.ok(map.has(DATA_KEY));
});
test('data v2 dimigrasikan tanpa mengubah saldo ledger dan memberi daftar satuan kosong',()=>{
  const map=new Map(),old=seedData();
  old.version=2;
  old.materials.forEach(material=>delete material.units);
  map.set('patawi2.demo.business.v2',JSON.stringify(old));
  const migrated=createStore({getItem:key=>map.get(key)||null,setItem:(key,value)=>map.set(key,value)}).read();
  assert.equal(migrated.version,3);
  assert.deepEqual(migrated.materials.find(material=>material.id==='m1').units,[]);
  assert.deepEqual(migrated.ledger,old.ledger);
  assert.ok(map.has('patawi2.demo.business.v3'));
});

test('pendaftaran tersimpan sebagai akun tanpa akses dan tidak mengubah data inventori',()=>{
  const s=setup(),before=s.read();
  const user=s.register(registration({name:'  Anggota Baru  ',username:'  Anggota.Baru  ',role:'owner',active:true,id:'u1',registration:{status:'approved'}}),token());
  assert.notEqual(user.id,'u1');assert.equal(user.name,'Anggota Baru');assert.equal(user.username,'anggota.baru');
  assert.equal(user.role,'staff');assert.equal(user.active,false);assert.equal(user.registration.status,'pending');
  assert.equal(canVisit(user,'dashboard'),false);
  assert.throws(()=>s.login('anggota.baru','contoh123'),/menunggu persetujuan/);
  assert.throws(()=>s.login('anggota.baru','salah'),/kata sandi salah/);
  assert.throws(()=>s.createRequest(user.id,{date:today(),items:[{materialId:'m1',qty:1}]},token()),/akses/);
  const after=s.read();assert.equal(after.users.find(u=>u.id===user.id).registration.status,'pending');
  for(const key of ['materials','requests','receipts','usages','adjustments','ledger'])assert.deepEqual(after[key],before[key]);
});

test('pendaftaran menolak input tidak valid, username ganda dan pengiriman berulang secara atomik',()=>{
  const s=setup(),before=JSON.stringify(s.read());
  for(const [values,field] of [
    [{name:'  '},'name'],[{name:'x'.repeat(81)},'name'],[{username:'ab'},'username'],[{username:'dua kata'},'username'],
    [{username:' OWNER '},'username'],[{password:'12345',confirmPassword:'12345'},'password'],
    [{password:'x'.repeat(129),confirmPassword:'x'.repeat(129)},'password'],[{confirmPassword:'berbeda'},'confirmPassword'],
  ]){
    assert.throws(()=>s.register(registration(values),token()),err=>err.field===field);
    assert.equal(JSON.stringify(s.read()),before);
  }
  const operation=token();s.register(registration(),operation);
  assert.throws(()=>s.register(registration(),operation),/sudah disimpan/);
  assert.throws(()=>s.register(registration({username:'ANGGOTA.BARU'}),token()),/sudah digunakan/);
  assert.equal(s.read().users.filter(u=>u.username==='anggota.baru').length,1);
});

test('hanya Superadmin dapat meninjau dan akun tertunda tidak bisa diaktifkan melalui pengelolaan biasa',()=>{
  const s=setup(),user=s.register(registration(),token()),before=JSON.stringify(s.read());
  for(const actor of ['u2','u3',user.id])assert.throws(()=>s.reviewRegistration(actor,user.id,{approved:true,role:'staff'},token()),/akses/);
  assert.throws(()=>s.toggleUser('u1',user.id,token()),/harus ditinjau/);
  assert.throws(()=>s.saveUser('u1',{id:user.id,name:user.name,username:user.username,role:'owner',active:true},token()),/harus ditinjau/);
  assert.throws(()=>s.reviewRegistration('u1',user.id,{approved:true,role:'owner'},token()),err=>err.field==='role');
  assert.throws(()=>s.reviewRegistration('u1',user.id,{approved:'true',role:'staff'},token()),/keputusan/);
  assert.equal(JSON.stringify(s.read()),before);
});

test('persetujuan Superadmin mengaktifkan peran yang dipilih dan mempertahankan pengelolaan akun lama',()=>{
  const s=setup(),user=s.register(registration(),token());
  const approved=s.reviewRegistration('u1',user.id,{approved:true,role:'admin'},token());
  assert.equal(approved.active,true);assert.equal(approved.role,'admin');assert.equal(approved.registration.reviewedBy,'u1');
  assert.equal(s.login('Anggota.Baru','contoh123').id,user.id);assert.equal(canVisit(approved,'materials'),true);assert.equal(canVisit(approved,'accounts'),false);
  assert.throws(()=>s.reviewRegistration('u1',user.id,{approved:false,reason:'Ulang'},token()),/sudah diproses/);
  const material=s.saveMaterial(user.id,{name:'Kopi baru',category:'Kopi',warehouse:'bar',unit:'kg',min:1,opening:0},token());assert.equal(stockOf(s.read(),material.id),0);
  const openingAdjustment=s.read().adjustments.find(row=>row.materialId===material.id);
  assert.equal(openingAdjustment.note,'Saldo awal');
  assert.equal(s.read().ledger.find(row=>row.ref===openingAdjustment.id).change,0);
  s.toggleUser('u1',user.id,token());assert.throws(()=>s.login('anggota.baru','contoh123'),/tidak aktif/);
  s.toggleUser('u1',user.id,token());assert.equal(s.login('anggota.baru','contoh123').active,true);
  assert.equal(s.login('owner','patawi123').role,'owner');
});

test('penolakan pendaftaran wajib beralasan dan tetap menolak login serta aktivasi biasa',()=>{
  const s=setup(),user=s.register(registration(),token()),before=JSON.stringify(s.read());
  assert.throws(()=>s.reviewRegistration('u1',user.id,{approved:false,reason:'  '},token()),err=>err.field==='reason');
  assert.throws(()=>s.reviewRegistration('u1',user.id,{approved:false,reason:'x'.repeat(501)},token()),err=>err.field==='reason');
  assert.equal(JSON.stringify(s.read()),before);
  const rejected=s.reviewRegistration('u1',user.id,{approved:false,reason:'  Bukan anggota tim kafe.  '},token());
  assert.equal(rejected.registration.status,'rejected');assert.equal(rejected.registration.reason,'Bukan anggota tim kafe.');assert.equal(rejected.active,false);
  assert.throws(()=>s.login('anggota.baru','contoh123'),/ditolak/);
  assert.throws(()=>s.toggleUser('u1',user.id,token()),/harus ditinjau/);
  assert.throws(()=>s.reviewRegistration('u1',user.id,{approved:true,role:'staff'},token()),/sudah diproses/);
});
test('data awal konsisten antara ledger, penerimaan, permintaan dan laporan',()=>{
  const s=setup(),d=s.read();
  assert.deepEqual(d.materials.map(m=>stockOf(d,m.id)),[14.5,6,18,12,9,3,5,2.5,1.2,22,0,15,20,3,90,2]);
  assert.deepEqual([...new Set(d.materials.map(m=>m.warehouse))].sort(),['bar','kitchen']);
  assert.equal(new Set(d.adjustments.map(row=>row.id)).size,d.adjustments.length);
  for(const r of d.requests)for(const i of r.items)assert.equal(i.received,d.receipts.filter(t=>t.requestId===r.id).flatMap(t=>t.items).filter(t=>t.materialId===i.materialId).reduce((sum,t)=>sum+t.qty,0));
  for(const m of stockReport(d,relativeDate(-30),today()))assert.equal(m.closing,stockOf(d,m.id));
  for(const m of stockReport(d,relativeDate(-2),today()))assert.equal(m.closing,stockOf(d,m.id));
  const balances={};for(const l of d.ledger){assert.equal(l.before,balances[l.materialId]||0);assert.equal(l.after,Math.round((l.before+l.change)*1000)/1000);balances[l.materialId]=l.after;}
});
test('alur lintas role: permintaan multi bahan, persetujuan, penerimaan 6+4, pemakaian, penyesuaian',()=>{
  const s=setup(),start=stockOf(s.read(),'m1');
  const r=s.createRequest('u3',{date:today(),outlet:'Cilacap',items:[{materialId:'m1',qty:10},{materialId:'m9',qty:2}],note:'Uji alur lengkap'},token());
  assert.equal(r.outlet,'Cilacap');
  assert.equal(r.status,'Diajukan');s.decide('u1',r.id,true,'',token());assert.equal(stockOf(s.read(),'m1'),start);
  const op=token();const first=s.receive('u2',{requestId:r.id,date:today(),items:[{materialId:'m1',qty:6},{materialId:'m9',qty:1}]},op);
  assert.equal(s.read().requests.find(x=>x.id===r.id).status,'Diterima Sebagian');assert.equal(stockOf(s.read(),'m1'),start+6);
  const length=s.read().ledger.length;assert.throws(()=>s.receive('u2',{requestId:r.id,date:today(),items:[{materialId:'m1',qty:1}]},op),/sudah disimpan/);assert.equal(s.read().ledger.length,length);
  assert.equal(s.read().ledger.filter(l=>l.ref===first.id).length,2);
  assert.throws(()=>s.receive('u2',{requestId:r.id,date:today(),items:[{materialId:'m1',qty:5}]},token()),/melebihi sisa/);
  s.receive('u2',{requestId:r.id,date:today(),items:[{materialId:'m1',qty:4},{materialId:'m9',qty:1}]},token());
  assert.equal(s.read().requests.find(x=>x.id===r.id).status,'Diterima Lengkap');assert.equal(stockOf(s.read(),'m1'),start+10);
  s.use('u3',{date:today(),materialId:'m1',qty:1.25},token());assert.equal(stockOf(s.read(),'m1'),start+8.75);
  for(const qty of [0,-1,NaN,99999,0.0001])assert.throws(()=>s.use('u3',{date:today(),materialId:'m1',qty},token()));
  const adjustment=s.adjust('u2',{date:today(),materialId:'m1',physical:20,note:'Hitung fisik',expected:start+8.75},token());
  assert.equal(stockOf(s.read(),'m1'),20);assert.equal(adjustment.difference,20-start-8.75);
  assert.equal(stockReport(s.read(),relativeDate(-30),today()).find(m=>m.id==='m1').closing,20);
});
test('penolakan wajib alasan dan keputusan tidak dapat diulang',()=>{
  const s=setup();assert.throws(()=>s.decide('u1','PB-012',false,'  ',token()),/wajib/);
  const r=s.decide('u1','PB-012',false,'Stok cukup',token());assert.equal(r.reason,'Stok cukup');
  assert.throws(()=>s.decide('u1','PB-012',true,'',token()),/sudah diproses/);
  assert.throws(()=>s.receive('u2',{requestId:'PB-012',date:today(),items:[{materialId:'m3',qty:1}]},token()));
});
test('role guard dan service menolak akses yang tidak sesuai',()=>{
  const s=setup();assert.equal(canVisit({role:'staff'},'reports'),false);assert.equal(canVisit({role:'admin'},'accounts'),false);assert.equal(canVisit({role:'owner'},'approvals'),false);assert.equal(canVisit({role:'admin'},'approvals'),true);
  assert.throws(()=>s.decide('u3','PB-012',true,'',token()),/akses/);
  assert.throws(()=>s.use('u2',{date:today(),materialId:'m1',qty:1},token()),/akses/);
  assert.throws(()=>s.adjust('u1',{date:today(),materialId:'m1',physical:0,note:'Uji'},token()),/akses/);
  assert.throws(()=>s.createRequest('u1',{date:today(),items:[{materialId:'m1',qty:1}]},token()),/akses/);
});
test('akun nonaktif tidak bisa login, Superadmin tidak dapat menonaktifkan akun sendiri',()=>{
  const s=setup();assert.equal(s.login('produksi','patawi123').id,'u3');
  s.toggleUser('u1','u3',token());assert.throws(()=>s.login('produksi','patawi123'),/tidak aktif/);
  assert.throws(()=>s.toggleUser('u1','u1',token()),/sedang digunakan/);
  assert.throws(()=>s.saveUser('u1',{id:'u1',name:'Bima',username:'owner',role:'staff',active:true},token()),/sedang digunakan/);
  assert.throws(()=>s.login('owner','salah'),/salah/);
});
test('bahan baru mencatat saldo awal atomik dan memvalidasi gudang kategori serta jumlah',()=>{
  const s=setup(),before=s.read(),operation=token();
  assert.throws(()=>s.saveMaterial('u2',{name:'Tepung salah',category:'Tepung',warehouse:'bar',unit:'kg',min:1,opening:2},token()),err=>err.field==='category');
  assert.throws(()=>s.saveMaterial('u2',{name:'Kopi salah',category:'Kopi',warehouse:'other',unit:'kg',min:1,opening:2},token()),err=>err.field==='warehouse');
  assert.throws(()=>s.saveMaterial('u2',{name:'Kopi salah',category:'Kopi',warehouse:'bar',unit:'kg',min:1,opening:-1},token()),err=>err.field==='opening');
  assert.equal(s.read().materials.length,before.materials.length);
  const m=s.saveMaterial('u2',{name:'Tepung melati',category:'Tepung',warehouse:'kitchen',unit:'kg',min:1,opening:2.5},operation);
  assert.equal(stockOf(s.read(),m.id),2.5);
  const adjustment=s.read().adjustments.find(row=>row.materialId===m.id);
  const ledger=s.read().ledger.find(row=>row.ref===adjustment.id);
  assert.equal(adjustment.note,'Saldo awal');
  assert.equal(ledger.change,2.5);
  assert.equal(ledger.before,0);
  assert.equal(ledger.after,2.5);
  assert.equal(s.read().operations.includes(operation),true);
  s.adjust('u2',{date:today(),materialId:m.id,physical:2,note:'Hitung fisik',expected:2.5},token());assert.equal(stockOf(s.read(),m.id),2);
  assert.throws(()=>s.adjust('u2',{date:today(),materialId:m.id,physical:-1,note:'Uji'},token()));
  assert.throws(()=>s.adjust('u2',{date:today(),materialId:m.id,physical:3,note:'Uji',expected:1},token()),/Stok berubah/);
});
test('konversi satuan alternatif selalu menyimpan request dan ledger dalam satuan dasar',()=>{
  const s=setup();
  const material=s.saveMaterial('u2',{name:'Gula karton',category:'Pemanis',warehouse:'bar',unit:'pack',units:[{name:'karton',factor:12},{name:'sendok',factor:0.333}],min:0,opening:0},token());
  const request=s.createRequest('u3',{date:today(),items:[{materialId:material.id,qty:2,unit:'karton'}]},token());
  assert.equal(request.items[0].qty,24);
  assert.equal(request.items[0].unit,'pack');
  assert.equal(request.items[0].inputUnit,'karton');
  const fractional=s.createRequest('u3',{date:today(),items:[{materialId:material.id,qty:0.005,unit:'sendok'}]},token());
  assert.equal(fractional.items[0].qty,0.002);
  s.decide('u1',request.id,true,'',token());
  const receipt=s.receive('u2',{requestId:request.id,date:today(),items:[{materialId:material.id,qty:0.5,unit:'karton'}]},token());
  assert.equal(receipt.items[0].qty,6);
  assert.equal(s.read().ledger.find(row=>row.ref===receipt.id).change,6);
  assert.equal(s.read().ledger.find(row=>row.ref===receipt.id).unit,'pack');
  const usage=s.use('u3',{date:today(),materialId:material.id,qty:0.125,unit:'karton'},token());
  assert.equal(usage.qty,1.5);
  assert.equal(s.read().ledger.find(row=>row.ref===usage.id).change,-1.5);
  const adjustment=s.adjust('u2',{date:today(),materialId:material.id,physical:0.25,unit:'karton',note:'Hitung fisik'},token());
  assert.equal(adjustment.physical,3);
  assert.equal(adjustment.difference,-1.5);
  assert.equal(stockOf(s.read(),material.id),3);
  assert.ok(s.read().ledger.filter(row=>row.materialId===material.id).every(row=>row.unit==='pack'));
});
test('konversi menolak satuan yang tidak terdaftar dan tidak menyimpan perubahan parsial',()=>{
  const s=setup(),material=s.saveMaterial('u2',{name:'Gula karton',category:'Pemanis',warehouse:'bar',unit:'pack',units:[{name:'karton',factor:12}],min:0,opening:3},token());
  const before=JSON.stringify(s.read());
  assert.throws(()=>s.use('u3',{date:today(),materialId:material.id,qty:1,unit:'pallet'},token()),err=>err.field==='unit');
  assert.equal(JSON.stringify(s.read()),before);
  assert.throws(()=>s.saveMaterial('u2',{...material,units:[{name:'karton',factor:0}]},token()),err=>err.field==='units');
  assert.throws(()=>s.saveMaterial('u2',{...material,units:[{name:'pack',factor:12}]},token()),err=>err.field==='units');
  assert.throws(()=>s.saveMaterial('u2',{...material,units:[{name:'karton',factor:1.2345}]},token()),err=>err.field==='units');
});
test('faktor satuan yang telah dipakai tidak bisa diubah atau dihapus, satuan baru dapat ditambahkan',()=>{
  const s=setup(),material=s.saveMaterial('u2',{name:'Gula karton',category:'Pemanis',warehouse:'bar',unit:'pack',units:[{name:'karton',factor:12}],min:0,opening:24},token());
  s.use('u3',{date:today(),materialId:material.id,qty:1,unit:'karton'},token());
  assert.throws(()=>s.saveMaterial('u2',{...material,unit:'kg'},token()),err=>err.field==='unit');
  assert.throws(()=>s.saveMaterial('u2',{...material,units:[{name:'karton',factor:24}]},token()),err=>err.field==='units');
  assert.throws(()=>s.saveMaterial('u2',{...material,units:[]},token()),err=>err.field==='units');
  const updated=s.saveMaterial('u2',{...material,units:[{name:'karton',factor:12},{name:'pallet',factor:144}]},token());
  assert.deepEqual(updated.units,[{name:'karton',factor:12},{name:'pallet',factor:144}]);
});
test('transaksi gagal tidak mengubah data dan filter laporan menghitung per periode',()=>{
  const s=setup(),before=JSON.stringify(s.read());
  assert.throws(()=>s.receive('u2',{requestId:'PB-011',date:today(),items:[{materialId:'m2',qty:2},{materialId:'m8',qty:99}]},token()));assert.equal(JSON.stringify(s.read()),before);
  const m=stockReport(s.read(),today(),today()).find(m=>m.id==='m3');assert.equal(m.opening,24);assert.equal(m.used,6);assert.equal(m.closing,18);
  assert.equal(requestReport(s.read(),relativeDate(-30),relativeDate(-13)).find(r=>r.id==='PB-008').received,0);
});
test('laporan historis mengikuti akhir periode, catatan bahan tersimpan, data persisten',()=>{
  const map=new Map(),storage={getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v)};
  const s=createStore(storage);
  assert.equal(requestReport(s.read(),relativeDate(-30),relativeDate(-13)).find(r=>r.id==='PB-008').status,'Disetujui');
  assert.equal(requestReport(s.read(),relativeDate(-30),relativeDate(-11)).find(r=>r.id==='PB-008').status,'Diterima Lengkap');
  const r=s.createRequest('u3',{date:relativeDate(-1),items:[{materialId:'m1',qty:2,note:'Menu baru'}]},token());
  s.decide('u1',r.id,true,'',token());
  assert.equal(requestReport(s.read(),relativeDate(-30),relativeDate(-1)).find(x=>x.id===r.id).status,'Diajukan');
  assert.equal(createStore(storage).read().requests.find(x=>x.id===r.id).items[0].note,'Menu baru');
  for(const row of stockReport(s.read(),today(),today()))assert.equal(Object.is(row.used,-0),false);
});
