# Stok PATAWI

Frontend sistem informasi manajemen stok untuk PATAWI. Dibangun langsung di workspace dengan HTML, CSS, JavaScript ES modules, dan Vite. Delapan mockup di `references/` menjadi acuan desain. Frontend memakai backend Express dan database MySQL; keduanya harus berjalan. Aplikasi tidak mencakup pemasok, POS, kasir, harga, atau akuntansi.

## Instalasi dan menjalankan

Gunakan Node.js 22.12+ atau Node.js 24 LTS dan npm. Implementasi ini diuji dengan Node.js 24.13.1.

```sh
npm install
npm run dev
```

Buka URL Local yang dicetak Vite, biasanya **http://127.0.0.1:5173**. Di PowerShell yang membatasi eksekusi `npm.ps1`, gunakan `npm.cmd install` dan `npm.cmd run dev`.

```sh
npm run build
npm run preview
```

Hasil produksi berada di `dist/`. Routing menggunakan hash (`#/dashboard`, dan seterusnya), sehingga hosting statis tidak memerlukan fallback untuk setiap halaman. Gunakan server HTTP, bukan membuka `index.html` melalui `file://`.

## Akun demo

| Role | Nama pengguna | Kata sandi |
| --- | --- | --- |
| Owner | `owner` | `patawi123` |
| Admin Gudang | `gudang` | `patawi123` |
| Staf Produksi | `produksi` | `patawi123` |
| Staf Produksi tambahan | `dimas` | `patawi123` |

Menu **Coba akun demo** pada login dapat mengisi form; klik **Masuk** untuk login. Kredensial ini seluruhnya dummy. Owner dapat menambah atau mengubah akun demo, termasuk kata sandi dummy. Akun nonaktif tidak dapat masuk. Owner tidak dapat menonaktifkan atau mengganti role akun yang sedang dipakai.

Outlet **BKR** atau **Cilacap** diatur Owner pada akun Staf Produksi (saat menyetujui pendaftaran atau melalui **Kelola Akun**), bukan dipilih saat login. Akun staf yang belum memiliki outlet tidak dapat masuk. Stok gudang tetap satu untuk semua outlet, sedangkan permintaan, penerimaan, dan pemakaian staf mengikuti outlet akunnya. Akun demo `produksi` berada di BKR dan `dimas` di Cilacap.

## Pendaftaran akun

Pada halaman login, klik **Daftar** atau buka `#/register`. Isi nama lengkap, nama pengguna, kata sandi demo, dan konfirmasi kata sandi. Pendaftaran tidak menyediakan pilihan peran dan tidak membuat sesi login. Akun baru berstatus **Menunggu persetujuan** serta belum memiliki akses ke modul inventori.

Untuk meninjau, masuk sebagai **Owner** pada browser dan origin yang sama, buka **Kelola Akun → Tinjau pendaftaran**, lalu klik **Tinjau** pada akun terkait. Pilih **Staf Produksi** atau **Admin Gudang**, klik **Setujui akun**, dan konfirmasikan. Akun kemudian dapat login dengan kata sandi yang didaftarkan. Pendaftaran akun dikelola di Kelola Akun; menu Persetujuan tetap khusus untuk permintaan barang.

Owner dapat menolak pendaftaran dengan alasan wajib. Akun yang ditolak tetap tidak dapat login; alasannya dapat dilihat Owner melalui **Rincian**. Username tetap terdaftar untuk menjaga catatan peninjauan. Akun yang menunggu atau ditolak tidak dapat diaktifkan melalui tombol aktivasi biasa. Akun yang telah disetujui mengikuti pengaturan aktif/nonaktif dan peran seperti akun sebelumnya.

Fitur ini mengikuti mode demo localStorage, termasuk kata sandi dummy. Pendaftaran dan persetujuan belum tersambung ke API Express dan belum tersedia lintas perangkat. Data lama tetap dapat digunakan tanpa reset; metadata pendaftaran ditambahkan hanya pada akun yang mendaftar melalui form baru.

## Modul dan akses

| Modul | Owner | Admin Gudang | Staf Produksi |
| --- | --- | --- | --- |
| Dashboard sesuai role | Ya | Ya | Ya |
| Bahan dan stok | Lihat | Lihat, tambah, ubah metadata | Lihat |
| Permintaan Barang | Semua permintaan | Semua permintaan | Buat saja |
| Persetujuan | Setujui/tolak | — | — |
| Penerimaan | Lihat | Catat dan lihat | — |
| Pemakaian | Lihat semua | — | Catat dan lihat milik sendiri |
| Penyesuaian | Lihat | Catat dan lihat | — |
| Riwayat stok, rekap per bahan, Excel | Lihat | Lihat | — |
| Laporan, CSV, Excel, cetak | Ya | — | — |
| Kelola akun, reset demo | Ya | — | — |

