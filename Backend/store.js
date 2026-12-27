import { randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { CATEGORIES_BY_WAREHOUSE, seedData } from '../Frontend/src/services/seed.js';
import { number, round, today } from '../Frontend/src/utils/format.js';
import { unitFactor } from '../Frontend/src/utils/units.js';

const schemaPath = new URL('../Database/schema.sql', import.meta.url);
const migrationsPath = new URL('./migrations/', import.meta.url);
const statements = sql => sql.replace(/^\s*--.*$/gm, '').split(';').map(part => part.trim()).filter(Boolean);

async function migrate(database) {
  await database.query('CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(190) PRIMARY KEY, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const [applied] = await database.query('SELECT name FROM schema_migrations');
  const done = new Set(applied.map(row => row.name));
  for (const file of readdirSync(migrationsPath).filter(name => name.endsWith('.sql')).sort()) {
    if (done.has(file)) continue;
    for (const statement of statements(readFileSync(new URL(file, migrationsPath), 'utf8'))) {
      try {
        await database.query(statement);
      } catch (error) {
        // Kolom sudah ada karena migration sebelumnya terhenti di tengah jalan.
        if (error.code !== 'ER_DUP_FIELDNAME') throw error;
      }
    }
    await database.execute('INSERT IGNORE INTO schema_migrations (name) VALUES (?)', [file]);
  }
}

const inputFields = row => row.input_unit
  ? { inputUnit: row.input_unit, inputQty: Number(row.input_qty), inputFactor: Number(row.input_factor) }
  : {};
const inputValues = row => [row.inputUnit ?? null, row.inputQty ?? null, row.inputFactor ?? null];

const registrationOf = row => row.registration_status ? {
  registration: {
    status: row.registration_status,
    submittedAt: row.submitted_at,
    ...(row.reviewed_at ? { reviewedAt: row.reviewed_at, reviewedBy: row.reviewed_by, reason: row.review_reason || '' } : {}),
  },
} : {};

export class AppError extends Error {
  constructor(message, status = 400, field = '') {
    super(message);
    this.status = status;
    this.field = field;
  }
}

const reject = (condition, message, field = '', status = 400) => {
  if (condition) throw new AppError(message, status, field);
};

const passwordHash = password => {
  const salt = randomUUID();
  return `scrypt$${salt}$${scryptSync(password, salt, 64).toString('hex')}`;
};

const passwordMatches = (password, stored) => {
  if (typeof stored !== 'string') return false;
  const [algorithm, salt, digest] = stored.split('$');
  if (algorithm !== 'scrypt' || !salt || !digest) return false;
  const actual = scryptSync(password, salt, 64);
  const expected = Buffer.from(digest, 'hex');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
};

// Hanya Staf Produksi yang terikat outlet; peran lain dikosongkan.
const assignOutlet = (user, outlet) => {
  if (user.role !== 'staff') { delete user.outlet; return; }
  reject(!['BKR', 'Cilacap'].includes(outlet), 'Pilih outlet untuk Staf Produksi.', 'outlet');
  user.outlet = outlet;
};

const publicUser = user => {
  const { passwordHash: _passwordHash, ...safeUser } = user;
  return safeUser;
};

const outletStockOf = (data, outlet, materialId) =>
  round((data.outletLedger || []).filter(row => row.outlet === outlet && row.materialId === materialId).reduce((sum, row) => sum + row.change, 0));

const stockOf = (data, materialId) =>
  round(data.ledger.filter(row => row.materialId === materialId).reduce((sum, row) => sum + row.change, 0));

async function hydrate(database) {
  const [userRows, materials, requestRows, requestItems, receiptRows, receiptItems, usageRows, adjustmentRows, ledgerRows, operationRows] = await Promise.all([
    database.query('SELECT * FROM users'),
    database.query('SELECT * FROM materials'),
    database.query('SELECT * FROM requests'),
    database.query('SELECT * FROM request_items'),
    database.query('SELECT * FROM receipts'),
    database.query('SELECT * FROM receipt_items'),
    database.query('SELECT * FROM usages'),
    database.query('SELECT * FROM adjustments'),
    database.query('SELECT * FROM ledger'),
    database.query('SELECT operation_id, result_json FROM operations'),
  ]);
  const [outletLedger] = await database.query('SELECT * FROM outlet_ledger');
  const [users] = userRows;
  const [materialData] = materials;
  const [requestData] = requestRows;
  const [requestItemData] = requestItems;
  const [receiptData] = receiptRows;
  const [receiptItemData] = receiptItems;
  const [usages] = usageRows;
  const [adjustments] = adjustmentRows;
  const [ledger] = ledgerRows;
  const [operations] = operationRows;
  const requests = requestData.map(row => ({
    id: row.id, date: row.date, userId: row.user_id, outlet: row.outlet || 'BKR', status: row.status, note: row.note,
    reason: row.reason, decidedBy: row.decided_by, decidedAt: row.decided_at, stockDeducted: Boolean(row.stock_deducted), receivedBy: row.received_by, receivedAt: row.received_at,
    receiveNote: row.receive_note || '', hasDifference: Boolean(row.has_difference), items: [],
  }));
  const requestsById = new Map(requests.map(request => [request.id, request]));
  requestItemData.forEach(row => requestsById.get(row.request_id)?.items.push({
    materialId: row.material_id, qty: Number(row.qty), received: Number(row.received), unit: row.unit, note: row.note, ...inputFields(row),
  }));
  const receipts = receiptData.map(row => ({
    id: row.id, requestId: row.request_id, date: row.date, userId: row.user_id, note: row.note, items: [],
  }));
  const receiptsById = new Map(receipts.map(receipt => [receipt.id, receipt]));
  receiptItemData.forEach(row => receiptsById.get(row.receipt_id)?.items.push({
    materialId: row.material_id, qty: Number(row.qty), unit: row.unit, ...inputFields(row),
  }));
  return {
    version: 1,
    operations: operations.map(row => row.operation_id),
    operationResults: Object.fromEntries(operations.map(row => [row.operation_id, row.result_json])),
    users: users.map(row => ({
      id: row.id, name: row.name, username: row.username, role: row.role,
      active: Boolean(row.active), passwordHash: row.password_hash, ...(row.outlet ? { outlet: row.outlet } : {}), ...registrationOf(row),
    })),
    materials: materialData.map(row => ({
      ...row,
      unit: row.use_unit || row.unit,
      useUnit: row.use_unit || row.unit,
      purchaseUnit: row.purchase_unit || row.unit,
      conversion: Number(row.conversion || 1),
      min: Number(row.min),
      units: row.units ? JSON.parse(row.units) : [],
    })),
    requests,
    receipts,
    usages: usages.map(row => ({
      id: row.id, materialId: row.material_id, qty: Number(row.qty), date: row.date,
      userId: row.user_id, note: row.note, time: row.time, outlet: row.outlet, ...inputFields(row),
    })),
    outletLedger: outletLedger.map(row => ({
      id: row.id, outlet: row.outlet, materialId: row.material_id, change: Number(row.change_amount),
      before: Number(row.stock_before), after: Number(row.stock_after), type: row.type,
      ref: row.ref, date: row.date, time: row.time, userId: row.user_id, unit: row.unit,
    })),
    adjustments: adjustments.map(row => ({
      id: row.id, materialId: row.material_id, date: row.date, userId: row.user_id,
      before: Number(row.stock_before), physical: Number(row.physical), difference: Number(row.difference), note: row.note, ...inputFields(row),
    })),
    ledger: ledger.map(row => ({
      id: row.id, materialId: row.material_id, change: Number(row.change_amount),
      before: Number(row.stock_before), after: Number(row.stock_after), type: row.type,
      ref: row.ref, date: row.date, time: String(row.time).slice(0, 5), userId: row.user_id, unit: row.unit, ...inputFields(row),
    })),
  };
}

export async function createStore(options = {}) {
  const cleanupDatabase = options.cleanupDatabase === true;
  const config = {
    host: options.host || process.env.DB_HOST || '127.0.0.1',
    port: Number(options.port || process.env.DB_PORT || 3306),
    user: options.user || process.env.DB_USER || 'root',
    password: options.password ?? process.env.DB_PASSWORD ?? '',
    database: options.database || process.env.DB_NAME || 'stok_patawi_2',
  };
  reject(!/^[a-zA-Z0-9_]+$/.test(config.database), 'Nama database hanya boleh berisi huruf, angka, dan garis bawah.');
  const admin = await mysql.createConnection({
    host: config.host, port: config.port, user: config.user, password: config.password,
  });
  try {
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  } finally {
    await admin.end();
  }

  const database = mysql.createPool({
    ...config,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    decimalNumbers: true,
    dateStrings: true,
  });
  const schema = readFileSync(schemaPath, 'utf8');
  for (const statement of statements(schema)) {
    await database.query(statement);
  }
  const [warehouseColumns] = await database.query("SHOW COLUMNS FROM materials LIKE 'warehouse'");
  if (!warehouseColumns.length) {
    await database.query("ALTER TABLE materials ADD COLUMN warehouse ENUM('kitchen', 'bar') NOT NULL DEFAULT 'bar' AFTER category");
    for (const category of CATEGORIES_BY_WAREHOUSE.kitchen) {
      await database.execute('UPDATE materials SET warehouse = ? WHERE category = ?', ['kitchen', category]);
    }
  }
  const [outletColumns] = await database.query("SHOW COLUMNS FROM requests LIKE 'outlet'");
  if (!outletColumns.length) {
    await database.query("ALTER TABLE requests ADD COLUMN outlet ENUM('BKR', 'Cilacap') NOT NULL DEFAULT 'BKR' AFTER user_id");
  }
  const [materialColumns] = await database.query('SHOW COLUMNS FROM materials');
  const materialColumnNames = new Set(materialColumns.map(column => column.Field));
  if (!materialColumnNames.has('purchase_unit')) {
    await database.query("ALTER TABLE materials ADD COLUMN purchase_unit VARCHAR(40) NULL AFTER unit");
  }
  if (!materialColumnNames.has('use_unit')) {
    await database.query("ALTER TABLE materials ADD COLUMN use_unit VARCHAR(40) NULL AFTER purchase_unit");
  }
  if (!materialColumnNames.has('conversion')) {
    await database.query("ALTER TABLE materials ADD COLUMN conversion DECIMAL(14,3) NOT NULL DEFAULT 1 AFTER use_unit");
  }
  await database.query("UPDATE materials SET purchase_unit = COALESCE(purchase_unit, unit), use_unit = COALESCE(use_unit, unit)");
  await database.query("ALTER TABLE ledger MODIFY COLUMN type ENUM('Penerimaan', 'Pemakaian', 'Penyesuaian', 'Stok awal', 'Pengeluaran') NOT NULL");
  await migrate(database);

  let state;
  let writeQueue = Promise.resolve();

  async function writeState(data) {
    const connection = await database.getConnection();
    try {
      await connection.beginTransaction();
      for (const table of [
        'operations', 'outlet_ledger', 'ledger', 'adjustments', 'usages', 'receipt_items',
        'receipts', 'request_items', 'requests', 'materials', 'users',
      ]) {
        await connection.query(`DELETE FROM \`${table}\``);
      }
      for (const user of data.users) {
        await connection.execute(
          'INSERT INTO users (id, name, username, role, active, password_hash, registration_status, submitted_at, reviewed_at, reviewed_by, review_reason, outlet) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            user.id, user.name, user.username, user.role, user.active ? 1 : 0, user.passwordHash,
            user.registration?.status ?? null, user.registration?.submittedAt ?? null, user.registration?.reviewedAt ?? null,
            user.registration?.reviewedBy ?? null, user.registration?.reason ?? null, user.outlet ?? null,
          ],
        );
      }
      for (const material of data.materials) {
        await connection.execute(
          'INSERT INTO materials (id, name, category, warehouse, unit, purchase_unit, use_unit, conversion, min, units, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            material.id,
            material.name,
            material.category,
            material.warehouse,
            material.useUnit || material.unit,
            material.purchaseUnit || material.useUnit || material.unit,
            material.useUnit || material.unit,
            material.conversion || 1,
            material.min,
            JSON.stringify(material.units || []),
            material.note || null,
          ],
        );
      }
      for (const request of data.requests) {
        await connection.execute(
          'INSERT INTO requests (id, date, user_id, outlet, status, note, reason, decided_by, decided_at, stock_deducted, received_by, received_at, receive_note, has_difference) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [request.id, request.date, request.userId, request.outlet || 'BKR', request.status, request.note || '', request.reason || '', request.decidedBy || null, request.decidedAt || null, request.stockDeducted ? 1 : 0, request.receivedBy ?? null, request.receivedAt ?? null, request.receiveNote || null, request.hasDifference ? 1 : 0],
        );
        for (const item of request.items) {
          await connection.execute(
            'INSERT INTO request_items (request_id, material_id, qty, received, unit, note, input_unit, input_qty, input_factor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [request.id, item.materialId, item.qty, item.received || 0, item.unit, item.note || '', ...inputValues(item)],
          );
        }
      }
      for (const receipt of data.receipts) {
        await connection.execute(
          'INSERT INTO receipts (id, request_id, date, user_id, note) VALUES (?, ?, ?, ?, ?)',
          [receipt.id, receipt.requestId, receipt.date, receipt.userId, receipt.note || ''],
        );
        for (const item of receipt.items) {
          await connection.execute(
            'INSERT INTO receipt_items (receipt_id, material_id, qty, unit, input_unit, input_qty, input_factor) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [receipt.id, item.materialId, item.qty, item.unit, ...inputValues(item)],
          );
        }
      }
      for (const usage of data.usages) {
        await connection.execute(
          'INSERT INTO usages (id, material_id, date, user_id, qty, note, time, outlet, input_unit, input_qty, input_factor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [usage.id, usage.materialId, usage.date, usage.userId, usage.qty, usage.note || '', usage.time ?? null, usage.outlet ?? null, ...inputValues(usage)],
        );
      }
      for (const adjustment of data.adjustments) {
        await connection.execute(
          'INSERT INTO adjustments (id, material_id, date, user_id, stock_before, physical, difference, note, input_unit, input_qty, input_factor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [adjustment.id, adjustment.materialId, adjustment.date, adjustment.userId, adjustment.before, adjustment.physical, adjustment.difference, adjustment.note, ...inputValues(adjustment)],
        );
      }
      for (const row of data.ledger) {
        await connection.execute(
          'INSERT INTO ledger (id, material_id, change_amount, stock_before, stock_after, type, ref, date, time, user_id, unit, input_unit, input_qty, input_factor) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [row.id, row.materialId, row.change, row.before, row.after, row.type, row.ref, row.date, row.time, row.userId, row.unit, ...inputValues(row)],
        );
      }
      for (const row of data.outletLedger || []) {
        await connection.execute(
          'INSERT INTO outlet_ledger (id, outlet, material_id, change_amount, stock_before, stock_after, type, ref, date, time, user_id, unit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [row.id, row.outlet, row.materialId, row.change, row.before, row.after, row.type, row.ref, row.date, row.time, row.userId, row.unit],
        );
      }
      for (const id of data.operations) {
        await connection.execute(
          'INSERT INTO operations (operation_id, result_json) VALUES (?, ?)',
          [id, JSON.stringify(data.operationResults[id])],
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  state = await hydrate(database);
  if (!state.users.length) {
    if (process.env.NODE_ENV === 'production' && !process.env.BOOTSTRAP_PASSWORD) {
      await database.end();
      throw new Error('BOOTSTRAP_PASSWORD wajib diatur sebelum membuat data awal di production.');
    }
    const initial = seedData();
    delete initial.demoCredentials;
    const bootstrapPassword = process.env.BOOTSTRAP_PASSWORD || 'patawi123';
    initial.users = initial.users.map(user => ({ ...user, passwordHash: passwordHash(bootstrapPassword) }));
    initial.outletLedger = [];
    initial.operations = [];
    initial.operationResults = {};
    await writeState(initial);
    state = initial;
  }

  function snapshot() {
    return structuredClone(state);
  }

  function actor(data, userId, allowedRoles) {
    const user = data.users.find(entry => entry.id === userId && entry.active);
    reject(!user || !allowedRoles.includes(user.role), 'Akun Anda tidak memiliki akses untuk tindakan ini.');
    return user;
  }

  function validateDate(value) {
    reject(
      !/^\d{4}-\d{2}-\d{2}$/.test(value || '') ||
        Number.isNaN(Date.parse(value)) ||
        new Date(`${value}T12:00:00`).toISOString().slice(0, 10) !== value ||
        value > today(),
      'Pilih tanggal yang valid, paling lambat hari ini.',
      'date',
    );
  }

  function amount(value, field = 'qty', allowZero = false) {
    reject(
      value === '' ||
        (typeof value === 'string' && !value.trim()) ||
        value === null ||
        value === undefined ||
        typeof value === 'boolean' ||
        (typeof value !== 'number' && typeof value !== 'string') ||
        !Number.isFinite(Number(value)) ||
        Number(value) < 0 ||
        (!allowZero && Number(value) === 0) ||
        round(value) !== Number(value),
      `Jumlah harus ${allowZero ? 'nol atau positif' : 'lebih dari nol'}, maksimal 3 angka desimal.`,
      field,
    );
    return Number(value);
  }

  function getMaterial(data, id) {
    const material = data.materials.find(entry => entry.id === id);
    reject(!material, 'Pilih bahan yang tersedia.', 'materialId');
    return material;
  }

  function quantityInBase(material, value, selectedUnit, field = 'qty', allowZero = false) {
    const inputQty = amount(value, field, allowZero);
    const inputUnit = selectedUnit === undefined ? material.unit : String(selectedUnit).trim();
    const factor = unitFactor(material, inputUnit);
    reject(!Number.isFinite(factor) || factor <= 0, 'Pilih satuan input yang valid.', 'unit');
    return { qty: amount(round(inputQty * factor), field, allowZero), unit: material.unit, inputQty, inputUnit, inputFactor: factor };
  }

  function materialUnits(data, existing, inputUnits, baseUnit) {
    const source = inputUnits === undefined ? existing?.units || [] : inputUnits;
    reject(!Array.isArray(source), 'Daftar satuan alternatif tidak valid.', 'units');
    const names = new Set([baseUnit.toLowerCase()]);
    const units = source.map(unit => {
      reject(!unit || typeof unit !== 'object', 'Satuan alternatif tidak valid.', 'units');
      const name = String(unit.name || '').trim();
      reject(!name || name.length > 30, 'Nama satuan alternatif wajib diisi, maksimal 30 karakter.', 'units');
      reject(names.has(name.toLowerCase()), 'Nama satuan harus unik dan berbeda dari satuan dasar.', 'units');
      names.add(name.toLowerCase());
      return { name, factor: amount(unit.factor, 'units') };
    });
    for (const previous of existing?.units || []) {
      const matches = row => row.materialId === existing.id && row.inputUnit === previous.name;
      const used = data.ledger.some(matches) || data.usages.some(matches) || data.adjustments.some(matches)
        || data.requests.some(request => request.items.some(matches))
        || data.receipts.some(receipt => receipt.items.some(matches));
      if (!used) continue;
      const next = units.find(unit => unit.name === previous.name);
      reject(!next || next.factor !== previous.factor, `Satuan ${previous.name} sudah dipakai transaksi dan tidak dapat diubah atau dihapus.`, 'units');
    }
    return units;
  }

  function requireStock(data, items) {
    for (const item of items) {
      const material = getMaterial(data, item.materialId);
      const stock = stockOf(data, material.id);
      reject(item.qty > stock, `Stok ${material.name} tidak cukup. Sisa stok: ${number(stock)} ${material.unit}.`, 'qty');
    }
  }

  function nextId(data, collection, prefix) {
    const highest = Math.max(0, ...data[collection].map(row => Number(row.id.split('-')[1]) || 0));
    return `${prefix}-${String(highest + 1).padStart(3, '0')}`;
  }

  function transact(operationId, mutate) {
    reject(typeof operationId !== 'string' || operationId.length < 8 || operationId.length > 100, 'Header Idempotency-Key wajib diisi.');
    const operation = async () => {
      if (state.operations.includes(operationId)) {
        return structuredClone(state.operationResults[operationId]);
      }
      const data = snapshot();
      const result = mutate(data);
      data.operations.push(operationId);
      data.operationResults[operationId] = result;
      await writeState(data);
      state = data;
      return structuredClone(result);
    };
    const pending = writeQueue.then(operation);
    writeQueue = pending.catch(() => {});
    return pending;
  }

  const clock = () => new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');

  function addMovement(data, materialId, change, type, reference, date, userId, input = {}) {
    const unit = getMaterial(data, materialId).unit;
    const before = stockOf(data, materialId);
    const after = round(before + change);
    reject(after < 0, 'Jumlah melebihi stok tersedia.', 'qty');
    data.ledger.push({
      id: randomUUID(),
      materialId,
      change,
      before,
      after,
      type,
      ref: reference,
      date,
      time: clock(),
      userId,
      unit,
      inputUnit: input.inputUnit || unit,
      inputQty: input.inputQty ?? Math.abs(change),
      inputFactor: input.inputFactor || 1,
    });
  }

  function addOutletMovement(data, outlet, materialId, change, type, reference, date, userId) {
    reject(!['BKR', 'Cilacap'].includes(outlet), 'Pilih outlet yang valid.', 'outlet');
    data.outletLedger ||= [];
    const material = getMaterial(data, materialId);
    const before = outletStockOf(data, outlet, materialId);
    const after = round(before + change);
    reject(after < 0, `Stok ${material.name} di outlet ${outlet} tidak cukup. Sisa stok: ${number(before)} ${material.unit}.`, 'qty');
    data.outletLedger.push({ id: randomUUID(), outlet, materialId, change, before, after, type, ref: reference, date, time: clock(), userId, unit: material.unit });
  }

  function applyMaterial(data, userId, input) {
    reject(typeof input.name !== 'string' || !input.name.trim(), 'Nama bahan wajib diisi.', 'name');
    const existing = input.id ? getMaterial(data, input.id) : null;
    const warehouse = input.warehouse || input.gudang || existing?.warehouse;
    const category = input.category || input.kategori || existing?.category;
    const useUnit = input.useUnit || input.satuan_pakai || input.use_unit || input.unit || existing?.useUnit || existing?.unit;
    const purchaseUnit = input.purchaseUnit || input.satuan_beli || input.purchase_unit || existing?.purchaseUnit || useUnit;
    const conversion = input.conversion ?? input.konversi ?? existing?.conversion ?? 1;
    const minimum = input.min ?? input.batas_minimum ?? input.minimum ?? existing?.min;
    reject(typeof category !== 'string' || !category.trim(), 'Kategori wajib diisi.', 'category');
    reject(!['kitchen', 'bar'].includes(warehouse), 'Pilih gudang yang valid.', 'warehouse');
    reject(!CATEGORIES_BY_WAREHOUSE[warehouse].includes(category.trim()), 'Kategori tidak sesuai dengan gudang yang dipilih.', 'category');
    reject(data.materials.some(material => material.id !== input.id && material.name.toLowerCase() === input.name.trim().toLowerCase()), 'Nama bahan sudah digunakan.', 'name');
    reject(typeof useUnit !== 'string' || !useUnit.trim(), 'Satuan pakai wajib diisi.', 'useUnit');
    reject(typeof purchaseUnit !== 'string' || !purchaseUnit.trim(), 'Satuan beli wajib diisi.', 'purchaseUnit');
    reject(
      conversion === '' ||
        conversion === null ||
        conversion === undefined ||
        !Number.isFinite(Number(conversion)) ||
        Number(conversion) <= 0 ||
        round(conversion) !== Number(conversion),
      'Konversi harus lebih dari nol, maksimal 3 angka desimal.',
      'conversion',
    );
    const min = amount(minimum, 'min', true);
    const units = materialUnits(data, existing, input.units, useUnit.trim());
    const material = existing || { id: randomUUID() };
    const opening = input.id ? 0 : amount(input.opening ?? input.stok_awal, 'opening', true);
    reject(input.id && material.unit !== useUnit.trim() && data.ledger.some(row => row.materialId === material.id), 'Satuan bahan dengan riwayat transaksi tidak dapat diubah.', 'unit');
    Object.assign(material, {
      name: input.name.trim(),
      category: category.trim(),
      warehouse,
      unit: useUnit.trim(),
      useUnit: useUnit.trim(),
      purchaseUnit: purchaseUnit.trim(),
      conversion: Number(conversion),
      min,
      units,
      note: input.note ?? existing?.note ?? null,
    });
    if (!input.id) {
      data.materials.push(material);
      const date = today();
      const id = nextId(data, 'adjustments', 'PS');
      const adjustment = { id, materialId: material.id, date, userId, before: 0, physical: opening, difference: opening, note: 'Stok awal' };
      addMovement(data, material.id, opening, 'Stok awal', id, date, userId);
      data.adjustments.push(adjustment);
    }
    return material;
  }

  function resetToSeed() {
    const initial = seedData();
    delete initial.demoCredentials;
    const bootstrapPassword = process.env.BOOTSTRAP_PASSWORD || 'patawi123';
    initial.users = initial.users.map(user => ({ ...user, passwordHash: passwordHash(bootstrapPassword) }));
    initial.outletLedger = [];
    initial.operations = [];
    initial.operationResults = {};
    const operation = async () => {
      await writeState(initial);
      state = initial;
    };
    const pending = writeQueue.then(operation);
    writeQueue = pending.catch(() => {});
    return pending;
  }

  return {
    snapshot,
    publicState(userId) {
      const data = snapshot();
      const user = data.users.find(entry => entry.id === userId);
      if (user?.role === 'staff') {
        data.requests = data.requests.filter(request => request.userId === userId);
        data.usages = data.usages.filter(usage => usage.userId === userId);
      }
      data.users = data.users.map(publicUser);
      delete data.demoCredentials;
      delete data.operations;
      delete data.operationResults;
      return data;
    },
    authenticate(username, password) {
      const user = snapshot().users.find(entry => entry.username === String(username || '').trim().toLowerCase());
      if (String(password || '').length > 128 || !user || !user.active || !passwordMatches(String(password || ''), user.passwordHash)) {
        const known = user && passwordMatches(String(password || '').slice(0, 128), user.passwordHash);
        if (known && user.registration?.status === 'pending') throw new AppError('Akun Anda masih menunggu persetujuan Owner. Silakan hubungi Owner.', 401, 'password');
        if (known && user.registration?.status === 'rejected') throw new AppError('Pendaftaran akun Anda ditolak. Hubungi Owner untuk informasi lebih lanjut.', 401, 'password');
        throw new AppError('Nama pengguna atau kata sandi salah, atau akun tidak aktif.', 401, 'password');
      }
      return publicUser(user);
    },
    register(input, operationId) {
      return transact(operationId, data => {
        const name = String(input.name || '').trim();
        const username = String(input.username || '').trim().toLowerCase();
        reject(!name || name.length > 80, 'Isi nama lengkap, maksimal 80 karakter.', 'name');
        reject(!/^[a-z0-9._-]{3,40}$/.test(username), 'Gunakan 3–40 huruf kecil, angka, titik, garis bawah, atau tanda hubung.', 'username');
        reject(data.users.some(user => user.username === username), 'Nama pengguna sudah digunakan. Silakan pilih nama lain.', 'username');
        reject(typeof input.password !== 'string' || input.password.length < 6 || input.password.length > 128, 'Kata sandi harus terdiri dari 6–128 karakter.', 'password');
        reject(input.password !== input.confirmPassword, 'Konfirmasi kata sandi tidak cocok.', 'confirmPassword');
        const user = {
          id: randomUUID(), name, username, role: 'staff', active: false, passwordHash: passwordHash(input.password),
          registration: { status: 'pending', submittedAt: new Date().toISOString() },
        };
        data.users.push(user);
        return publicUser(user);
      });
    },
    reviewRegistration(userId, id, input, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['owner']);
        const user = data.users.find(entry => entry.id === id);
        reject(!user || user.registration?.status !== 'pending', 'Pendaftaran sudah diproses atau tidak tersedia.');
        reject(typeof input.approved !== 'boolean', 'Pilih keputusan pendaftaran yang valid.');
        const reason = String(input.reason || '').trim();
        reject(input.approved && !['admin', 'staff'].includes(input.role), 'Pilih peran Admin Gudang atau Staf Produksi.', 'role');
        reject(!input.approved && (!reason || reason.length > 500), 'Alasan penolakan wajib diisi, maksimal 500 karakter.', 'reason');
        user.active = input.approved;
        if (input.approved) {
          user.role = input.role;
          assignOutlet(user, input.outlet);
        }
        Object.assign(user.registration, {
          status: input.approved ? 'approved' : 'rejected',
          reviewedAt: new Date().toISOString(), reviewedBy: userId,
          reason: input.approved ? '' : reason,
        });
        return publicUser(user);
      });
    },
    toggleUser(userId, id, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['owner']);
        reject(id === userId, 'Akun yang sedang digunakan tidak dapat dinonaktifkan.');
        const user = data.users.find(entry => entry.id === id);
        reject(!user, 'Akun tidak ditemukan.', '', 404);
        reject(user.registration && user.registration.status !== 'approved', 'Pendaftaran harus ditinjau melalui tindakan Tinjau.');
        user.active = !user.active;
        return publicUser(user);
      });
    },
    getUser(id) {
      const user = snapshot().users.find(entry => entry.id === id && entry.active);
      return user ? publicUser(user) : null;
    },
    listUsers(userId) {
      const data = snapshot();
      actor(data, userId, ['owner']);
      return data.users.map(publicUser);
    },
    saveUser(userId, input, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['owner']);
        reject(input.active !== undefined && typeof input.active !== 'boolean', 'Status akun harus berupa boolean.', 'active');
        reject(!String(input.name || '').trim(), 'Nama wajib diisi.', 'name');
        const username = String(input.username || '').trim().toLowerCase();
        reject(!/^[a-z0-9._-]{3,40}$/.test(username), 'Gunakan 3–40 huruf kecil, angka, titik, garis bawah, atau tanda hubung.', 'username');
        reject(data.users.some(user => user.id !== input.id && user.username === username), 'Nama pengguna sudah digunakan.', 'username');
        reject(!['owner', 'admin', 'staff'].includes(input.role), 'Pilih role yang valid.', 'role');
        reject(input.id === userId && (!input.active || input.role !== 'owner'), 'Owner tidak dapat menonaktifkan atau mengubah role akun yang sedang digunakan.');
        const user = input.id ? data.users.find(entry => entry.id === input.id) : { id: randomUUID() };
        reject(!user, 'Akun tidak ditemukan.', '', 404);
        reject(user.registration && user.registration.status !== 'approved', 'Pendaftaran harus ditinjau melalui tindakan Tinjau.');
        reject((!input.id || input.password) && (String(input.password || '').length < 6 || String(input.password).length > 128), 'Kata sandi harus terdiri dari 6–128 karakter.', 'password');
        Object.assign(user, {
          name: String(input.name).trim(),
          username,
          role: input.role,
          active: input.active === undefined ? (input.id ? user.active : true) : input.active,
        });
        assignOutlet(user, input.outlet);
        if (!input.id) data.users.push(user);
        if (input.password) user.passwordHash = passwordHash(input.password);
        return publicUser(user);
      });
    },
    saveMaterial(userId, input, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['admin']);
        return applyMaterial(data, userId, input);
      });
    },
    importMaterials(userId, input, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['admin']);
        reject(!Array.isArray(input.items) || !input.items.length || input.items.length > 1000, 'Daftar barang impor harus berisi 1–1000 baris.', 'items');
        const names = new Set(data.materials.map(material => material.name.toLowerCase()));
        const skipped = [];
        let added = 0;
        for (const item of input.items) {
          const name = String(item?.name || '').trim();
          // Nama yang sudah ada dilewati: data lama tidak pernah ditimpa.
          if (names.has(name.toLowerCase())) { skipped.push(name); continue; }
          reject(name.length > 100 || String(item.unit || '').length > 30, `Nama atau satuan terlalu panjang: ${name}`, 'items');
          try {
            applyMaterial(data, userId, {
              name, category: item.category, warehouse: item.warehouse, unit: item.unit, min: item.min, opening: 0,
              note: String(item.note || '').trim().slice(0, 190),
            });
          } catch (error) {
            throw new AppError(`${name || 'Baris tanpa nama'}: ${error.message}`, 400, 'items');
          }
          names.add(name.toLowerCase());
          added += 1;
        }
        return { added, skipped };
      });
    },
    createRequest(userId, input, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['staff']);
        validateDate(input.date);
        const outlet = String(input.outlet || 'BKR').trim();
        reject(!['BKR', 'Cilacap'].includes(outlet), 'Pilih outlet yang valid.', 'outlet');
        reject(!Array.isArray(input.items) || !input.items.length, 'Tambahkan minimal satu bahan ke daftar.');
        const ids = new Set();
        const items = input.items.map(item => {
          reject(!item || typeof item !== 'object' || Array.isArray(item), 'Data bahan permintaan tidak valid.', 'items');
          const material = getMaterial(data, item.materialId);
          reject(ids.has(material.id), 'Bahan yang sama tidak boleh berulang.');
          ids.add(material.id);
          return { materialId: material.id, ...quantityInBase(material, item.qty, item.unit), received: 0, note: String(item.note || '').trim() };
        });
        requireStock(data, items);
        const request = {
          id: nextId(data, 'requests', 'PB'),
          date: input.date,
          userId,
          outlet,
          items,
          note: String(input.note || '').trim(),
          status: 'Diajukan',
          reason: '',
        };
        data.requests.push(request);
        return request;
      });
    },
    decide(userId, id, approved, reason, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['admin']);
        const request = data.requests.find(entry => entry.id === id);
        reject(!request || request.status !== 'Diajukan', 'Permintaan sudah diproses atau tidak tersedia.');
        reject(!approved && !String(reason || '').trim(), 'Alasan penolakan wajib diisi.', 'reason');
        request.status = approved ? 'Disetujui' : 'Ditolak';
        request.reason = approved ? '' : String(reason).trim();
        request.decidedBy = userId;
        request.decidedAt = today();
        if (approved) {
          requireStock(data, request.items);
          request.items.forEach(item => addMovement(data, item.materialId, -item.qty, 'Pengeluaran', request.id, request.decidedAt, userId, item));
          request.stockDeducted = true;
        }
        return request;
      });
    },
    confirmReceipt(userId, id, input, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['staff']);
        const request = data.requests.find(entry => entry.id === id);
        reject(!request || request.outlet !== input.outlet, 'Permintaan tidak tersedia untuk outlet ini.', '', 404);
        reject(request.status !== 'Disetujui' || !request.stockDeducted, 'Permintaan ini sudah dikonfirmasi atau belum bisa diterima.');
        reject(!Array.isArray(input.items) || input.items.length !== request.items.length, 'Isi jumlah diterima untuk setiap bahan.', 'items');
        const received = request.items.map(item => {
          const entry = input.items.find(row => row?.materialId === item.materialId);
          reject(!entry, 'Isi jumlah diterima untuk setiap bahan.', 'items');
          return { item, qty: amount(entry.qty, `qty-${item.materialId}`, true) };
        });
        const note = String(input.note || '').trim();
        const different = received.some(({ item, qty }) => qty !== item.qty);
        reject(different && !note, 'Catatan wajib diisi karena jumlah diterima berbeda dari yang disetujui.', 'note');
        const date = today();
        received.forEach(({ item, qty }) => {
          item.received = qty;
          if (qty > 0) addOutletMovement(data, request.outlet, item.materialId, qty, 'Penerimaan dari gudang', request.id, date, userId);
        });
        Object.assign(request, { status: 'Diterima', receivedBy: userId, receivedAt: date, receiveNote: note, hasDifference: different });
        return request;
      });
    },
    receive(userId, input, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['admin']);
        validateDate(input.date);
        const converted = quantityInBase(getMaterial(data, input.materialId), input.qty, input.unit);
        const receipt = {
          id: nextId(data, 'receipts', 'TR'),
          requestId: null,
          date: input.date,
          userId,
          note: String(input.note || '').trim(),
          items: [{ materialId: input.materialId, ...converted }],
        };
        addMovement(data, input.materialId, converted.qty, 'Penerimaan', receipt.id, receipt.date, userId, converted);
        data.receipts.push(receipt);
        return receipt;
      });
    },
    use(userId, input, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['staff']);
        validateDate(input.date);
        const converted = quantityInBase(getMaterial(data, input.materialId), input.qty, input.unit);
        const usage = { id: nextId(data, 'usages', 'PK'), date: input.date, materialId: input.materialId, ...converted, note: String(input.note || '').trim(), userId, time: clock(), outlet: input.outlet };
        addOutletMovement(data, usage.outlet, usage.materialId, -converted.qty, 'Pemakaian', usage.id, usage.date, userId);
        data.usages.push(usage);
        return usage;
      });
    },
    adjust(userId, input, operationId) {
      return transact(operationId, data => {
        actor(data, userId, ['admin']);
        validateDate(input.date);
        getMaterial(data, input.materialId);
        const converted = quantityInBase(getMaterial(data, input.materialId), input.physical, input.unit, 'physical', true);
        const physical = converted.qty;
        const before = stockOf(data, input.materialId);
        reject(input.expected !== undefined && Number(input.expected) !== before, 'Stok berubah sejak form dibuka. Muat ulang halaman sebelum menyimpan stok opname.');
        reject(physical !== before && !String(input.note || '').trim(), 'Alasan wajib diisi jika ada selisih.', 'note');
        const adjustment = {
          id: nextId(data, 'adjustments', 'PS'),
          date: input.date,
          materialId: input.materialId,
          userId,
          before,
          physical,
          ...converted,
          difference: round(physical - before),
          note: String(input.note || '').trim(),
        };
        addMovement(data, adjustment.materialId, adjustment.difference, 'Penyesuaian', adjustment.id, adjustment.date, userId, converted);
        data.adjustments.push(adjustment);
        return adjustment;
      });
    },
    async reset(userId) {
      actor(snapshot(), userId, ['owner']);
      await resetToSeed();
      return true;
    },
    async close() {
      await database.end();
      if (cleanupDatabase) {
        const admin = await mysql.createConnection({
          host: config.host, port: config.port, user: config.user, password: config.password,
        });
        try {
          await admin.query(`DROP DATABASE IF EXISTS \`${config.database}\``);
        } finally {
          await admin.end();
        }
      }
    },
  };
}

export function toPublicUser(user) {
  return publicUser(user);
}
