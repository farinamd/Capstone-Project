CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(150) NOT NULL,
  username VARCHAR(40) NOT NULL UNIQUE,
  role ENUM('owner', 'admin', 'staff') NOT NULL,
  active TINYINT(1) NOT NULL DEFAULT 1,
  password_hash VARCHAR(180) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS materials (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(180) NOT NULL UNIQUE,
  category VARCHAR(100) NOT NULL,
  warehouse ENUM('kitchen', 'bar') NOT NULL DEFAULT 'bar',
  unit VARCHAR(40) NOT NULL,
  purchase_unit VARCHAR(40) NOT NULL,
  use_unit VARCHAR(40) NOT NULL,
  conversion DECIMAL(14,3) NOT NULL DEFAULT 1,
  min DECIMAL(14,3) NOT NULL DEFAULT 0,
  CHECK (min >= 0),
  CHECK (conversion > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS requests (
  id VARCHAR(32) PRIMARY KEY,
  date DATE NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  outlet ENUM('BKR', 'Cilacap') NOT NULL DEFAULT 'BKR',
  status ENUM('Diajukan', 'Disetujui', 'Ditolak', 'Diterima Sebagian', 'Diterima Lengkap') NOT NULL,
  note TEXT NOT NULL,
  reason TEXT NOT NULL,
  decided_by VARCHAR(64) NULL,
  decided_at DATE NULL,
  CONSTRAINT fk_requests_user FOREIGN KEY (user_id) REFERENCES users(id),
  CONSTRAINT fk_requests_decider FOREIGN KEY (decided_by) REFERENCES users(id),
  INDEX idx_requests_user_date (user_id, date),
  INDEX idx_requests_status_date (status, date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS request_items (
  request_id VARCHAR(32) NOT NULL,
  material_id VARCHAR(64) NOT NULL,
  qty DECIMAL(14,3) NOT NULL,
  received DECIMAL(14,3) NOT NULL DEFAULT 0,
  unit VARCHAR(40) NOT NULL,
  note VARCHAR(1000) NOT NULL DEFAULT '',
  PRIMARY KEY (request_id, material_id),
  CONSTRAINT fk_request_items_request FOREIGN KEY (request_id) REFERENCES requests(id) ON DELETE CASCADE,
  CONSTRAINT fk_request_items_material FOREIGN KEY (material_id) REFERENCES materials(id),
  CHECK (qty > 0),
  CHECK (received >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS receipts (
  id VARCHAR(32) PRIMARY KEY,
  request_id VARCHAR(32) NOT NULL,
  date DATE NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  note TEXT NOT NULL,
  CONSTRAINT fk_receipts_request FOREIGN KEY (request_id) REFERENCES requests(id),
  CONSTRAINT fk_receipts_user FOREIGN KEY (user_id) REFERENCES users(id),
  INDEX idx_receipts_request_date (request_id, date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS receipt_items (
  receipt_id VARCHAR(32) NOT NULL,
  material_id VARCHAR(64) NOT NULL,
  qty DECIMAL(14,3) NOT NULL,
  unit VARCHAR(40) NOT NULL,
  PRIMARY KEY (receipt_id, material_id),
  CONSTRAINT fk_receipt_items_receipt FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE,
  CONSTRAINT fk_receipt_items_material FOREIGN KEY (material_id) REFERENCES materials(id),
  CHECK (qty > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS usages (
  id VARCHAR(32) PRIMARY KEY,
  material_id VARCHAR(64) NOT NULL,
  date DATE NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  qty DECIMAL(14,3) NOT NULL,
  note TEXT NOT NULL,
  CONSTRAINT fk_usages_material FOREIGN KEY (material_id) REFERENCES materials(id),
  CONSTRAINT fk_usages_user FOREIGN KEY (user_id) REFERENCES users(id),
  CHECK (qty > 0),
  INDEX idx_usages_user_date (user_id, date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS adjustments (
  id VARCHAR(32) PRIMARY KEY,
  material_id VARCHAR(64) NOT NULL,
  date DATE NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  stock_before DECIMAL(14,3) NOT NULL,
  physical DECIMAL(14,3) NOT NULL,
  difference DECIMAL(14,3) NOT NULL,
  note TEXT NOT NULL,
  CONSTRAINT fk_adjustments_material FOREIGN KEY (material_id) REFERENCES materials(id),
  CONSTRAINT fk_adjustments_user FOREIGN KEY (user_id) REFERENCES users(id),
  CHECK (physical >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ledger (
  id VARCHAR(64) PRIMARY KEY,
  material_id VARCHAR(64) NOT NULL,
  change_amount DECIMAL(14,3) NOT NULL,
  stock_before DECIMAL(14,3) NOT NULL,
  stock_after DECIMAL(14,3) NOT NULL,
  type ENUM('Penerimaan', 'Pemakaian', 'Penyesuaian', 'Stok awal', 'Pengeluaran') NOT NULL,
  ref VARCHAR(32) NOT NULL,
  date DATE NOT NULL,
  time TIME NOT NULL,
  user_id VARCHAR(64) NOT NULL,
  unit VARCHAR(40) NOT NULL,
  CONSTRAINT fk_ledger_material FOREIGN KEY (material_id) REFERENCES materials(id),
  CONSTRAINT fk_ledger_user FOREIGN KEY (user_id) REFERENCES users(id),
  CHECK (stock_after >= 0),
  INDEX idx_ledger_material_date (material_id, date),
  INDEX idx_ledger_date_time (date, time)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS operations (
  operation_id VARCHAR(100) PRIMARY KEY,
  result_json JSON NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