Navigasi dan tindakan di service memeriksa role. Mengakses URL halaman terlarang mengembalikan pengguna ke dashboard. Ini hanya guard pengalaman frontend; data di browser tetap dapat diperiksa atau diubah melalui developer tools.

## Alur demonstrasi

1. Masuk sebagai `produksi`, buka **Permintaan Barang**, pilih beberapa bahan dan tambahkan satu per satu ke daftar. Kirim permintaan.
2. Keluar, masuk sebagai `owner`, buka **Persetujuan**, pilih nomor permintaan, lalu setujui dengan konfirmasi. Stok belum berubah.
3. Masuk sebagai `gudang`, buka **Penerimaan Barang**, pilih permintaan tadi. Untuk permintaan 10 kg, terima 6 kg terlebih dahulu. Status menjadi **Diterima Sebagian**.
4. Catat penerimaan sisa 4 kg. Setelah semua item lengkap, status menjadi **Diterima Lengkap**.
5. Masuk sebagai `produksi`, catat **Pemakaian Bahan**. Pemakaian melebihi stok, nol, negatif, atau tidak valid ditolak.
6. Sebagai `gudang`, catat **Penyesuaian Stok** berdasarkan jumlah fisik, isi alasan, dan konfirmasikan.
7. Periksa **Riwayat Stok**, rekap per bahan, dashboard, serta **Laporan** Owner. Riwayat menyediakan ekspor Excel transaksi dan rekap; nomor referensi membuka detail transaksi sumber.
8. Uji penolakan permintaan lain dengan alasan. Keputusan tidak dapat diulang. Daftar status dan detail menampilkan alasan penolakan.

## Data dan reset

Satu sumber data bisnis disimpan pada localStorage dengan key `patawi2.demo.business.v3`. Data v1/v2 dimigrasikan otomatis tanpa mengubah saldo ledger, dan satuan alternatif lama diinisialisasi sebagai daftar kosong. Sesi akun menggunakan sessionStorage dengan key `patawi2.demo.session`. Data bisnis tetap tersedia setelah logout, reload, dan pergantian akun di origin/browser yang sama. Port, hostname, profil browser, dan mode privat yang berbeda memiliki penyimpanan terpisah.

Untuk reset, masuk sebagai Owner, buka **Kelola Akun → Pengaturan data demo → Reset data demo**, lalu konfirmasikan. Reset mengembalikan seluruh akun dan transaksi contoh; ini tidak menghapus penyimpanan aplikasi lain. Jika data tidak dapat dibaca, layar pemulihan menawarkan reset dengan konfirmasi.

Tanggal data contoh disusun relatif terhadap tanggal inisialisasi/reset, sehingga mudah didemonstrasikan. Header dashboard mengikuti tanggal perangkat ketika aplikasi dijalankan dan diperbarui setiap menit. Antarmuka memakai format tanggal dan angka Indonesia. Kuantitas mendukung hingga tiga angka desimal.

## Backend Express

Frontend berada di folder `Frontend/`, backend REST Express di folder sibling `Backend/`, dan schema MySQL di folder sibling `Database/`. Jalankan API dan frontend pada terminal terpisah:

```sh
npm run start:api
npm run dev
```

API menggunakan `http://127.0.0.1:3000` dan terhubung ke MySQL/MariaDB Laragon (default `127.0.0.1:3306`). Instal dependensi backend sekali dari folder backend:

```sh
cd ../Backend
npm install
```

Salin `../Backend/.env.example` menjadi `../Backend/.env` untuk mengatur host, port, pengguna, kata sandi, nama database, origin frontend, dan kata sandi akun awal. Konfigurasi bawaan `root` tanpa kata sandi cocok untuk Laragon lokal yang memakai setelan standar. Backend otomatis membuat database `stok_patawi_2`, tabel, index, dan data contoh saat pertama kali dijalankan. Struktur database relasional didefinisikan di `../Database/schema.sql`. Pada instalasi baru untuk pengembangan, akun demo memakai kata sandi `patawi123`; di production, `BOOTSTRAP_PASSWORD` wajib ditetapkan sebelum database dibuat. Kata sandi disimpan sebagai hash scrypt, bukan teks biasa. Jangan gunakan akun demo atau kata sandi bawaan di production.

