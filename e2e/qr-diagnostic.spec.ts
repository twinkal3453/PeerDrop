import { expect, test } from '@playwright/test';
test('requested QR library generates decodable payloads at multiple densities', async ({
  page,
}) => {
  await page.goto('/');
  const results = await page.evaluate(async () => {
    const libraryPath = '/node_modules/code-generator-library/dist/index.mjs';
    const scannerPath = '/node_modules/qr-scanner/qr-scanner.min.js';
    const { generateQR } = await import(/* @vite-ignore */ libraryPath);
    const { default: Scanner } = await import(/* @vite-ignore */ scannerPath);
    const result = [];
    for (const length of [32, 500, 1100])
      for (const width of [320, 1024]) {
        const payload =
          'PD1Z.' +
          Array.from({ length }, (_, i) => 'abcDEFG0123456789_-'.charAt((i * 7) % 19)).join('');
        const src = await generateQR(payload, { width, margin: 4, errorCorrectionLevel: 'L' });
        const img = new Image();
        img.src = src;
        await img.decode();
        try {
          const decoded = await Scanner.scanImage(img, { returnDetailedScanResult: true });
          result.push({ length, width, ok: decoded.data === payload });
        } catch {
          result.push({ length, width, ok: false });
        }
      }
    return result;
  });
  expect(results.every((result) => result.ok)).toBe(true);
});
