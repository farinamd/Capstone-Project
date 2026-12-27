-- Menandai permintaan yang stoknya sudah dipotong saat disetujui. Permintaan lama tetap 0.
ALTER TABLE requests ADD COLUMN stock_deducted TINYINT(1) NOT NULL DEFAULT 0;
