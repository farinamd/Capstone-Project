import { authLayout } from '../components/auth-layout.js';
import { icon } from '../components/icons.js';
import { input, bindForm, errorBox, actions, badge } from '../components/ui.js';
import { escape as e, token } from '../utils/format.js';
import { service } from '../services/api.js';

export function renderRegister(root) {
  const operation = token();
  root.innerHTML = authLayout(`<span class="login-eyebrow">Bergabung dengan tim PATAWI</span><h2>Daftar akun</h2><p>Ajukan akun untuk mengakses inventori. Owner akan meninjau pendaftaran dan menentukan peran Anda.</p><form id="register-form">${input('Nama lengkap', 'name', '', 'autocomplete="name" required maxlength="80" placeholder="Masukkan nama lengkap"')}${input('Nama pengguna', 'username', '', 'autocomplete="username" required minlength="3" maxlength="40" pattern="[a-zA-Z0-9._\\-]{3,40}" placeholder="contoh: rani.puspita"', 'Gunakan 3–40 huruf, angka, titik, garis bawah, atau tanda hubung.')}${input('Kata sandi', 'password', '', 'type="password" autocomplete="new-password" required minlength="6" maxlength="128" placeholder="Minimal 6 karakter"')}${input('Konfirmasi kata sandi', 'confirmPassword', '', 'type="password" autocomplete="new-password" required minlength="6" maxlength="128" placeholder="Ulangi kata sandi"')}<button type="button" class="password-toggle" data-action="password" aria-pressed="false">Tampilkan kata sandi</button><p class="notice registration-info">Akun baru belum dapat masuk sampai disetujui Owner.</p>${errorBox()}<button type="submit" class="btn primary full">Ajukan pendaftaran</button></form><p class="auth-switch">Sudah punya akun? <a href="#/login">Masuk</a></p><p class="auth-demo-note">Mode demo: gunakan kata sandi dummy.</p>`);
  actions(root.querySelector('.login'), {
    password: (_, button) => {
      const visible = root.querySelector('#password').type === 'password';
      root.querySelectorAll('input[name="password"],input[name="confirmPassword"]').forEach(input => { input.type = visible ? 'text' : 'password'; });
      button.textContent = visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi';
      button.setAttribute('aria-pressed', String(visible));
    },
  });
  bindForm(root.querySelector('#register-form'), async values => {
    const user = await service.register(values, operation);
    // Registration deliberately does not create an authenticated session.
    root.querySelector('.login-form-wrap').innerHTML = `<div class="registration-success" role="status" tabindex="-1"><span class="registration-success-icon">${icon('check')}</span><h2>Pendaftaran terkirim</h2>${badge('Menunggu persetujuan')}<p>Akun <strong>${e(user.username)}</strong> sudah diajukan. Owner akan meninjau pendaftaran dan menetapkan peran Anda sebelum akun dapat digunakan.</p><a class="btn primary full" href="#/login">Kembali ke halaman masuk</a><p class="auth-demo-note">Hubungi Owner PATAWI untuk persetujuan. </p></div>`;
    root.querySelector('.registration-success').focus();
  });
}
