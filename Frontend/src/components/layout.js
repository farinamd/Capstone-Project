import patawiLogo from '../assets/patawi-logo.jpg';
import { escape as e, initials, roleName } from '../utils/format.js';
import { canVisit } from '../services/auth.js';
import { icon } from './icons.js';
export const routes = {
  dashboard: ['Dashboard', ''], materials: ['Data Bahan Baku', 'Kelola nama, kategori, satuan, dan batas minimum setiap bahan'],
  outletReceipts: ['Penerimaan Barang dari Gudang', 'Konfirmasi barang kiriman gudang yang sampai di outlet'],
  requests: ['Permintaan Barang', 'Ajukan kebutuhan bahan dan pantau statusnya'], approvals: ['Persetujuan', 'Tinjau permintaan barang dari Staf Produksi'],
  receipts: ['Penerimaan Barang', 'Catat barang dari supplier yang masuk ke gudang'], usages: ['Pemakaian Bahan', 'Catat bahan baku yang dipakai produksi'],
  adjustments: ['Stok Opname', 'Samakan stok gudang dengan hasil penghitungan fisik'], history: ['Riwayat Stok', 'Telusuri setiap perubahan stok dan transaksi sumbernya'],
  reports: ['Laporan', 'Ringkasan permintaan dan pergerakan stok per periode'], accounts: ['Kelola Akun', 'Atur akun dan akses tim PATAWI'],
};
export const brand = outlet => `<div class="brand"><img class="brand-mark" src="${patawiLogo}" alt="Logo PATAWI" width="40" height="40" /><div><strong>Stok PATAWI</strong><small>PATAWI</small>${outlet ? `<small class="brand-outlet">Outlet: ${e(outlet)}</small>` : ''}</div></div>`;
export function layout(user, route, subtitle) {
  const outlet = user.role === 'staff' ? user.outlet : '';
  const groups = [
    ['Workspace', ['dashboard']],
    ['Operasional', user.role === 'staff' ? ['materials', 'requests', 'outletReceipts', 'usages'] : ['materials', 'requests', 'approvals', 'receipts', 'usages', 'adjustments']],
    ['Pemantauan', ['history', 'reports']],
    ['Pengaturan', ['accounts']],
  ];
  const navigation = groups.map(([name, keys]) => {
    const visible = keys.filter(key => canVisit(user, key));
    return visible.length ? `<div class="nav-group"><div class="menu-label">${name}</div>${visible.map(key => `<a href="#/${key}" ${key === route ? 'aria-current="page"' : ''}>${icon(key === 'outletReceipts' ? 'receipts' : key)}<span>${e(key === 'materials' && user.role === 'staff' ? 'Sisa Stok' : routes[key][0])}</span></a>`).join('')}</div>` : '';
  }).join('');
  return `<a class="skip-link" href="#main-content">Langsung ke konten</a><button class="drawer-backdrop" aria-label="Tutup menu" hidden></button><aside class="sidebar" id="main-navigation" aria-label="Navigasi utama">${brand(outlet)}<nav>${navigation}</nav><div class="sidebar-bottom"><div class="workspace-label"><img class="workspace-logo" src="${patawiLogo}" alt="" width="32" height="32" /><div><strong>PATAWI</strong><span class="demo-tag">${outlet ? `Outlet: ${e(outlet)}` : 'Gudang pusat'}</span></div></div><button type="button" id="logout">${icon('logout')}<span>Keluar</span></button></div></aside><main class="main" id="main-content" tabindex="-1"><header class="page-header"><div class="header-title"><button type="button" class="icon-button menu-toggle" aria-label="Buka menu" aria-controls="main-navigation" aria-expanded="false">${icon('menu')}</button><div><span class="page-eyebrow">PATAWI <span>/</span> Inventori</span><h1>${routes[route][0]}</h1><p>${e(subtitle)}</p></div></div><div class="profile" aria-label="${e(user.name)}, ${roleName(user.role)}"><span class="avatar">${initials(user.name)}</span><div><strong>${e(user.name)}</strong><small>${roleName(user.role)}</small></div></div></header><div id="page" data-route="${route}"></div><footer class="app-footer"><span>Stok PATAWI</span><span>PATAWI · Manajemen inventori</span></footer></main>`;
}
