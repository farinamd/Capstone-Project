import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { inPeriod } from '../Frontend/src/utils/format.js';
import { requestReport, stockOf, stockReport } from '../Frontend/src/services/data.js';
import { HISTORY_HEADERS, buildRecap, jakartaToday, recapTitle, recapValues, weekRange } from '../Frontend/src/utils/recap.js';
import { AppError, toPublicUser } from './store.js';
import { excelFilename, exportWorkbook } from './export.js';

const roles = {
  owner: ['owner'],
  admin: ['admin'],
  staff: ['staff'],
  warehouse: ['owner', 'admin'],
  inventoryRead: ['owner', 'admin', 'staff'],
  requestStatus: ['owner', 'admin'],
};

const materialStatus = (stock, minimum) => stock === 0 ? 'HABIS' : stock <= minimum ? 'MENIPIS' : 'AMAN';

const materialView = (data, material) => {
  const stock = stockOf(data, material.id);
  const useUnit = material.useUnit || material.unit;
  const purchaseUnit = material.purchaseUnit || useUnit;
  const conversion = Number(material.conversion || 1);
  const status = materialStatus(stock, Number(material.min));
  return {
    ...material,
    unit: useUnit,
    useUnit,
    purchaseUnit,
    conversion,
    stock,
    stok: stock,
    status,
    status_stok: status,
    gudang: material.warehouse,
    kategori: material.category,
    batas_minimum: Number(material.min),
    satuan_beli: purchaseUnit,
    satuan_pakai: useUnit,
    konversi: conversion,
  };
};

// Staf melihat permintaan outlet sesi ini: miliknya sendiri dan yang siap atau sudah diterima.
const visibleToStaff = (request, user, outlet) =>
  request.outlet === outlet && (request.userId === user.id || request.stockDeducted);

const safeData = (data, user, outlet) => {
  const result = structuredClone(data);
  if (user.role === 'staff') {
    result.requests = result.requests.filter(request => visibleToStaff(request, user, outlet));
    result.usages = result.usages.filter(usage => usage.userId === user.id && (!usage.outlet || usage.outlet === outlet));
    result.outletLedger = result.outletLedger.filter(row => row.outlet === outlet);
  }
  result.materials = result.materials.map(material => materialView(result, material));
  result.users = result.users.map(toPublicUser).map(entry => {
    if (user.role === 'owner') return entry;
    const { registration: _registration, ...visible } = entry;
    return visible;
  });
  delete result.demoCredentials;
  delete result.operations;
  delete result.operationResults;
  return result;
};

function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('Akun Anda tidak memiliki akses untuk tindakan ini.', 403));
    }
    return next();
  };
}

function requireObjectBody(req, res, next) {
  if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
    return next(new AppError('Body permintaan harus berupa objek JSON.', 400));
  }
  return next();
}

function operationId(req) {
  return req.get('Idempotency-Key');
}

function reportPeriod(req) {
  const { from = '', to = '' } = req.query;
  const valid = value => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)));
  if (!valid(from) || !valid(to) || (from && to && from > to)) {
    throw new AppError('Rentang tanggal laporan tidak valid.', 400, 'period');
  }
  return { from, to };
}

function queryValue(query, ...names) {
    for (const name of names) {
      if (query[name] !== undefined && query[name] !== '') return query[name];
    }
    return '';
}

function materialRows(data, query = {}) {
    const warehouse = String(queryValue(query, 'gudang', 'warehouse')).trim().toLowerCase();
    const category = String(queryValue(query, 'kategori', 'category')).trim().toLowerCase();
    const status = String(queryValue(query, 'status')).trim().toUpperCase();
    const search = String(queryValue(query, 'search', 'q')).trim().toLowerCase();
    return data.materials
      .map(material => materialView(data, material))
      .filter(material => {
        const searchable = `${material.name} ${material.category} ${material.warehouse} ${material.unit}`.toLowerCase();
        return (
          (!warehouse || material.warehouse.toLowerCase() === warehouse) &&
          (!category || material.category.toLowerCase() === category) &&
          (!status || material.status === status) &&
          (!search || searchable.includes(search))
        );
      });
}

function materialSummary(rows) {
    const counts = { HABIS: 0, MENIPIS: 0, AMAN: 0 };
    rows.forEach(row => counts[row.status]++);
    return {
      HABIS: counts.HABIS,
      MENIPIS: counts.MENIPIS,
      AMAN: counts.AMAN,
      total: rows.length,
      counts,
    };
}

function requestRows(data, user, outlet, query = {}) {
    let rows = data.requests;
    if (user.role === 'staff') rows = rows.filter(request => visibleToStaff(request, user, outlet));
    const status = queryValue(query, 'status');
    const from = queryValue(query, 'from');
    const to = queryValue(query, 'to');
    return rows.filter(request => (!status || request.status === status) && inPeriod(request.date, from, to));
}

