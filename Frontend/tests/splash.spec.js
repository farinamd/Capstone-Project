import { test, expect } from '@playwright/test';

test('splash logo tampil sekali per sesi tanpa menunda aplikasi', async ({ page }) => {
  const started = Date.now();
  await page.goto('/#/login');
  const splash = page.locator('#splash');

  await expect(splash).toHaveAttribute('aria-hidden', 'true');
  await expect(splash.locator('img')).toHaveAttribute('alt', '');
  await expect(splash.locator('img')).toHaveCount(1);
  await expect(page.getByRole('heading', { name: 'Masuk', exact: true })).toBeVisible();
  expect(await splash.locator('img').evaluate(image => getComputedStyle(image).animationDuration)).toBe('2s');
  expect(await page.evaluate(() => sessionStorage.getItem('patawi2.splash.seen'))).toBe('1');
  await expect(splash).toHaveCount(0, { timeout: 4000 });
  expect(Date.now() - started).toBeGreaterThanOrEqual(2800);

  await page.reload();
  await expect(page.locator('#splash')).toHaveCount(0);
});

test('splash menghormati preferensi reduced motion', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.goto('/#/login');

  const motion = await page.locator('#splash img').evaluate(image => {
    const style = getComputedStyle(image);
    return { animationName: style.animationName, animationDuration: style.animationDuration, transform: style.transform };
  });
  expect(motion.animationName).toBe('splash-logo-fade');
  expect(motion.animationDuration).toBe('0.15s');
  expect(motion.transform).toBe('none');

  await expect(page.locator('#splash')).toHaveCount(0, { timeout: 1500 });
  await context.close();
});
