export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export function relativeDate(offset) {
  const d = new Date(`${today()}T12:00:00`);
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const monthStart = () => `${today().slice(0, 7)}-01`;
export const formatDate = (value, long = false) => value ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: long ? 'long' : 'short', year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T12:00:00`)) : '—';
export const fullDate = () => new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
export const number = value => new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 }).format(Number(value));
export const round = value => Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;
export const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const quantity = (value, unit) => `${number(value)} ${escape(unit)}`;
export const inPeriod = (date, from, to) => (!from || date >= from) && (!to || date <= to);
export const initials = name => name.split(' ').slice(0, 2).map(p => p[0]).join('').toUpperCase();
export const token = () => crypto.randomUUID();
export const stockStatus = (stock, min) => stock === 0 ? 'Habis' : stock < min ? 'Menipis' : 'Aman';
export const roleName = role => ({ owner: 'Superadmin', admin: 'Admin Gudang', staff: 'Staf Produksi' })[role] || role;
export const STATUSES = ['Diajukan', 'Disetujui', 'Ditolak', 'Diterima Sebagian', 'Diterima Lengkap', 'Diterima'];
export function csvContent(headers, rows) {
  const cell = v => {
    let text = String(v ?? '');
    if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  return '\uFEFF' + [headers, ...rows].map(row => row.map(cell).join(';')).join('\r\n');
}
export function downloadCsv(name, headers, rows) {
  const url = URL.createObjectURL(new Blob([csvContent(headers, rows)], { type: 'text/csv;charset=utf-8;' }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