Pastikan layanan **MySQL** sudah Start di Laragon. Di phpMyAdmin pilih database `stok_patawi_2` setelah API dijalankan; tabel dan seed awal dibuat otomatis. Jika root MySQL Anda memakai kata sandi, isi `DB_PASSWORD` di `../Backend/.env`.

Endpoint memakai JSON, sesi bearer dari `POST /api/auth/login`, dan pemeriksaan role di server. Transaksi `POST` dan perubahan master data memakai header `Idempotency-Key` agar pengulangan permintaan tidak menggandakan perubahan. Endpoint yang tersedia meliputi `/api/state`, `/api/materials`, `/api/requests`, `/api/receipts`, `/api/usages`, `/api/adjustments`, `/api/history`, `/api/reports/stock`, `/api/reports/requests`, dan `/api/users`; `GET /api/health` tidak memerlukan login. Endpoint perubahan, skema input, dan respons kesalahan diuji lewat `npm test`.

Daftar bahan mendukung filter `gudang`, `kategori`, `status`, dan `search`; ringkasan status tersedia di `/api/materials/summary`. Bahan baru menerima `gudang`, `stok_awal`, `satuan_beli`, `satuan_pakai`, `konversi`, dan `batas_minimum`. Stok awal dicatat sebagai transaksi `Stok awal` pada riwayat. `/api/request-status` dan `/api/requests/status` adalah endpoint status permintaan untuk Owner/Admin; Staf Produksi mendapat `403`. Alias `/api/permintaan-barang` tetap tersedia untuk nama API lama.

Riwayat stok mendukung filter tanggal, bahan, dan gudang. `/api/history/export` menghasilkan workbook dengan sheet `Detail` dan `Rekap`; `/api/usages/export` menghasilkan workbook pemakaian sesuai filter aktif. Nama file mencantumkan outlet dan periode.

Frontend mengakses API lewat proxy Vite (`/api`, lihat `vite.config.js`) melalui `src/services/api.js`. Perubahan schema ada di `../Backend/migrations/` dan dijalankan otomatis saat server mulai. Bagian di bawah yang menyebut localStorage atau mode demo browser menjelaskan versi sebelumnya; skenario Playwright di `tests/*.spec.js` juga belum disesuaikan.

## Asumsi aturan bisnis

