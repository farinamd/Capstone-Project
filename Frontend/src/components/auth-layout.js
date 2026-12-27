import { brand } from './layout.js';
import background from '../assets/bg.login.png';

export const authLayout = content => `<main class="login"><section class="login-story" style="--login-background: url('${background}')">${brand()}<div class="story-copy"><h1>Persediaan tertata.<br>Operasional lancar.</h1><p>Kelola stok bahan PATAWI dengan mudah.</p></div></section><section class="login-panel"><div class="login-form-wrap">${content}</div></section></main>`;
