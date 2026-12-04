import { expect, test } from '@playwright/test';
test('local-only settings survive legacy Internet preferences and contain no external ICE controls', async ({
  page,
}) => {
  await page.goto('/#/settings');
  await expect(page.getByText('Same-network sharing only.', { exact: false })).toBeVisible();
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open('peerdrop', 1);
      open.onsuccess = () => {
        const db = open.result;
        const transaction = db.transaction('preferences', 'readwrite');
        transaction
          .objectStore('preferences')
          .put({ mode: 'internet', deviceName: 'Legacy device' }, 'settings');
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
      };
      open.onerror = () => reject(open.error);
    });
  });
  await page.reload();
  await expect(page.getByLabel('Device name')).toHaveValue('Legacy device');
  await expect(page.locator('.mode-pill')).toContainText('Local network');
  await expect(page.getByRole('button', { name: /^Internet/ })).toHaveCount(0);
  await expect(page.getByLabel('TURN password')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
