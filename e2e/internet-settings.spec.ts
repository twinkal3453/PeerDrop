import { expect, test } from '@playwright/test';

test('Internet defaults to Google STUN and restores it after custom credentials are cleared on reload', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/#/settings');
  await page.getByRole('button', { name: /^Internet/ }).click();
  await expect(page.getByRole('status', { name: 'Internet server configuration' })).toContainText(
    'Default Google STUN is ready',
  );
  const urls = page.getByLabel('Server URLs (one per line)');
  await expect(urls).toHaveValue('stun:stun.l.google.com:19302');
  await expect(page.getByLabel('TURN username')).toHaveValue('');
  await expect(page.getByLabel('TURN password')).toHaveValue('');
  await page.getByRole('link', { name: 'Send files', exact: true }).click();
  await page.getByRole('button', { name: 'Connect a device', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Generate connection offer' })).toBeEnabled();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Clear session servers' }).click();
  await page.getByRole('link', { name: 'Send files', exact: true }).click();
  await page.getByRole('button', { name: 'Connect a device', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Generate connection offer' })).toBeDisabled();
  await page.getByRole('link', { name: 'Configure Internet connection' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Use default Google STUN' }).click();
  await expect(urls).toHaveValue('stun:stun.l.google.com:19302');
  await urls.fill('turns:example.org:5349?transport=tcp');
  await page.getByRole('button', { name: 'Apply for this session', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('TURN requires the username and password');
  await page.getByLabel('TURN username').fill('test-user');
  await page.getByLabel('TURN password').fill('test-password');
  await page.getByRole('button', { name: 'Apply for this session', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Internet server configuration' })).toContainText(
    'TURN configuration applied',
  );
  await page.getByRole('link', { name: 'Send files', exact: true }).click();
  await page.getByRole('button', { name: 'Connect a device', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Generate connection offer' })).toBeEnabled();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await expect(urls).toHaveValue('turns:example.org:5349?transport=tcp');
  await expect(page.getByLabel('TURN username')).toHaveValue('test-user');
  await expect(page.getByLabel('TURN password')).toHaveValue('test-password');
  const persisted = await page.evaluate(async () => {
    const records = await new Promise<unknown[]>((resolve, reject) => {
      const open = indexedDB.open('peerdrop', 1);
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const transaction = db.transaction('preferences', 'readonly');
        const request = transaction.objectStore('preferences').getAll();
        transaction.oncomplete = () => {
          db.close();
          resolve(request.result);
        };
        transaction.onerror = () => {
          db.close();
          reject(transaction.error);
        };
      };
    });
    return JSON.stringify({ records, local: { ...localStorage } });
  });
  expect(persisted).not.toContain('test-user');
  expect(persisted).not.toContain('test-password');
  expect(persisted).not.toContain('example.org');
  await page.screenshot({
    path: 'test-results/internet-settings-desktop.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByLabel('TURN password')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({
    path: 'test-results/internet-settings-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.reload();
  await expect(page.getByRole('button', { name: /^Internet/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByRole('status', { name: 'Internet server configuration' })).toContainText(
    'Default Google STUN is ready',
  );
  await expect(urls).toHaveValue('stun:stun.l.google.com:19302');
  await expect(page.getByLabel('TURN username')).toHaveValue('');
  await expect(page.getByLabel('TURN password')).toHaveValue('');
  expect(errors).toEqual([]);
});