function historyRows(data, query = {}) {
    const from = queryValue(query, 'from');
    const to = queryValue(query, 'to');
    const materialId = queryValue(query, 'materialId', 'material', 'bahan');
    const warehouse = queryValue(query, 'gudang', 'warehouse');
    const materialsById = new Map(data.materials.map(material => [material.id, material]));
    const usersById = new Map(data.users.map(user => [user.id, user]));
    return data.ledger
      .filter(row => inPeriod(row.date, from, to))
      .filter(row => {
        const material = materialsById.get(row.materialId);
        if (!material) return false;
        const materialMatches = !materialId || material.id === materialId || material.name.toLowerCase() === String(materialId).toLowerCase();
        const warehouseMatches = !warehouse || material.warehouse.toLowerCase() === String(warehouse).toLowerCase();
        return materialMatches && warehouseMatches;
      })
      .map(row => {
        const material = materialsById.get(row.materialId);
        const user = usersById.get(row.userId);
        const quantity = Math.abs(Number(row.change));
        const direction = Number(row.change) >= 0 ? 'masuk' : 'keluar';
        return {
          ...row,
          materialName: material.name,
          warehouse: material.warehouse,
          quantity,
          direction,
          user: user?.name || row.userId,
          userName: user?.name || row.userId,
          kuantitas: quantity,
          arah: direction,
          satuan: row.unit,
          pengguna: user?.name || row.userId,
          waktu: row.time,
        };
      })
      .sort((left, right) => `${right.date} ${right.time}`.localeCompare(`${left.date} ${left.time}`));
}

function usageRows(data, user, query = {}) {
    const from = queryValue(query, 'from');
    const to = queryValue(query, 'to');
    const materialId = queryValue(query, 'materialId', 'material', 'bahan');
    const warehouse = queryValue(query, 'gudang', 'warehouse');
    const materialsById = new Map(data.materials.map(material => [material.id, material]));
    const usersById = new Map(data.users.map(user => [user.id, user]));
    return data.usages
      .filter(row => user.role !== 'staff' || row.userId === user.id)
      .filter(row => inPeriod(row.date, from, to))
      .filter(row => {
        const material = materialsById.get(row.materialId);
        if (!material) return false;
        const materialMatches = !materialId || material.id === materialId || material.name.toLowerCase() === String(materialId).toLowerCase();
        const warehouseMatches = !warehouse || material.warehouse.toLowerCase() === String(warehouse).toLowerCase();
        return materialMatches && warehouseMatches;
      })
      .map(row => {
        const material = materialsById.get(row.materialId);
        const actor = usersById.get(row.userId);
        return {
          ...row,
          materialName: material.name,
          warehouse: material.warehouse,
          unit: material.useUnit || material.unit,
          quantity: Number(row.qty),
          user: actor?.name || row.userId,
          userName: actor?.name || row.userId,
          kuantitas: Number(row.qty),
          satuan: material.useUnit || material.unit,
          pengguna: actor?.name || row.userId,
        };
      });
}

async function sendWorkbook(res, prefix, outlet, from, to, sheets) {
    const workbook = await exportWorkbook({
      filename: excelFilename(prefix, outlet, from, to),
      sheets,
    });
    res.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.set('Content-Disposition', `attachment; filename="${workbook.filename}"`);
    res.send(workbook.buffer);
}

