import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const senderUrl = 'http://127.0.0.1:4176/#/send';
async function observePeers(page: Page) {
  await page.addInitScript(() => {
    const state = window as unknown as { localPeers: RTCPeerConnection[] };
    state.localPeers = [];
    const Native = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends Native {
      constructor(config?: RTCConfiguration) {
        super(config);
        state.localPeers.push(this);
      }
    };
  });
}

test('one local QR pairs automatically and offers only selected files before approval, with binary integrity and FILE_ACK', async ({
  browser,
}) => {
  const senderContext = await browser.newContext({ acceptDownloads: true });
  const receiverContext = await browser.newContext({ acceptDownloads: true });
  const decoder = await browser.newPage();
  try {
    const sender = await senderContext.newPage();
    const receiver = await receiverContext.newPage();
    const requests: { url: string; body: string | null }[] = [];
    const errors: string[] = [];
    for (const page of [sender, receiver]) {
      page.setDefaultTimeout(10_000);
      await observePeers(page);
      page.on('request', (request) =>
        requests.push({ url: request.url(), body: request.postData() }),
      );
      page.on('pageerror', (error) => errors.push(error.message));
    }
    const source = Buffer.from(
      Uint8Array.from({ length: 1_050_000 }, (_, index) => (index * 37) % 251),
    );
    await sender.goto(senderUrl);
    await sender.getByLabel('Select files', { exact: true }).setInputFiles({
      name: 'local-qr.bin',
      mimeType: 'application/octet-stream',
      buffer: source,
    });
    await sender.getByRole('button', { name: 'Connect to send', exact: true }).click();
    const link = sender.getByRole('textbox', { name: 'Local pairing link', exact: true });
    await expect(link).not.toHaveValue('', { timeout: 20_000 });
    await expect(sender.locator('.qr-frame img')).toBeVisible();
    const image = await sender.locator('.qr-frame img').getAttribute('src');
    // Decode the actual generated QR at full resolution. Only the decoder test
    // page uses Vite; both transfer pages use the production helper-served app.
    await decoder.goto('/#/receive');
    const decoded = await decoder.evaluate(async (src) => {
      const scannerPath = '/node_modules/qr-scanner/qr-scanner.min.js';
      const { default: Scanner } = await import(/* @vite-ignore */ scannerPath);
      const img = new Image();
      img.src = src!;
      await img.decode();
      return (await Scanner.scanImage(img, { returnDetailedScanResult: true })).data as string;
    }, image);
    expect(decoded).toBe(await link.inputValue());
    expect(decoded.length).toBeLessThan(300);
    expect(decoded).toContain('#/receive?lan=');
    expect(new URL(decoded).hostname).not.toBe('127.0.0.1');
    await sender.screenshot({ path: 'test-results/local-pairing-sender.png', fullPage: true });
    // A later selection is deliberately outside the auto-offer authorization.
    await sender.getByRole('button', { name: 'Close dialog' }).click();
    await sender.getByLabel('Select files', { exact: true }).setInputFiles({
      name: 'later.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Send only with a later explicit action'),
    });
    await receiver.setViewportSize({ width: 390, height: 844 });
    await receiver.goto(decoded);
    expect(await receiver.evaluate(() => window.isSecureContext)).toBe(false);
    const row = receiver
      .locator('.transfer-row')
      .filter({ has: receiver.getByText('local-qr.bin', { exact: true }) });
    await expect(row.locator('.status-offered')).toBeVisible({ timeout: 30_000 });
    await expect(row.getByRole('button', { name: 'Accept', exact: true })).toBeVisible();
    await expect(row.getByRole('link', { name: 'Save file', exact: true })).toHaveCount(0);
    await expect(receiver.getByRole('textbox', { name: 'Connection answer' })).toHaveCount(0);
    await expect(receiver).toHaveURL(/#\/receive$/);
    await expect(receiver.getByText('later.txt', { exact: true })).toHaveCount(0);
    expect(await receiver.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await receiver.screenshot({
      path: 'test-results/local-pairing-receiver-mobile.png',
      fullPage: true,
    });
    await row.getByRole('button', { name: 'Accept', exact: true }).click();
    await expect(row.locator('.status-completed')).toBeVisible({ timeout: 20_000 });
    const downloading = receiver.waitForEvent('download');
    await row.getByRole('link', { name: 'Save file', exact: true }).click();
    const saved = await downloading;
    const received = await readFile((await saved.path())!);
    expect(createHash('sha256').update(received).digest('hex')).toBe(
      createHash('sha256').update(source).digest('hex'),
    );
    await sender.getByRole('link', { name: 'Active transfers', exact: true }).click();
    await expect(sender.locator('.transfer-row .status-completed')).toHaveCount(1);
    const later = sender
      .locator('.transfer-row')
      .filter({ has: sender.getByText('later.txt', { exact: true }) });
    await expect(later.locator('.status-queued')).toBeVisible();
    for (const page of [sender, receiver]) {
      const configs = await page.evaluate(() =>
        (window as unknown as { localPeers: RTCPeerConnection[] }).localPeers.map(
          (peer) => peer.getConfiguration().iceServers,
        ),
      );
      expect(configs).toEqual([[]]);
      const menu = page.getByRole('button', { name: 'Open navigation', exact: true });
      if (await menu.isVisible()) await menu.click();
      await page.getByRole('link', { name: 'Send files', exact: true }).click();
      await page
        .locator('.page-heading')
        .getByRole('button', { name: 'My device', exact: true })
        .click();
    }
    // Verify fingerprints on both HTTP and localhost without requiring subtle.
    await expect(sender.locator('.fingerprint code')).toHaveText(
      /^[a-f0-9]{4}( [a-f0-9]{4}){15} \/ [a-f0-9]{4}( [a-f0-9]{4}){15}$/,
    );
    await expect(receiver.locator('.fingerprint code')).toHaveText(
      (await sender.locator('.fingerprint code').textContent())!,
    );
    expect(await receiver.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const leaked = requests.filter(
      ({ url }) =>
        url.includes('lan=') ||
        (!url.startsWith('http://127.0.0.1:4176/') &&
          !url.startsWith(new URL(decoded).origin + '/') &&
          !/^(data:|blob:)/.test(url)),
    );
    expect(leaked).toEqual([]);
    expect(requests.every(({ body }) => body === null || body.length < 100_000)).toBe(true);
    const persisted = await receiver.evaluate(async () => {
      const values = await new Promise<unknown[]>((resolve, reject) => {
        const open = indexedDB.open('peerdrop', 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const transaction = db.transaction(['preferences', 'history'], 'readonly');
          const preferences = transaction.objectStore('preferences').getAll();
          const history = transaction.objectStore('history').getAll();
          transaction.oncomplete = () => {
            db.close();
            resolve([preferences.result, history.result]);
          };
        };
      });
      return JSON.stringify({ values, local: { ...localStorage } });
    });
    expect(persisted).not.toMatch(
      /lan=|claimToken|senderToken|receiverToken|PD1Z?\.|a=fingerprint|blob:/,
    );
    const replay = await receiverContext.newPage();
    await replay.goto(decoded);
    await expect(replay.getByRole('alert').first()).toContainText(
      /expired|cancelled|already scanned/,
    );
    expect(errors).toEqual([]);
  } finally {
    await senderContext.close();
    await receiverContext.close();
    await decoder.close();
  }
});

test('cancelling a pending QR invalidates it and a fresh QR uses a new capability', async ({
  page,
  browser,
}) => {
  await page.goto(senderUrl);
  await page.getByRole('button', { name: 'Connect a device', exact: true }).click();
  await page.getByRole('button', { name: 'Generate pairing QR', exact: true }).click();
  const link = page.getByRole('textbox', { name: 'Local pairing link', exact: true });
  await expect(link).not.toHaveValue('', { timeout: 20_000 });
  const original = await link.inputValue();
  await page.getByRole('button', { name: 'Start a fresh connection' }).click();
  const receiver = await browser.newPage();
  try {
    await receiver.goto(original);
    await expect(receiver.getByRole('alert').first()).toContainText(/expired|cancelled/);
    await page.getByRole('button', { name: 'Generate pairing QR', exact: true }).click();
    await expect(link).not.toHaveValue('', { timeout: 20_000 });
    expect(await link.inputValue()).not.toBe(original);
  } finally {
    await receiver.close();
  }
});
