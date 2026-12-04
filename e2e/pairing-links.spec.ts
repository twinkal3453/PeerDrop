import { expect, test, type Page } from '@playwright/test';
import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

async function observePeers(page: Page) {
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

test('QR links open the receiver and return an answer to the original sender tab without a backend', async ({
  browser,
}) => {
  const senderContext = await browser.newContext({ acceptDownloads: true });
  const receiverContext = await browser.newContext({ acceptDownloads: true });
  try {
    const sender = await senderContext.newPage();
    const receiver = await receiverContext.newPage();
    const answerTab = await senderContext.newPage();
    const requests: string[] = [];
    for (const page of [sender, receiver, answerTab]) {
      await observePeers(page);
      page.on('request', (request) => requests.push(request.url()));
    }
    const source = Buffer.from(Uint8Array.from({ length: 1_050_000 }, (_, index) => index % 251));
    await sender.goto('/#/send');
    await sender.getByLabel('Select files', { exact: true }).setInputFiles({
      name: 'qr-link-test.bin',
      mimeType: 'application/octet-stream',
      buffer: source,
    });
    await sender.getByRole('button', { name: 'Connect a device', exact: true }).click();
    await sender.getByRole('button', { name: 'Generate connection offer' }).click();
    const linkField = sender.getByRole('textbox', { name: 'Pairing link', exact: true });
    await expect(linkField).not.toHaveValue('', { timeout: 20_000 });
    await expect(sender.locator('.qr-frame img')).toBeVisible();
    const offerLink = await sender.evaluate(async () => {
      const scannerPath = '/node_modules/qr-scanner/qr-scanner.min.js';
      const { default: Scanner } = await import(/* @vite-ignore */ scannerPath);
      const img = new Image();
      img.src = document.querySelector<HTMLImageElement>('.qr-frame img')!.src;
      await img.decode();
      return (await Scanner.scanImage(img, { returnDetailedScanResult: true })).data as string;
    });
    expect(offerLink).toBe(await linkField.inputValue());
    expect(offerLink).toContain('#/receive?connect=');
    const rawOffer = await sender
      .getByRole('textbox', { name: 'Connection offer', exact: true })
      .inputValue();
    await sender.screenshot({
      path: 'test-results/pairing-link-sender.png',
      fullPage: true,
      animations: 'disabled',
    });

    await receiver.setViewportSize({ width: 390, height: 844 });
    await receiver.bringToFront();
    await receiver.goto(offerLink);
    await expect(
      receiver.getByRole('button', { name: 'Accept offer and create answer' }),
    ).toBeEnabled();
    await expect(receiver.getByRole('textbox', { name: 'Paste offer' })).toHaveValue(rawOffer);
    await expect(receiver).toHaveURL(/#\/receive$/);
    await expect(receiver.getByRole('dialog')).toBeFocused();
    expect(
      await receiver.evaluate(
        () => (window as unknown as { testPeers: RTCPeerConnection[] }).testPeers.length,
      ),
    ).toBe(0);
    expect(await receiver.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await receiver.screenshot({
      path: 'test-results/pairing-link-receiver-mobile.png',
      fullPage: true,
      animations: 'disabled',
    });
    await receiver.getByRole('button', { name: 'Accept offer and create answer' }).click();
    const answerField = receiver.getByRole('textbox', { name: 'Connection answer', exact: true });
    await expect(answerField).not.toHaveValue('', { timeout: 20_000 });
    const rawAnswer = await answerField.inputValue();
    const answerLink = await receiver
      .getByRole('textbox', { name: 'Pairing link', exact: true })
      .inputValue();

    await answerTab.goto(answerLink);
    await expect(
      answerTab.getByRole('status').filter({ hasText: 'Answer sent to your original sender tab' }),
    ).toBeVisible();
    await expect(answerTab).toHaveURL(/#\/send$/);
    await expect(sender.getByRole('textbox', { name: 'Paste answer' })).toHaveValue(rawAnswer);
    await expect(sender.getByRole('heading', { name: 'You’re connected.' })).toHaveCount(0);
    expect(
      await answerTab.evaluate(
        () => (window as unknown as { testPeers: RTCPeerConnection[] }).testPeers.length,
      ),
    ).toBe(0);
    await sender.getByRole('button', { name: 'Connect device', exact: true }).click();
    for (const page of [sender, receiver])
      await expect(page.getByRole('heading', { name: 'You’re connected.' })).toBeVisible({
        timeout: 30_000,
      });
    await expect(sender.locator('.fingerprint code')).toHaveText(/^[a-f0-9]{4}( [a-f0-9]{4}){5}$/);
    await expect(receiver.locator('.fingerprint code')).toHaveText(
      (await sender.locator('.fingerprint code').textContent())!,
    );
    for (const page of [sender, receiver])
      await page.getByRole('button', { name: 'Let’s share files' }).click();

    await sender.getByRole('button', { name: 'Start transfer', exact: true }).click();
    const row = receiver
      .locator('.transfer-row')
      .filter({ has: receiver.getByText('qr-link-test.bin', { exact: true }) });
    await row.getByRole('button', { name: 'Accept', exact: true }).click();
    await expect(row.locator('.status-completed')).toBeVisible({ timeout: 20_000 });
    const download = receiver.waitForEvent('download');
    await row.getByRole('link', { name: 'Save file', exact: true }).click();
    const saved = await download;
    const bytes = await readFile((await saved.path())!);
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(
      createHash('sha256').update(source).digest('hex'),
    );
    await sender.getByRole('link', { name: 'Active transfers', exact: true }).click();
    await expect(sender.locator('.transfer-row .status-completed')).toHaveCount(1);
    expect(requests.some((url) => url.includes('connect='))).toBe(false);
    expect(
      requests.filter(
        (url) => !url.startsWith('http://127.0.0.1:5173/') && !/^(data:|blob:)/.test(url),
      ),
    ).toEqual([]);
    const stored = await receiver.evaluate(async () => {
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
          transaction.onerror = () => {
            db.close();
            reject(transaction.error);
          };
        };
      });
      return JSON.stringify({ values, local: { ...localStorage } });
    });
    expect(stored).not.toContain(rawOffer);
    expect(stored).not.toContain(rawAnswer);
    expect(stored).not.toContain('pairingInvitation');
  } finally {
    await senderContext.close();
    await receiverContext.close();
  }
});

test('an Internet offer link requires explicit mode approval and does not start ICE on page load', async ({
  page,
  baseURL,
}) => {
  await observePeers(page);
  const raw =
    'PD1.' +
    Buffer.from(
      JSON.stringify({
        v: 1,
        type: 'offer',
        mode: 'internet',
        name: 'Internet sender',
        session: randomUUID(),
        created: Date.now(),
        sdp: 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 12:34\r\n',
      }),
    ).toString('base64url');
  const url = new URL(baseURL!);
  url.hash = `/receive?connect=${raw}`;
  await page.goto(url.href);
  await expect(page.getByRole('button', { name: 'Accept offer and create answer' })).toBeDisabled();
  await expect(page.getByRole('status', { name: 'Pairing invitation' })).toContainText(
    'Internet pairing contacts Google STUN',
  );
  expect(
    await page.evaluate(
      () => (window as unknown as { testPeers: RTCPeerConnection[] }).testPeers.length,
    ),
  ).toBe(0);
  await page.getByRole('button', { name: 'Use Internet for this invitation' }).click();
  await expect(page.getByRole('button', { name: 'Accept offer and create answer' })).toBeEnabled();
  expect(
    await page.evaluate(
      () => (window as unknown as { testPeers: RTCPeerConnection[] }).testPeers.length,
    ),
  ).toBe(0);
  await expect(page).toHaveURL(/#\/receive$/);
});
