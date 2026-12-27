-- Outlet Staf Produksi melekat pada akun. Akun staf lama diisi Owner lewat Kelola Akun.
ALTER TABLE users ADD COLUMN outlet ENUM('BKR', 'Cilacap') NULL;
