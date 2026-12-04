import { expect, it } from 'vitest';
import { parseLocalPairingLink } from '../services/webrtc/local-pairing.service';
import { randomUUID } from '../utils/uuid';
const invitation = `/#/receive?lan=00000000-0000-4000-8000-000000000000.${'a'.repeat(43)}`;
it.each(['192.168.1.7', '10.0.0.4', '172.16.4.8'])(
  'accepts bounded local QR links for %s',
  (host) => {
    expect(parseLocalPairingLink(`http://${host}:4175${invitation}`)?.origin).toBe(
      `http://${host}:4175`,
    );
  },
);
it.each([
  `https://example.com${invitation}`,
  `http://192.168.1.7.evil.com${invitation}`,
  `http://user:password@192.168.1.7${invitation}`,
  `ftp://192.168.1.7${invitation}`,
  `http://192.168.1.7/other${invitation}`,
  `http://192.168.1.7${invitation}&extra=value`,
  `http://192.168.1.7${invitation.replace('lan=', 'connect=')}`,
  `http://192.168.1.7${invitation.slice(0, -1)}`,
])('rejects an untrusted or malformed QR: %s', (input) => {
  expect(parseLocalPairingLink(input)).toBeUndefined();
});
it('creates cryptographic UUIDs without relying on secure-context randomUUID', () => {
  const identifiers = new Set(Array.from({ length: 100 }, randomUUID));
  expect(identifiers.size).toBe(100);
  for (const id of identifiers)
    expect(id).toMatch(/^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/);
});
