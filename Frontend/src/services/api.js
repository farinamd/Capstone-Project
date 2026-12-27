// Akses data lewat backend Express. Server yang memeriksa role dan menghitung stok.
const TOKEN_KEY = 'patawi2.session.token';
const USER_KEY = 'patawi2.session.user';

async function send(path, { method = 'GET', body, operation } = {}) {
  const token = sessionStorage.getItem(TOKEN_KEY);
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (operation) headers['Idempotency-Key'] = operation;
  let response;
  try {
    response = await fetch(`/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new Error('Server tidak dapat dihubungi. Pastikan backend sudah berjalan.');
  }
  if (response.status === 204) return null;
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null) {
    const error = new Error(data?.error || 'Server tidak dapat dihubungi. Pastikan backend sudah berjalan.');
    error.status = response.status;
    error.field = data?.field || '';
    throw error;
  }
  return data;
}

const post = (path, body, operation) => send(path, { method: 'POST', body, operation });
const clearSession = () => { sessionStorage.removeItem(TOKEN_KEY); sessionStorage.removeItem(USER_KEY); };

export const api = {
  token: () => sessionStorage.getItem(TOKEN_KEY),
  userId: () => sessionStorage.getItem(USER_KEY),
  state: () => send('/state'),
  async login(username, password) {
    const { token, user } = await post('/auth/login', { username, password });
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(USER_KEY, user.id);
    return user;
  },
  async logout() {
    // Sesi lokal tetap dihapus walau server sedang mati atau sesinya sudah berakhir.
    try { if (sessionStorage.getItem(TOKEN_KEY)) await post('/auth/logout'); } catch { /* diabaikan */ }
    clearSession();
  },
};

// Nama dan urutan argumen mengikuti service demo lama. userId ditentukan server dari sesi.
export const service = {
  register: (input, operation) => post('/auth/register', input, operation),
  createRequest: (_userId, input, operation) => post('/requests', input, operation),
  decide: (_userId, id, approved, reason, operation) => post(`/requests/${encodeURIComponent(id)}/decision`, { approved, reason }, operation),
  confirmReceipt: (_userId, id, input, operation) => post(`/requests/${encodeURIComponent(id)}/confirm`, input, operation),
  receive: (_userId, input, operation) => post('/receipts', input, operation),
  use: (_userId, input, operation) => post('/usages', input, operation),
  adjust: (_userId, input, operation) => post('/adjustments', input, operation),
  saveMaterial: (_userId, { id, ...input }, operation) => id
    ? send(`/materials/${encodeURIComponent(id)}`, { method: 'PATCH', body: input, operation })
    : post('/materials', input, operation),
  importMaterials: (_userId, items, operation) => post('/materials/import', { items }, operation),
  saveUser: (_userId, { id, ...input }, operation) => id
    ? send(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: input, operation })
    : post('/users', input, operation),
  reviewRegistration: (_userId, id, input, operation) => post(`/users/${encodeURIComponent(id)}/review`, input, operation),
  toggleUser: (_userId, id, operation) => post(`/users/${encodeURIComponent(id)}/toggle`, {}, operation),
  async reset() {
    await post('/admin/reset-demo');
    clearSession();
  },
};
