-- Pemakaian tidak lagi masuk riwayat stok gudang, jadi jamnya disimpan di catatan pemakaian.
ALTER TABLE usages ADD COLUMN time VARCHAR(5) NULL;