- Stok dihitung dari ledger bersama, bukan nilai terpisah yang diedit melalui master bahan. Setiap transaksi dicatat dengan saldo sebelum/sesudah dan petugasnya.
- Setiap bahan memiliki gudang **Kitchen** atau **Bar**. Kategori yang tersedia ditentukan oleh `CATEGORIES_BY_WAREHOUSE` di `src/services/seed.js`; kategori Kitchen adalah placeholder untuk daftar mitra.
- Bahan baru menyimpan saldo awal sebagai penyesuaian **Saldo awal** dalam operasi yang sama dengan pembuatan bahan. Stok berikutnya hanya berubah melalui transaksi.
- Stok nol berstatus **Habis**, positif di bawah minimum **Menipis**, dan memenuhi minimum **Aman**. Minimum boleh nol.
- Metadata bahan mencakup nama, gudang, kategori, satuan dasar, satuan alternatif beserta faktornya, dan minimum. Kuantitas transaksi dikonversi serta dibulatkan maksimal tiga desimal sebelum dicatat dalam satuan dasar. Satuan dasar terkunci setelah ada riwayat; satuan alternatif yang sudah dipakai tidak dapat diubah atau dihapus, tetapi satuan baru dapat ditambahkan.
- Satu permintaan berisi minimal satu bahan dan dapat memuat banyak bahan berbeda. Bahan yang sama tidak boleh berulang dalam satu permintaan.
- Nomor PB/TR/PK/PS dibuat berurutan dan unik dalam data demo yang tersimpan. Reset memulai kembali penomoran contoh.
- Persetujuan dan penolakan hanya tersedia untuk permintaan **Diajukan**. Penolakan wajib beralasan. Persetujuan tidak menambah stok.
- Penerimaan hanya untuk permintaan **Disetujui** atau **Diterima Sebagian**. Jumlah per item boleh nol selama minimal satu item positif, dan tidak boleh melebihi sisa kebutuhan. Ini asumsi prototipe yang dapat disesuaikan dengan kebijakan penerimaan produksi.
- Tanggal penerimaan tidak mendahului pengajuan, persetujuan, atau penerimaan sebelumnya dari permintaan yang sama. Tanggal transaksi tidak boleh di masa depan.
- Pemakaian hanya oleh Staf Produksi dan tidak boleh membuat stok saat ini negatif. Daftar staf dibatasi pada catatan sendiri.
- Penyesuaian menetapkan stok saat ini ke jumlah fisik nonnegatif, wajib alasan dan konfirmasi. Selisih nol juga dapat dicatat sebagai bukti penghitungan. Form menolak penyimpanan jika saldo berubah sejak snapshot form.
- Ledger hanya baca; tidak ada penghapusan, pembatalan, maupun pengubahan transaksi yang sudah tersimpan.
- Stok dan seluruh kuantitas ledger selalu memakai satuan dasar. Form permintaan, penerimaan, pemakaian, dan penyesuaian boleh menerima satuan alternatif dan menampilkan nilai konversinya.
- Saldo awal laporan adalah jumlah perubahan sebelum tanggal awal. Penerimaan, pemakaian, dan penyesuaian dihitung pada rentang tanggal inklusif. Saldo akhir = awal + penerimaan − pemakaian + penyesuaian. Tidak ada total kuantitas lintas satuan.
- Laporan permintaan menyaring **tanggal pengajuan**. Jumlah diterima bersifat kumulatif sampai tanggal akhir periode, dan status diturunkan sesuai keputusan serta penerimaan sampai tanggal itu. Sebuah permintaan dengan beberapa bahan muncul sebagai beberapa baris.
- Tanggal transaksi menjadi tanggal efektif laporan. Saldo sebelum/sesudah di riwayat menunjukkan urutan pencatatan. Transaksi bertanggal mundur dapat mengubah laporan historis; penguncian periode belum diterapkan.
- CSV memakai UTF-8 BOM dan pemisah titik koma untuk kemudahan penggunaan pada spreadsheet dengan format Indonesia. Teks yang berpotensi menjadi formula dinetralkan. Cetak memakai stylesheet A4 landscape tanpa sidebar, filter, dan tombol.
- Rekap bahan pada Riwayat Stok memakai perhitungan `stockReport()` yang sama dengan Laporan Owner. Ekspor Excel riwayat berisi transaksi sesuai filter dan rekap untuk periode, gudang, serta bahan terpilih; nilai kuantitas tetap numerik dan teks berawalan karakter formula dinetralkan.
- Form memiliki loading, validasi inline, pencegahan double-submit, serta token operasi untuk menolak pengulangan transaksi. Ini simulasi satu browser, bukan jaminan transaksi atomik lintas banyak pengguna/tab secara bersamaan.

## Struktur proyek

```text
index.html                  Dokumen utama, metadata, dan splash statis
src/
  main.js                   Router, route guard, bootstrap, drawer, logout
  styles.css                Token desain, layout, responsif, modal, print
  components/
    layout.js               Sidebar, logo, header, profil
    icons.js                Ikon SVG garis bersama tanpa dependensi tambahan
    auth-layout.js          Layout dua panel bersama untuk masuk dan daftar
    ui.js                   Tabel, field, badge, level stok, modal, toast, detail
  pages/
    login.js                Login demo dua panel
    register.js             Pendaftaran publik dan konfirmasi menunggu persetujuan
    dashboard.js            Ringkasan yang dihitung sesuai role
    materials.js            Master bahan, pencarian, filter, detail
    requests.js             Permintaan beberapa bahan dan persetujuan
    transactions.js         Penerimaan, pemakaian, penyesuaian
    history.js              Filter ledger, rekap bahan, ekspor Excel, detail sumber
    reports.js              Laporan per periode, CSV, Excel, cetak
    accounts.js             Akun dan pengaturan reset demo
  services/
    seed.js                 Data contoh yang saling konsisten
    data.js                 Aturan bisnis, persistensi, ledger, perhitungan laporan
    auth.js                 Sesi demo dan matriks akses frontend
  utils/
    format.js               Tanggal, angka, escape HTML, CSV, utilitas
    units.js                Konversi ke satuan dasar dan format ekuivalensi stok
    excel.js                Workbook Excel dan netralisasi teks formula
references/                 Delapan mockup asli dari ZIP
artifacts/screenshots/      Screenshot implementasi desktop, tablet, mobile, cetak
artifacts/contoh-laporan-stok.pdf  Contoh hasil stylesheet cetak
tests/service.test.js      Pengujian aturan bisnis dengan Node.js
tests/redesign.spec.js     Dashboard lintas role, kondisi kosong, navigasi, responsif
tests/registration.spec.js Daftar, peninjauan Owner, penolakan, validasi, responsif
tests/flows.spec.js        Pengujian browser lintas role dengan Playwright
playwright.config.js        Konfigurasi browser dan server uji
```

