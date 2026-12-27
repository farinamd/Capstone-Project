import { api } from './api.js';
export const auth = {
  signedIn() { return Boolean(api.token()); },
  login: (username, password) => api.login(username, password),
  logout: () => api.logout(),
};
export const access = {
  dashboard: ['owner', 'admin', 'staff'], materials: ['owner', 'admin', 'staff'],
  requests: ['owner', 'admin', 'staff'], approvals: ['admin'], outletReceipts: ['staff'], receipts: ['owner', 'admin'],
  usages: ['owner', 'staff'], adjustments: ['owner', 'admin'], history: ['owner', 'admin'],
  reports: ['owner', 'admin'], accounts: ['owner'],
};
export const canVisit = (user, route) => Boolean(user && (!user.registration || user.registration.status === 'approved') && access[route]?.includes(user.role));
