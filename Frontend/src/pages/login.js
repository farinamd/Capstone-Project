import { authLayout } from '../components/auth-layout.js';
import { input, bindForm, errorBox, actions } from '../components/ui.js';
import { auth } from '../services/auth.js';
export function renderLogin(root, navigate) {
  root.innerHTML = authLayout(`<span class="login-eyebrow">Selamat datang kembali</span><h2>Masuk</h2><p>Gunakan akun yang sudah diaktifkan oleh Owner.</p><form id="login-form">${input('Nama pengguna', 'username', '', 'autocomplete="username" placeholder="Masukkan nama pengguna" required')}${input('Kata sandi', 'password', '', 'type="password" autocomplete="current-password" placeholder="Masukkan kata sandi" required')}<button type="button" class="password-toggle" data-action="password" aria-pressed="false">Tampilkan kata sandi</button>${errorBox()}<button type="submit" class="btn primary full">Masuk</button></form><p class="auth-switch">Belum punya akun? <a href="#/register">Daftar</a></p><p class="forgot">Lupa kata sandi? Hubungi Owner untuk mengatur ulang.</p><details class="demo-accounts"><summary>Coba akun demo</summary><p>Semua akun memakai kata sandi <code>patawi123</code>.</p><div class="button-row">${[['owner','Owner'],['gudang','Admin Gudang'],['produksi','Staf Produksi']].map(([id, name]) => `<button type="button" class="btn small secondary" data-action="demo" data-id="${id}">${name}</button>`).join('')}</div><small>Data bisnis tetap tersedia saat berganti akun.</small></details>`);
  actions(root.querySelector('.login'), {
    password: (_, btn) => { const input = root.querySelector('#password'), visible = input.type === 'password'; input.type = visible ? 'text' : 'password'; btn.textContent = visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'; btn.setAttribute('aria-pressed', visible); },
    demo: id => { root.querySelector('#username').value = id; root.querySelector('#password').value = 'patawi123'; root.querySelector('#login-form button[type="submit"]').focus(); },
  });
  bindForm(root.querySelector('#login-form'), async values => {
    await auth.login(values.username, values.password);
    navigate('dashboard');
  });
}
