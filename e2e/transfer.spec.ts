import { test, expect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
async function pair(sender: Page, receiver: Page, answerTimeout = 20_000) {
  for (const page of [sender, receiver]) {
    await page.addInitScript(() => {
      const observed = window as unknown as { testPeers: RTCPeerConnection[] };
      observed.testPeers = [];
      const NativePeer = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends NativePeer {
        constructor(configuration?: RTCConfiguration) {
          super(configuration);
          observed.testPeers.push(this);
        }
      };
    });
  }
  await sender.goto('/#/send');
  await receiver.goto('/#/receive');
  await sender.getByRole('button', { name: 'Connect a device', exact: true }).click();
  await sender.getByRole('button', { name: 'Generate connection offer' }).click();
  const offer = sender.getByRole('textbox', { name: 'Connection offer', exact: true });
  await expect(offer).not.toHaveValue('', { timeout: 20_000 });
  await receiver.getByRole('button', { name: 'Pair with sender' }).click();
  await receiver
    .getByRole('textbox', { name: 'Paste offer', exact: true })
    .fill(await offer.inputValue());
  await receiver.getByRole('button', { name: 'Create answer', exact: true }).click();
  const answer = receiver.getByRole('textbox', { name: 'Connection answer', exact: true });
  await expect(answer).not.toHaveValue('', { timeout: answerTimeout });
  await sender
    .getByRole('textbox', { name: 'Paste answer', exact: true })
    .fill(await answer.inputValue());
  await sender.getByRole('button', { name: 'Connect device', exact: true }).click();
  try {
    await expect(sender.getByRole('heading', { name: 'You’re connected.' })).toBeVisible({
      timeout: 45_000,
    });
  } catch (error) {
    for (const [side, page] of [
      ['sender', sender],
      ['receiver', receiver],
    ] as const) {
      const diagnostic = await page.evaluate(async () => {
        const observed = window as unknown as { testPeers: RTCPeerConnection[] };
        return Promise.all(
          observed.testPeers.map(async (pc) => {
            const pairs: unknown[] = [];
            (await pc.getStats()).forEach((stat) => {
              if (stat.type === 'candidate-pair')
                pairs.push({
                  state: stat.state,
                  nominated: stat.nominated,
                  requestsSent: stat.requestsSent,
                  responsesReceived: stat.responsesReceived,
                  bytesSent: stat.bytesSent,
                  bytesReceived: stat.bytesReceived,
                });
            });
            return {
              connection: pc.connectionState,
              ice: pc.iceConnectionState,
              gathering: pc.iceGatheringState,
              signaling: pc.signalingState,
              dtls: pc.sctp?.transport.state,
              pairs,
            };
          }),
        );
      });
      console.log(side, JSON.stringify(diagnostic));
    }
    throw error;
  }
  await expect(receiver.getByRole('heading', { name: 'You’re connected.' })).toBeVisible({
    timeout: 20_000,
  });
  await expect(sender.locator('.fingerprint code')).toHaveText(/^[a-f0-9]{4}( [a-f0-9]{4}){5}$/);
  const fingerprint = await sender.locator('.fingerprint code').textContent();
  await expect(receiver.locator('.fingerprint code')).toHaveText(fingerprint!);
  await sender.getByRole('button', { name: 'Let’s share files' }).click();
  await receiver.getByRole('button', { name: 'Let’s share files' }).click();
}
test('answer generation survives ICE completion reported after the old 15-second cutoff', async ({
  browser,
}) => {
  const senderContext = await browser.newContext();
  const receiverContext = await browser.newContext();
  try {
    const sender = await senderContext.newPage();
    const receiver = await receiverContext.newPage();
    await receiver.addInitScript(() => {
      const NativePeer = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends NativePeer {
        private delayedAnswer = false;
        get iceGatheringState() {
          return this.delayedAnswer ? 'gathering' : super.iceGatheringState;
        }
        async setLocalDescription(description?: RTCLocalSessionDescriptionInit) {
          this.delayedAnswer = description?.type === 'answer';
          await super.setLocalDescription(description);
          if (this.delayedAnswer)
            setTimeout(() => {
              this.delayedAnswer = false;
              this.dispatchEvent(new Event('icegatheringstatechange'));
            }, 20_000);
        }
      };
    });
    // Native local-mode candidates and DataChannel; only the gathering-complete signal is delayed.
    await pair(sender, receiver, 35_000);
    await expect(receiver.getByRole('alert')).toHaveCount(0);
  } finally {
    await senderContext.close();
    await receiverContext.close();
  }
});

test('actual binary, multiple and empty files transfer between independent browser contexts', async ({
  browser,
}) => {
  const contextA = await browser.newContext({ acceptDownloads: true });
  const contextB = await browser.newContext({ acceptDownloads: true });
  const sender = await contextA.newPage(),
    receiver = await contextB.newPage();
  const external: string[] = [];
  for (const page of [sender, receiver])
    page.on('request', (request) => {
      if (!request.url().startsWith('http://127.0.0.1:5173') && !request.url().startsWith('data:'))
        external.push(request.url());
    });
  await pair(sender, receiver);
  const files = [
    {
      name: 'binary-test.bin',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from(Uint8Array.from({ length: 3_300_000 }, (_, i) => i % 251)),
    },
    { name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) },
    {
      name: 'hello.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Hello from PeerDrop! नमस्ते 👋'),
    },
  ];
  await sender.getByLabel('Select files', { exact: true }).setInputFiles(files);
  await sender.getByRole('button', { name: 'Start transfer', exact: true }).click();
  for (const file of files) {
    const row = receiver
      .locator('.transfer-row')
      .filter({ has: receiver.getByText(file.name, { exact: true }) });
    await expect(row.getByRole('button', { name: 'Accept', exact: true })).toBeVisible({
      timeout: 15_000,
    });
    await row.getByRole('button', { name: 'Accept', exact: true }).click();
    await expect(row.locator('.status-completed')).toBeVisible({ timeout: 20_000 });
    const download = receiver.waitForEvent('download');
    await row.getByRole('link', { name: 'Save file', exact: true }).click();
    const saved = await download;
    const path = await saved.path();
    const received = await readFile(path!);
    expect(createHash('sha256').update(received).digest('hex')).toBe(
      createHash('sha256').update(file.buffer).digest('hex'),
    );
  }
  await sender.getByRole('link', { name: 'Active transfers', exact: true }).click();
  await expect(sender.locator('.status-completed')).toHaveCount(3);
  expect(external).toEqual([]);
  // The same connection supports transfers in the opposite direction.
  await receiver.getByRole('link', { name: 'Send files', exact: true }).click();
  await receiver.getByLabel('Select files', { exact: true }).setInputFiles({
    name: 'reply.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Back to you'),
  });
  await receiver.getByRole('button', { name: 'Start transfer', exact: true }).click();
  const reply = sender
    .locator('.transfer-row')
    .filter({ has: sender.getByText('reply.txt', { exact: true }) });
  await reply.getByRole('button', { name: 'Accept', exact: true }).click();
  await expect(reply.locator('.status-completed')).toBeVisible();
  await sender.getByRole('link', { name: 'Transfer history', exact: true }).click();
  await expect(
    sender.getByRole('cell').filter({ has: sender.getByText('binary-test.bin', { exact: true }) }),
  ).toBeVisible();
  await sender.reload();
  await expect(sender.getByText('binary-test.bin', { exact: true })).toBeVisible();
  await contextA.close();
  await contextB.close();
});
test('decline, cancellation and invalid payload recovery', async ({ browser }) => {
  const a = await browser.newContext(),
    b = await browser.newContext();
  const sender = await a.newPage(),
    receiver = await b.newPage();
  await pair(sender, receiver);
  await sender.getByLabel('Select files', { exact: true }).setInputFiles({
    name: 'decline.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('decline me'),
  });
  await sender.getByRole('button', { name: 'Start transfer', exact: true }).click();
  await receiver.getByRole('button', { name: 'Decline', exact: true }).click();
  await sender.getByRole('link', { name: 'Active transfers', exact: true }).click();
  await expect(sender.locator('.status-rejected')).toBeVisible();
  await sender.getByRole('link', { name: 'Send files', exact: true }).click();
  await sender
    .getByLabel('Select files', { exact: true })
    .setInputFiles({ name: 'cancel.txt', mimeType: 'text/plain', buffer: Buffer.alloc(100_000) });
  await sender.getByRole('button', { name: 'Start transfer', exact: true }).click();
  const pending = receiver
    .locator('.transfer-row')
    .filter({ has: receiver.getByText('cancel.txt', { exact: true }) });
  await expect(pending.getByRole('button', { name: 'Accept', exact: true })).toBeVisible();
  await sender.getByRole('link', { name: 'Active transfers', exact: true }).click();
  await sender.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(pending.locator('.status-cancelled')).toBeVisible();
  await a.close();
  await b.close();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto('/#/receive');
  await page.getByRole('button', { name: 'Pair with sender' }).click();
  await page.getByRole('textbox', { name: 'Paste offer', exact: true }).fill('not-a-valid-payload');
  await page.getByRole('button', { name: 'Create answer', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Invalid connection payload');
  await context.close();
});
test('responsive layouts, local theme preference and QR generation', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /Share a little more freely/ })).toBeVisible();
  await page.screenshot({ path: 'test-results/dashboard-desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Connect a device', exact: true }).click();
  await page.getByRole('button', { name: 'Generate connection offer' }).click();
  await expect(
    page.getByRole('img', { name: 'Scan this PeerDrop connection payload' }),
  ).toBeVisible({ timeout: 20_000 });
  const generated = await page
    .getByRole('textbox', { name: 'Connection offer', exact: true })
    .inputValue();
  const scanned = await page.evaluate(async () => {
    const scannerPath = '/node_modules/qr-scanner/qr-scanner.min.js';
    const { default: Scanner } = await import(/* @vite-ignore */ scannerPath);
    const image = new Image();
    image.src = (document.querySelector('.qr-frame img') as HTMLImageElement).src;
    await image.decode();
    const result = await Scanner.scanImage(image, { returnDetailedScanResult: true });
    return result.data as string;
  });
  expect(scanned).toBe(
    await page.getByRole('textbox', { name: 'Pairing link', exact: true }).inputValue(),
  );
  const route = new URL(scanned).hash.slice(1);
  expect(new URLSearchParams(route.slice(route.indexOf('?') + 1)).get('connect')).toBe(generated);
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/dashboard-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Dark', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  expect(errors).toEqual([]);
});
test('real file writer streams, receiver credit and cancellation during transfer', async ({
  browser,
}) => {
  const a = await browser.newContext(),
    b = await browser.newContext();
  const sender = await a.newPage(),
    receiver = await b.newPage();
  await pair(sender, receiver);
  await receiver.evaluate(() => {
    // Use a real OPFS file writer while avoiding an interactive native picker in CI.
    window.showSaveFilePicker = async () => ({
      createWritable: async () => {
        const root = await navigator.storage.getDirectory();
        const handle = await root.getFileHandle('streamed.bin', { create: true });
        const writer = await handle.createWritable();
        return {
          write: async (data: BufferSource) => {
            await new Promise((resolve) => setTimeout(resolve, 10));
            await writer.write(data);
          },
          close: () => writer.close(),
          abort: () => writer.abort(),
        };
      },
    });
  });
  const buffer = Buffer.from(Uint8Array.from({ length: 3_300_000 }, (_, i) => i % 239));
  await sender
    .getByLabel('Select files', { exact: true })
    .setInputFiles({ name: 'streamed.bin', mimeType: 'application/octet-stream', buffer });
  await sender.getByRole('button', { name: 'Start transfer', exact: true }).click();
  await receiver.getByRole('button', { name: 'Save directly to disk', exact: true }).click();
  const row = receiver
    .locator('.transfer-row')
    .filter({ has: receiver.getByText('streamed.bin', { exact: true }) });
  await expect(row.locator('.status-completed')).toBeVisible({ timeout: 30_000 });
  const hash = await receiver.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const handle = await root.getFileHandle('streamed.bin');
    const file = await handle.getFile();
    const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
    return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
  });
  expect(hash).toBe(createHash('sha256').update(buffer).digest('hex'));
  await sender.getByLabel('Select files', { exact: true }).setInputFiles({
    name: 'interrupt.bin',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(8_000_000),
  });
  await sender.getByRole('button', { name: 'Start transfer', exact: true }).click();
  const pending = receiver
    .locator('.transfer-row')
    .filter({ has: receiver.getByText('interrupt.bin', { exact: true }) });
  await pending.getByRole('button', { name: 'Save directly to disk', exact: true }).click();
  await expect
    .poll(async () => Number(await pending.getByRole('progressbar').getAttribute('aria-valuenow')))
    .toBeGreaterThan(0);
  await sender.getByRole('link', { name: 'Active transfers', exact: true }).click();
  await sender.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(pending.locator('.status-cancelled')).toBeVisible({ timeout: 15_000 });
  await expect(sender.locator('.connection-error-banner')).toHaveCount(0);
  await expect(receiver.locator('.connection-error-banner')).toHaveCount(0);
  await a.close();
  await b.close();
});
