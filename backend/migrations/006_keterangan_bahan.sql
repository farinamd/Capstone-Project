-- Keterangan isi kemasan dari daftar produk, contoh "karton/12 pcs/1000 ml".
ALTER TABLE materials ADD COLUMN note VARCHAR(190) NULL;
