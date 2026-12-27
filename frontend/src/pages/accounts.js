import { card, table, badge, button, input, select, textarea, errorBox, bindForm, modal, confirm, toast, actions, showError } from '../components/ui.js';
import { icon } from '../components/icons.js';
import { escape as e, roleName, token, initials } from '../utils/format.js';
import { ValidationError } from '../services/data.js';
import { service } from '../services/api.js';
const accountStatus = user => user.registration?.status === 'pending' ? 'Menunggu persetujuan' : user.registration?.status === 'rejected' ? 'Ditolak' : user.active ? 'Aktif' : 'Nonaktif';
const registrationDate = value => new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
const outletField = selected => `<div data-outlet-field>${select('Outlet', 'outlet', ['BKR', 'Cilacap'], selected, 'Pilih outlet', 'required')}</div>`;
// Pilihan outlet hanya muncul (dan ikut terkirim) untuk Staf Produksi.
function bindOutletField(form) {
  const role = form.querySelector('[name="role"]'), wrapper = form.querySelector('[data-outlet-field]');
  const sync = () => { wrapper.hidden = role.value !== 'staff'; wrapper.querySelector('select').disabled = wrapper.hidden; };
  role.addEventListener('change', sync);
  sync();
}
function editUser(ctx,id){
  const u=ctx.data.users.find(u=>u.id===id)||{name:'',username:'',role:'staff',active:true};const self=id===ctx.user.id;const operation=token();
  modal(id?'Ubah akun':'Tambah akun',`<form id="account-form">${input('Nama lengkap','name',u.name,'required maxlength="80"')}${input('Nama pengguna','username',u.username,'required minlength="3" maxlength="40" autocomplete="off"')}${select('Role','role',[{value:'owner',label:'Superadmin'},{value:'admin',label:'Admin Gudang'},{value:'staff',label:'Staf Produksi'}],u.role,'',self?'disabled':'required')}${outletField(u.outlet)}${select('Status akun','active',[{value:'true',label:'Aktif'},{value:'false',label:'Nonaktif'}],String(u.active),'',self?'disabled':'required')}${input(id?'Kata sandi demo baru (opsional)':'Kata sandi demo','password','','type="password" minlength="6" autocomplete="new-password" '+(id?'':'required'))}<p class="muted">Gunakan kata sandi dummy untuk demonstrasi.</p>${errorBox()}<button type="submit" class="btn primary">Simpan akun</button></form>`,dialog=>{bindOutletField(dialog.querySelector('form'));bindForm(dialog.querySelector('form'),async v=>{if(id&&u.active&&v.active==='false'&&!await confirm('Nonaktifkan akun?',`${u.name} tidak akan dapat masuk ke aplikasi.`,'Ya, nonaktifkan',true))return;await service.saveUser(ctx.user.id,{...v,id,role:self?u.role:v.role,active:self?u.active:v.active==='true'},operation);dialog.close();toast('Akun berhasil disimpan.');ctx.refresh();});});
}
function reviewRegistration(ctx, id) {
  const user = ctx.data.users.find(u => u.id === id);
  if (!user?.registration) return;
  const registration = user.registration, pending = registration.status === 'pending';
  const details = `<dl class="detail-grid"><div><dt>Nama lengkap</dt><dd>${e(user.name)}</dd></div><div><dt>Nama pengguna</dt><dd>${e(user.username)}</dd></div><div><dt>Diajukan</dt><dd>${e(registrationDate(registration.submittedAt))}</dd></div><div><dt>Status</dt><dd>${badge(accountStatus(user))}</dd></div></dl>`;
  const content = pending ? `<form id="registration-review-form">${select('Peran setelah disetujui', 'role', [{value:'staff',label:'Staf Produksi'},{value:'admin',label:'Admin Gudang'}], 'staff', '', 'required')}${outletField('')}${textarea('Alasan penolakan (wajib jika ditolak)', 'reason', '', 'maxlength="500" placeholder="Jelaskan alasan jika pendaftaran ditolak"')}${errorBox()}<div class="button-row"><button type="submit" class="btn primary">Setujui akun</button><button type="button" class="btn danger-outline" data-action="reject-registration">Tolak pendaftaran</button></div><p class="muted helper">Persetujuan mengaktifkan akun dengan peran yang Anda tentukan.</p></form>` : `${registration.reason ? `<div class="notice danger-notice"><strong>Alasan penolakan</strong><p>${e(registration.reason)}</p></div>` : ''}<p class="muted helper">Ditinjau oleh ${e(ctx.data.users.find(u=>u.id===registration.reviewedBy)?.name || 'Superadmin')}${registration.reviewedAt ? ` pada ${e(registrationDate(registration.reviewedAt))}` : ''}.</p>`;
  modal(pending ? 'Tinjau pendaftaran' : 'Rincian pendaftaran', details + content, dialog => {
    if (!pending) return;
    const form = dialog.querySelector('form'), operation = token();
    bindOutletField(form);
    let busy = false;
    const decide = async approved => {
      if (busy) return;
      const values = Object.fromEntries(new FormData(form));
      if (!approved && !values.reason.trim()) return showError(form, new ValidationError('Alasan penolakan wajib diisi.', 'reason'));
      if (approved && values.role === 'staff' && !values.outlet) return showError(form, new ValidationError('Pilih outlet untuk Staf Produksi.', 'outlet'));
      busy = true;
      try {
        if (!await confirm(approved ? 'Setujui pendaftaran akun?' : 'Tolak pendaftaran akun?', approved ? `${user.name} akan mendapat akses sebagai ${roleName(values.role)}${values.outlet ? ` di outlet ${values.outlet}` : ''}.` : `Pendaftaran ${user.name} akan ditolak dan akun tetap tidak dapat masuk.`, approved ? 'Ya, setujui akun' : 'Ya, tolak pendaftaran', !approved)) return;
        await service.reviewRegistration(ctx.user.id, id, { approved, ...values }, operation);
        dialog.close(); toast(approved ? 'Pendaftaran disetujui. Akun sudah dapat masuk.' : 'Pendaftaran berhasil ditolak.'); ctx.refresh();
      } catch (error) { showError(form, error); }
      finally { busy = false; }
    };
    bindForm(form, () => decide(true));
    actions(dialog, { 'reject-registration': () => decide(false) });
  }).classList.add('registration-review');
}
export function accounts(ctx){
  const pending = ctx.data.users.filter(u => u.registration?.status === 'pending');
  const registrationNotice = pending.length ? `<section class="registration-attention"><span class="attention-icon">${icon('accounts')}</span><div><h2>${pending.length} pendaftaran menunggu persetujuan</h2><p>Tinjau pendaftar dan tentukan perannya sebelum mengaktifkan akun.</p></div>${button('Tinjau pendaftaran','pending','','secondary')}</section>` : '';
  return {
    html:registrationNotice+card('Akun tim','Kelola akses Superadmin, Admin Gudang, dan Staf Produksi.',`<div class="toolbar"><div class="filter-grow">${input('Cari akun','search','','type="search" placeholder="Nama atau username"')}${select('Status akun','accountStatus',['Aktif','Nonaktif','Menunggu persetujuan','Ditolak'],'','Semua status')}</div>${button('Tambah akun','add','','primary')}</div><div id="account-results"></div>`)+`<details class="demo-settings"><summary>Pengaturan data demo</summary><p>Reset akan mengembalikan akun, bahan, dan transaksi ke contoh awal. Data tersimpan di database server.</p>${button('Reset data demo','reset','','danger-outline small')}</details>`,
    mount(root){
      const draw=()=>{
        const q=root.querySelector('#search').value.toLowerCase(),status=root.querySelector('#accountStatus').value;
        const rows=ctx.data.users.filter(u=>`${u.name} ${u.username}`.toLowerCase().includes(q)&&(!status||accountStatus(u)===status));
        root.querySelector('#account-results').innerHTML=table(['Nama','Username','Role','Status','Aksi'],rows.map(u=>{
          const waiting=u.registration?.status==='pending',rejected=u.registration?.status==='rejected';
          const controls=waiting?button('Tinjau','review',u.id,'text-button'):rejected?button('Rincian','review',u.id,'text-button'):`${button('Ubah','edit',u.id,'text-button')}${u.id!==ctx.user.id?button(u.active?'Nonaktifkan':'Aktifkan','toggle',u.id,'text-button '+(u.active?'negative':'')):''}`;
          return [`<div class="account-person"><span class="avatar">${e(initials(u.name))}</span><div><strong>${e(u.name)}</strong>${u.id===ctx.user.id?'<small class="block muted">Akun Anda</small>':''}</div></div>`,`<span class="muted">${e(u.username)}</span>`,waiting||rejected?'<span class="muted">Belum ditetapkan</span>':`<span class="role-label">${roleName(u.role)}</span>${u.role==='staff'?`<small class="block muted">${u.outlet?`Outlet ${e(u.outlet)}`:'Outlet belum diatur'}</small>`:''}`,badge(accountStatus(u)),`<div class="button-row">${controls}</div>`];
        }));
      };
      root.querySelector('#search').addEventListener('input',draw);
      root.querySelector('#accountStatus').addEventListener('change',draw);
      let busy=false;
      actions(root,{pending:()=>{root.querySelector('#search').value='';root.querySelector('#accountStatus').value='Menunggu persetujuan';draw();root.querySelector('#account-results .table-scroll')?.focus();},review:id=>reviewRegistration(ctx,id),add:()=>editUser(ctx),edit:id=>editUser(ctx,id),toggle:async id=>{if(busy)return;busy=true;try{const u=ctx.data.users.find(u=>u.id===id);if(!await confirm(u.active?'Nonaktifkan akun?':'Aktifkan akun?',`${u.name} ${u.active?'tidak akan dapat masuk':'akan dapat masuk kembali'} ke aplikasi.`,u.active?'Ya, nonaktifkan':'Ya, aktifkan',u.active))return;await service.toggleUser(ctx.user.id,id,token());toast('Status akun berhasil diperbarui.');ctx.refresh();}finally{busy=false;}},reset:async()=>{if(!await confirm('Reset seluruh data demo?','Semua akun dan transaksi di database server akan diganti dengan data contoh awal. Semua pengguna harus masuk ulang.','Ya, reset data',true))return;await service.reset(ctx.user.id);toast('Data demo dikembalikan ke kondisi awal.');ctx.navigate('login');}});draw();
    },
  };
}
