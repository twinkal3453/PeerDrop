import { expect, test } from '@playwright/test';
test('production PWA precaches the app shell and lazy routes for offline use', async ({
  browser,
}) => {
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:5174/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { name: /Share a little more freely/ })).toBeVisible();
  await page.getByRole('link', { name: 'Receive files', exact: true }).click();
  await expect(page.getByRole('heading', { name: /Make a little room/ })).toBeVisible();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(page.getByRole('heading', { name: /A little more you/ })).toBeVisible();
  const cached = await page.evaluate(async () => {
    const urls = [];
    for (const name of await caches.keys())
      for (const request of await (await caches.open(name)).keys()) urls.push(request.url);
    return urls;
  });
  expect(cached.some((url) => new URL(url).pathname.endsWith('index.html'))).toBe(true);
  expect(cached.every((url) => url.startsWith('http://127.0.0.1:5174/'))).toBe(true);
  await context.close();
});