## Verifikasi

```sh
npm test
npm run test:e2e
npm run build
```

Pengujian browser memakai Microsoft Edge yang terpasang (`channel: 'msedge'`) dan tidak membutuhkan unduhan browser tambahan pada mesin ini. Jika Edge tidak tersedia, pasang Edge atau ganti konfigurasi Playwright ke Chromium dan jalankan `npx playwright install chromium`.

Pengujian mencakup penerimaan bertahap beberapa bahan, konversi satuan alternatif pada semua formulir transaksi, presisi tiga desimal, penguncian faktor yang sudah dipakai, double-submit, larangan stok negatif, penolakan beserta alasan, akun nonaktif, tambah bahan stok nol, konsistensi ledger/laporan, persistensi, pencarian kosong, guard role, modal/Escape, CSV, workbook Excel serta tipe numerik/formula, dan layout desktop/mobile/tablet. Screenshot delapan halaman referensi disimpan di `artifacts/screenshots/`. Playwright juga menyimpan laporan HTML di `playwright-report/` dan trace saat gagal di `test-results/`.

Verifikasi desain dan pendaftaran pada 25 November 2026: **16 pengujian service/API lulus, 9 skenario browser lulus, dan build produksi berhasil**. Pengujian mencakup semua halaman yang diizinkan untuk setiap role pada lebar 320, 390, 768, 1024, dan 1440 piksel, pembaruan ringkasan dashboard setelah transaksi, kondisi data kosong, drawer, modal, CSV, dan cetak. Pengujian pendaftaran mencakup validasi, pencegahan pengiriman ganda, akses tertunda, keputusan Owner, peran setelah persetujuan, alasan penolakan, pembatalan konfirmasi, persistensi, dan layout ponsel/tablet. Tidak ditemukan error runtime atau console pada skenario browser.

Desain memakai palet hijau hutan, tipografi sans-serif dengan urutan Inter/system-ui/Segoe UI, ikon SVG bersama, serta ringkasan operasional yang berasal dari data aplikasi. Stok prioritas dan formulir penerimaan menyesuaikan susunannya pada ponsel agar jumlah dan status tetap terbaca. Aturan transaksi inventori dan backend tetap menggunakan implementasi sebelumnya; pendaftaran menambahkan metadata peninjauan opsional pada akun demo.

Tersedia screenshot terbaru di `artifacts/screenshots/` serta dashboard ketiga role dan perbandingan desain di `artifacts/redesign/`. [Dashboard Owner](artifacts/redesign/dashboard-owner-1440.png), [dashboard Admin Gudang](artifacts/redesign/dashboard-gudang-1440.png), [dashboard Staf Produksi mobile](artifacts/redesign/dashboard-produksi-390.png), dan [contoh laporan PDF](artifacts/contoh-laporan-stok.pdf). Validasi dilakukan pada Microsoft Edge headless dengan locale Indonesia dan zona waktu Asia/Jakarta. Perangkat fisik Android/iOS, Safari/Firefox, dan pencetak fisik belum diuji.

Screenshot pendaftaran tersedia di `artifacts/registration/`: [form daftar](artifacts/registration/01-register-desktop.png), [antrean akun](artifacts/registration/02-pending-accounts.png), [peninjauan Owner](artifacts/registration/03-owner-review.png), dan [konfirmasi mobile](artifacts/registration/success-mobile.png).

## Batas simulasi dan integrasi backend berikutnya

**Autentikasi demo bukan autentikasi aman.** Kredensial dummy berada di data browser untuk kebutuhan simulasi saja. Jangan memasukkan password produksi, rahasia, atau data sensitif. localStorage bukan database produksi dan tidak menyediakan otorisasi.

Untuk Express.js dan MySQL, ganti adapter `services/data.js` dan login/session di `services/auth.js` dengan API. Backend wajib memvalidasi input, mengotorisasi setiap endpoint dan objek sesuai role, memfilter kepemilikan data staf, menyimpan hash password, menyediakan sesi/cookie yang aman, serta menangani akun nonaktif dan reset password.

Pembuatan penerimaan/pemakaian/penyesuaian dan ledger harus dilakukan dalam transaksi database atomik. Terapkan penguncian saldo, idempotency key dengan constraint unik, nomor referensi unik, audit petugas dari sesi server, dan kebijakan tanggal/periode. Perhitungan stok/laporan serta pemeriksaan jumlah tidak boleh bergantung pada data yang dikirim browser. Prototipe belum mencakup sinkronisasi banyak perangkat, backup, migrasi data, maupun penguncian periode akuntansi.
