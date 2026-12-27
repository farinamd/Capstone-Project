-- Barang dari supplier tidak berasal dari permintaan outlet. Data penerimaan lama tetap utuh.
ALTER TABLE receipts MODIFY COLUMN request_id VARCHAR(32) NULL;