export function createApp({ store, corsOrigins = ['http://127.0.0.1:5173', 'http://localhost:5173'] }) {
  const app = express();
  const sessions = new Map();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const origin = req.get('Origin');
    if (origin && corsOrigins.includes(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key');
      res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    return next();
  });
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  app.post('/api/auth/login', requireObjectBody, (req, res, next) => {
    try {
      const user = store.authenticate(req.body?.username, req.body?.password);
      if (user.role === 'staff' && !user.outlet) throw new AppError('Outlet akun Anda belum diatur. Hubungi Owner.', 403, 'password');
      const token = randomBytes(32).toString('base64url');
      sessions.set(token, { userId: user.id });
      return res.json({ token, user });
    } catch (error) {
      return next(error);
    }
  });

  app.post('/api/auth/register', requireObjectBody, async (req, res) => {
    res.status(201).json(await store.register(req.body, operationId(req)));
  });

  app.use('/api', (req, res, next) => {
    if (req.path === '/health' || req.path === '/auth/login') return next();
    const authorization = req.get('Authorization') || '';
    const [scheme, token] = authorization.split(' ');
    const session = scheme === 'Bearer' ? sessions.get(token) : null;
    const user = session ? store.getUser(session.userId) : null;
    if (!user) {
      if (token) sessions.delete(token);
      return next(new AppError('Sesi tidak valid atau sudah berakhir. Silakan masuk kembali.', 401));
    }
    req.user = user;
    // Gudang satu untuk semua outlet. Outlet staf dibaca dari akun agar perubahan Owner langsung berlaku.
    req.outlet = user.role === 'staff' ? user.outlet : null;
    return next();
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = (req.get('Authorization') || '').split(' ')[1];
    sessions.delete(token);
    res.sendStatus(204);
  });
  app.get('/api/auth/me', (req, res) => res.json({ user: req.user }));

  app.get('/api/state', (req, res) => res.json(safeData(store.snapshot(), req.user, req.outlet)));

  app.get('/api/materials', requireRole(...roles.inventoryRead), (req, res) => {
    const data = store.snapshot();
    res.json(materialRows(data, req.query));
  });
  app.get('/api/materials/summary', requireRole(...roles.inventoryRead), (req, res) => {
    const data = store.snapshot();
    res.json(materialSummary(materialRows(data, req.query)));
  });
  app.post('/api/materials', requireRole(...roles.admin), requireObjectBody, async (req, res) => {
    const material = await store.saveMaterial(req.user.id, req.body, operationId(req));
    res.status(201).json(materialView(store.snapshot(), material));
  });
  app.post('/api/materials/import', requireRole(...roles.admin), requireObjectBody, async (req, res) => {
    res.status(201).json(await store.importMaterials(req.user.id, req.body, operationId(req)));
  });
  app.patch('/api/materials/:id', requireRole(...roles.admin), requireObjectBody, async (req, res) => {
    const material = await store.saveMaterial(req.user.id, { ...req.body, id: req.params.id }, operationId(req));
    res.json(materialView(store.snapshot(), material));
  });

  const requestListHandler = (req, res) => {
    const data = store.snapshot();
    res.json(requestRows(data, req.user, req.outlet, req.query));
  };
  app.get('/api/requests', requireRole(...roles.inventoryRead), requestListHandler);
  app.get('/api/permintaan-barang', requireRole(...roles.inventoryRead), requestListHandler);
  app.get('/api/purchase-requests', requireRole(...roles.inventoryRead), requestListHandler);
  app.get('/api/request-status', requireRole(...roles.requestStatus), requestListHandler);
  app.get('/api/requests/status', requireRole(...roles.requestStatus), requestListHandler);
  app.get('/api/permintaan-barang/status', requireRole(...roles.requestStatus), requestListHandler);
  app.post('/api/requests', requireRole(...roles.staff), requireObjectBody, async (req, res) => {
    res.status(201).json(await store.createRequest(req.user.id, { ...req.body, outlet: req.outlet }, operationId(req)));
  });
  app.post('/api/requests/:id/decision', requireRole(...roles.admin), requireObjectBody, async (req, res) => {
    if (typeof req.body?.approved !== 'boolean') throw new AppError('approved harus berupa boolean.', 400, 'approved');
    res.json(await store.decide(req.user.id, req.params.id, req.body.approved, req.body.reason, operationId(req)));
  });

  app.post('/api/requests/:id/confirm', requireRole(...roles.staff), requireObjectBody, async (req, res) => {
    res.json(await store.confirmReceipt(req.user.id, req.params.id, { ...req.body, outlet: req.outlet }, operationId(req)));
  });

  app.get('/api/receipts', requireRole(...roles.warehouse), (req, res) => res.json(store.snapshot().receipts));
  app.post('/api/receipts', requireRole(...roles.admin), requireObjectBody, async (req, res) => {
    res.status(201).json(await store.receive(req.user.id, req.body, operationId(req)));
  });
  app.get('/api/usages', requireRole(...roles.inventoryRead), (req, res) => {
    const data = store.snapshot();
    res.json(usageRows(data, req.user, req.query));
  });
  app.post('/api/usages', requireRole(...roles.staff), requireObjectBody, async (req, res) => {
    res.status(201).json(await store.use(req.user.id, { ...req.body, outlet: req.outlet }, operationId(req)));
  });
  app.get('/api/adjustments', requireRole(...roles.warehouse), (req, res) => res.json(store.snapshot().adjustments));
  app.post('/api/adjustments', requireRole(...roles.admin), requireObjectBody, async (req, res) => {
    res.status(201).json(await store.adjust(req.user.id, req.body, operationId(req)));
  });

  // Export riwayat stok hanya berisi rekap, sama dengan tab Rekap di web. Tanpa tanggal: minggu berjalan.
  const historyExportHandler = async (req, res) => {
    const period = reportPeriod(req);
    const week = weekRange(jakartaToday());
    const from = period.from || week.from;
    const to = period.to || (period.from ? jakartaToday() : week.to);
    const materialId = queryValue(req.query, 'materialId', 'material', 'bahan');
    const warehouse = String(queryValue(req.query, 'gudang', 'warehouse')).toLowerCase();
    const mode = req.query.periode === 'month' ? 'month' : req.query.periode === 'week' || (!period.from && !period.to) ? 'week' : 'range';
    const rows = buildRecap(store.snapshot(), { from, to, warehouse, materialId });
    await sendWorkbook(res, 'rekap-stok', queryValue(req.query, 'outlet'), from, to, [
      { name: 'Rekap', title: recapTitle(mode, from, to), headers: HISTORY_HEADERS, rows: rows.map(recapValues) },
    ]);
  };
  app.get('/api/history/export', requireRole(...roles.warehouse), historyExportHandler);
  app.get('/api/stock-history/export', requireRole(...roles.warehouse), historyExportHandler);
  app.get('/api/history', requireRole(...roles.warehouse), (req, res) => {
    const { from, to } = reportPeriod(req);
    res.json(historyRows(store.snapshot(), { ...req.query, from, to }));
  });
  app.get('/api/stock-history', requireRole(...roles.warehouse), (req, res) => {
    const { from, to } = reportPeriod(req);
    res.json(historyRows(store.snapshot(), { ...req.query, from, to }));
  });
  app.get('/api/usages/export', requireRole(...roles.inventoryRead), async (req, res) => {
    const { from, to } = reportPeriod(req);
    const rows = usageRows(store.snapshot(), req.user, { ...req.query, from, to });
    await sendWorkbook(res, 'pemakaian-bahan', queryValue(req.query, 'outlet'), from, to, [
      {
        name: 'Pemakaian',
        headers: ['Tanggal', 'Bahan', 'Gudang', 'Kuantitas', 'Satuan', 'Pengguna', 'Catatan'],
        rows: rows.map(row => [row.date, row.materialName, row.warehouse, row.quantity, row.unit, row.user, row.note]),
      },
    ]);
  });
  app.get('/api/reports/stock', requireRole(...roles.warehouse), (req, res) => {
    const { from, to } = reportPeriod(req);
    res.json(stockReport(store.snapshot(), from, to));
  });
  app.get('/api/reports/requests', requireRole(...roles.warehouse), (req, res) => {
    const { from, to } = reportPeriod(req);
    res.json(requestReport(store.snapshot(), from, to));
  });

  app.get('/api/users', requireRole(...roles.owner), (req, res, next) => {
    try {
      res.json(store.listUsers(req.user.id));
    } catch (error) {
      next(error);
    }
  });
  app.post('/api/users', requireRole(...roles.owner), requireObjectBody, async (req, res) => {
    res.status(201).json(await store.saveUser(req.user.id, req.body, operationId(req)));
  });
  app.patch('/api/users/:id', requireRole(...roles.owner), requireObjectBody, async (req, res) => {
    res.json(await store.saveUser(req.user.id, { ...req.body, id: req.params.id }, operationId(req)));
  });
  app.post('/api/users/:id/review', requireRole(...roles.owner), requireObjectBody, async (req, res) => {
    res.json(await store.reviewRegistration(req.user.id, req.params.id, req.body, operationId(req)));
  });
  app.post('/api/users/:id/toggle', requireRole(...roles.owner), async (req, res) => {
    res.json(await store.toggleUser(req.user.id, req.params.id, operationId(req)));
  });
  app.post('/api/admin/reset-demo', requireRole(...roles.owner), async (req, res) => {
    await store.reset(req.user.id);
    sessions.clear();
    res.sendStatus(204);
  });

  // Saat di-deploy, hasil build frontend disajikan dari server yang sama.
  app.use(express.static(fileURLToPath(new URL('../Frontend/dist', import.meta.url))));
  app.use((req, res, next) => next(new AppError('Endpoint tidak ditemukan.', 404)));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof SyntaxError && 'body' in error) {
      return res.status(400).json({ error: 'Body JSON tidak valid.' });
    }
    if (error instanceof AppError) {
      const body = { error: error.message };
      if (error.field) body.field = error.field;
      return res.status(error.status).json(body);
    }
    console.error(error);
    return res.status(500).json({ error: 'Terjadi kesalahan internal.' });
  });
  return app;
}

export function allowedOriginsFromEnv(value = process.env.CORS_ORIGIN) {
  return value
    ? value.split(',').map(origin => origin.trim()).filter(Boolean)
    : ['http://127.0.0.1:5173', 'http://localhost:5173'];
}
