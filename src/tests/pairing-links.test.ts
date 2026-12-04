// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { LIMITS } from '../config/constants';
import {
  decodePayload,
  encodePayload,
  type ConnectionPayload,
} from '../services/webrtc/signaling.service';
import {
  createPairingLink,
  MAX_PAIRING_INPUT_LENGTH,
  pairingQrValue,
  unwrapPairingInput,
} from '../services/webrtc/pairing-links.service';

const payload = (type: ConnectionPayload['type'] = 'offer'): ConnectionPayload => ({
  v: 1,
  type,
  sdp: 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 12:34\r\n',
  name: 'My laptop',
  session: crypto.randomUUID(),
  created: Date.now(),
  mode: 'local',
});

it.each(['offer', 'answer'] as const)(
  'round-trips a complete %s through a hash link without a lookup',
  async (type) => {
    const value = payload(type);
    const raw = await encodePayload(value);
    const link = createPairingLink(
      raw,
      type,
      'https://example.org/apps/peerdrop/index.html?auth=private#/settings',
    );
    const url = new URL(link);
    expect(url.pathname).toBe('/apps/peerdrop/index.html');
    expect(url.search).toBe('');
    expect(url.hash.startsWith(type === 'offer' ? '#/receive?connect=' : '#/send?connect=')).toBe(
      true,
    );
    expect(link).not.toContain('private');
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    expect(await decodePayload(link)).toEqual(value);
    expect(fetchSpy).not.toHaveBeenCalled();
  },
);

it('keeps raw payloads and HTTPS links from another app origin importable without navigating there', async () => {
  const value = payload();
  const raw = await encodePayload(value);
  expect(await decodePayload(`  ${raw}\n`)).toEqual(value);
  expect(await decodePayload(createPairingLink(raw, 'offer', 'https://another.example/'))).toEqual(
    value,
  );
});

it.each([
  'https://example.org/#/receive',
  'https://example.org/#/receive?connect=PD1.A&connect=PD1.B',
  'https://example.org/#/receive?connect=PD1.A&lookup=room',
  'https://user:password@example.org/#/receive?connect=PD1.A',
  'https://example.org/?connect=PD1.A',
  'https://example.org/#/settings?connect=PD1.A',
  'https://example.org/#/receive?connect=https%3A%2F%2Fevil.example',
  'javascript:alert(1)',
])('rejects malformed, lookup-only, or unsafe invitation input %s', async (input) => {
  await expect(decodePayload(input)).rejects.toThrow();
});

it('rejects an answer wrapped as an offer link', async () => {
  const raw = await encodePayload(payload('answer'));
  const mismatched = createPairingLink(raw, 'offer', 'https://example.org/');
  await expect(decodePayload(mismatched)).rejects.toThrow('does not match');
});

it('retains payload expiry and mode validation for links', async () => {
  const raw = await encodePayload(payload());
  const decoded = await decodePayload(raw);
  const expired =
    'PD1.' +
    Buffer.from(JSON.stringify({ ...decoded, created: Date.now() - 31 * 60_000 })).toString(
      'base64url',
    );
  await expect(
    decodePayload(createPairingLink(expired, 'offer', 'https://example.org/')),
  ).rejects.toThrow('expired');
  const wrongMode =
    'PD1.' + Buffer.from(JSON.stringify({ ...decoded, mode: 'unknown' })).toString('base64url');
  await expect(
    decodePayload(createPairingLink(wrongMode, 'offer', 'https://example.org/')),
  ).rejects.toThrow();
});

it('bounds both the link wrapper and extracted payload', async () => {
  expect(() => unwrapPairingInput('a'.repeat(MAX_PAIRING_INPUT_LENGTH + 1))).toThrow('too large');
  const oversized = 'PD1.' + 'A'.repeat(LIMITS.payload);
  const link = `https://example.org/#/receive?connect=${oversized}`;
  await expect(decodePayload(link)).rejects.toThrow();
  expect(() => createPairingLink(oversized, 'offer', 'https://example.org/')).toThrow();
});

it.each(['file:///app/index.html', 'javascript:alert(1)', 'https://user:password@example.org/'])(
  'does not create invitations from unsafe app URLs %s',
  (base) => {
    expect(() => createPairingLink('PD1.test', 'offer', base)).toThrow();
  },
);

it('preserves payload QR exchange when a link wrapper exceeds QR capacity', () => {
  const raw = 'PD1.' + 'A'.repeat(LIMITS.qr - 4);
  const link = createPairingLink(raw, 'offer', 'https://example.org/');
  expect(new TextEncoder().encode(link).byteLength).toBeGreaterThan(LIMITS.qr);
  expect(pairingQrValue(raw, link)).toBe(raw);
  const smallLink = createPairingLink('PD1.test', 'offer', 'https://example.org/');
  expect(pairingQrValue('PD1.test', smallLink)).toBe(smallLink);
});
