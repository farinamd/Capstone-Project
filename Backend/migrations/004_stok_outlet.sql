-- Stok per outlet dicatat terpisah dari riwayat stok gudang.
CREATE TABLE IF NOT EXISTS outlet_ledger (
  id VARCHAR(64) PRIMARY KEY,
  outlet ENUM('BKR', 'Cilacap') NOT NULL,
  material_id VARCHAR(64) NOT NULL,
  change_amount DECIMAL(14,3) NOT NULL,
  stock_before DECIMAL(14,3) NOT NULL,
  stock_after DECIMAL(14,3) NOT NULL,
  type ENUM('Penerimaan dari gudang', 'Pemakaian') NOT NULL,
  ref VARCHAR(32) NOT NULL,
  date DATE NOT NULL,
  time VARCHAR(5) NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  unit VARCHAR(40) NOT NULL,
  CONSTRAINT fk_outlet_ledger_material FOREIGN KEY (material_id) REFERENCES materials(id),
  CONSTRAINT fk_outlet_ledger_user FOREIGN KEY (user_id) REFERENCES users(id),
  CHECK (stock_after >= 0),
  INDEX idx_outlet_ledger_material (outlet, material_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE requests MODIFY COLUMN status ENUM('Diajukan', 'Disetujui', 'Ditolak', 'Diterima Sebagian', 'Diterima Lengkap', 'Diterima') NOT NULL;
ALTER TABLE requests ADD COLUMN received_by VARCHAR(64) NULL;
ALTER TABLE requests ADD COLUMN received_at DATE NULL;
ALTER TABLE requests ADD COLUMN receive_note VARCHAR(1000) NULL;
ALTER TABLE requests ADD COLUMN has_difference TINYINT(1) NOT NULL DEFAULT 0;
ALTER TABLE usages ADD COLUMN outlet VARCHAR(10) NULL;
