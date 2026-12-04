import { LIMITS } from '../../config/constants';
import type { ConnectionPayload } from './signaling.service';

export const MAX_PAIRING_INPUT_LENGTH = LIMITS.payload + 4096;

export function pairingQrValue(payload: string, link: string) {
  return link && new TextEncoder().encode(link).byteLength <= LIMITS.qr ? link : payload;
}

// Link parsing never navigates to or fetches the supplied origin.
export function unwrapPairingInput(input: string): {
  payload: string;
  role?: ConnectionPayload['type'];
} {
  const text = input.trim();
  if (text.length > MAX_PAIRING_INPUT_LENGTH) throw new Error('Connection input is too large.');
  if (!/^https?:\/\//i.test(text)) return { payload: text };
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new Error('Invalid PeerDrop pairing link.');
  }
  const route = /^#\/(send|receive)\?([^#]+)$/.exec(url.hash);
  if (url.username || url.password || !route) throw new Error('Invalid PeerDrop pairing link.');
  const query = new URLSearchParams(route[2]);
  const values = query.getAll('connect');
  if (values.length !== 1 || [...query.keys()].length !== 1)
    throw new Error('Pairing links must contain one complete connection payload.');
  return { payload: values[0], role: route[1] === 'receive' ? 'offer' : 'answer' };
}

export function createPairingLink(
  payload: string,
  role: ConnectionPayload['type'],
  appUrl: string,
) {
  if (payload.length > LIMITS.payload || !/^PD1Z?\.[\w-]+$/.test(payload))
    throw new Error('Use a complete PeerDrop payload to create a pairing link.');
  const url = new URL(appUrl);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password)
    throw new Error('Pairing links require an HTTP or HTTPS app address.');
  // Do not copy hosting/authentication query parameters into a shared invitation.
  url.search = '';
  url.hash = `/${role === 'offer' ? 'receive' : 'send'}?${new URLSearchParams({ connect: payload })}`;
  if (url.href.length > MAX_PAIRING_INPUT_LENGTH) throw new Error('Pairing link is too large.');
  return url.href;
}
