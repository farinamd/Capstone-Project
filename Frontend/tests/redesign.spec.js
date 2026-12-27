import { test, expect } from '@playwright/test';

const dataKey='patawi2.demo.business.v3';
const login = async (page, username) => {
  await page.goto('/#/login');
  await page.getByLabel('Nama pengguna', { exact: true }).fill(username);
  await page.getByLabel('Kata sandi', { exact: true }).fill('patawi123');
  await page.getByRole('button', { name: 'Masuk', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Dashboard', exact: true })).toBeVisible();
};
const logout = async page => {
  await page.locator('#logout').click();
  await page.getByRole('button', { name: 'Ya, keluar', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Masuk', exact: true })).toBeVisible();
};
const metric = (page, label) => page.locator(`[data-metric="${label}"] .metric-value`);

test('dashboard follows decisions, partial receiving and personal usage across roles', async ({ page }) => {
  await login(page, 'owner');
  await expect(metric(page, 'Menunggu persetujuan')).toHaveText('3');
  await page.locator('.dashboard-requests .request-row').filter({ hasText: 'PB-012' }).getByRole('link', { name: 'Tinjau', exact: true }).click();
  await expect(page.locator('#approval-detail')).toContainText('PB-012');
  await page.getByRole('button', { name: 'Setujui permintaan', exact: true }).click();
  await page.getByRole('button', { name: 'Ya, setujui', exact: true }).click();
  await expect(page.locator('#toasts')).toContainText('berhasil disetujui');
  await page.goto('/#/dashboard');
  await expect(metric(page, 'Menunggu persetujuan')).toHaveText('2');
  await logout(page);

  await login(page, 'gudang');
  await expect(metric(page, 'Siap diterima')).toHaveText('2');
  await expect(metric(page, 'Diterima sebagian')).toHaveText('1');
  await expect(page.locator('.activity-section')).not.toContainText('Pemakaian');
  await page.locator('.activity-section [data-action="transaction"]').first().click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('#toasts')).not.toContainText('tidak memiliki akses');
  await page.keyboard.press('Escape');
  await page.locator('.dashboard-requests .request-row').filter({ hasText: 'PB-012' }).getByRole('link', { name: 'Terima barang', exact: true }).click();
  await expect(page.locator('#requestId')).toHaveValue('PB-012');
  await page.locator('#qty-m3').fill('1');
  await page.getByRole('button', { name: 'Simpan penerimaan', exact: true }).click();
  await expect(page.locator('#toasts')).toContainText('berhasil disimpan');
  await page.goto('/#/dashboard');
  await expect(metric(page, 'Siap diterima')).toHaveText('1');
  await expect(metric(page, 'Diterima sebagian')).toHaveText('2');
  await expect(metric(page, 'Penerimaan hari ini')).toHaveText('1');
  await logout(page);

  await login(page, 'produksi');
  await expect(metric(page, 'Permintaan menunggu')).toHaveText('1');
  await expect(metric(page, 'Pemakaian hari ini')).toHaveText('2');
  await expect(page.locator('.dashboard-requests')).not.toContainText('PB-013');
  await page.getByRole('link', { name: 'Catat pemakaian', exact: true }).click();
  await page.locator('#materialId').selectOption('m6');
  await page.locator('#qty').fill('1');
  await page.getByRole('button', { name: 'Simpan pemakaian', exact: true }).click();
  await expect(page.locator('#toasts')).toContainText('berhasil disimpan');
  await page.goto('/#/dashboard');
  await expect(metric(page, 'Pemakaian hari ini')).toHaveText('3');
  await page.locator('.activity-section [data-action="transaction"]').first().click();
  await expect(page.getByRole('dialog')).toContainText('Pemakaian');
});

test('all role dashboards handle empty inventory and empty queues', async ({ page }) => {
  await login(page, 'owner');
  await page.evaluate(key => {
    const data = JSON.parse(localStorage.getItem(key));
    for (const field of ['materials', 'requests', 'receipts', 'usages', 'adjustments', 'ledger']) data[field] = [];
    localStorage.setItem(key, JSON.stringify(data));
  }, dataKey);
  for (const username of ['owner', 'gudang', 'produksi']) {
    if (username === 'owner') await page.reload();
    else await login(page, username);
    await expect(page.locator('.metric-value')).toHaveText(['0', '0', '0', '0']);
    await expect(page.locator('.attention-clear')).toBeVisible();
    await expect(page.locator('.stock-overview')).toContainText('Semua bahan memenuhi batas minimum.');
    await expect(page.locator('.operations-rail .empty')).toBeVisible();
    await expect(page.locator('.activity-section .empty')).toBeVisible();
    await expect(page.locator('#page')).not.toContainText(/NaN|undefined/);
    await logout(page);
  }
});

test('role pages fit small phones, tablets and desktops with accessible navigation', async ({ page }) => {
  test.setTimeout(120000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  const roles = [
    ['owner', ['dashboard','materials','requests','approvals','receipts','usages','adjustments','history','reports','accounts']],
    ['gudang', ['dashboard','materials','requests','receipts','adjustments','history']],
    ['produksi', ['dashboard','materials','requests','usages']],
  ];
  await page.goto('/');
  await page.setViewportSize({ width: 320, height: 812 });
  await expect(page.getByRole('button', { name: 'Masuk', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'artifacts/redesign/login-mobile.png', fullPage: true });
  for (const [username, routes] of roles) {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await login(page, username);
    // A skip link must focus content without changing the hash route.
    await page.keyboard.press('Tab');
    await page.locator('.skip-link').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
    await expect(page).toHaveURL(/#\/dashboard$/);
    for (const width of [1440, 1024, 768, 390, 320]) {
      await page.setViewportSize({ width, height: width < 768 ? 844 : 1000 });
      for (const route of routes) {
        await page.goto(`/#/${route}`);
        await expect(page.locator('#page')).toBeVisible();
        const bounds = await page.evaluate(() => ({ viewport: innerWidth, page: document.documentElement.scrollWidth }));
        expect(bounds.page, `${username}/${route} at ${width}px`).toBeLessThanOrEqual(bounds.viewport);
        if (route === 'dashboard' && [1440, 768, 390].includes(width)) {
          await page.screenshot({ path: `artifacts/redesign/dashboard-${username}-${width}.png`, fullPage: true });
        }
        if (route === 'dashboard' && width <= 390) {
          const stockTable = page.locator('.stock-overview .table-scroll');
          expect(await stockTable.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
          await expect(page.locator('.stock-overview .mobile-stock-info .badge').first()).toBeVisible();
        }
        if (username === 'gudang' && route === 'receipts' && width <= 390) {
          const receiptTable = page.locator('#receipt-items .table-scroll');
          expect(await receiptTable.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
          await page.screenshot({ path: `artifacts/redesign/receiving-${width}.png`, fullPage: true });
        }
        if (username === 'owner' && width === 1440 && ['history','adjustments','accounts'].includes(route)) {
          await page.screenshot({ path: `artifacts/redesign/${route}-desktop.png`, fullPage: true });
        }
        if (username === 'gudang' && route === 'adjustments' && width === 1440) {
          await page.locator('#physical').fill('12');
          await page.locator('#note').fill('Penghitungan fisik gudang');
          await page.screenshot({ path: 'artifacts/redesign/adjustment-form-desktop.png', fullPage: true });
        }
      }
    }
    await page.goto('/#/materials');
    await page.locator('.menu-toggle').click();
    await expect(page.locator('.sidebar')).toBeInViewport();
    await page.keyboard.press('Escape');
    await expect(page.locator('.menu-toggle')).toHaveAttribute('aria-expanded', 'false');
    await page.locator('#material-results .material-name').first().click();
    await expect(page.getByRole('dialog')).toBeInViewport();
    const dialogBounds = await page.getByRole('dialog').boundingBox();
    expect(dialogBounds.x).toBeGreaterThanOrEqual(0);
    expect(dialogBounds.x + dialogBounds.width).toBeLessThanOrEqual(320);
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await logout(page);
  }
  expect(errors).toEqual([]);
});
