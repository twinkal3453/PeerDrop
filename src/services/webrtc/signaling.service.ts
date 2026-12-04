import { LIMITS } from '../../config/constants';
import { unwrapPairingInput } from './pairing-links.service';
export interface ConnectionPayload {
  v: 1;
  type: 'offer' | 'answer';
  sdp: string;
  name: string;
  session: string;
  created: number;
  mode: 'local' | 'internet';
}
async function readBounded(stream: ReadableStream<Uint8Array>, limit: number) {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) throw new Error('Connection payload is too large.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const result = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}
export function validatePayload(value: unknown): ConnectionPayload {
  if (!value || typeof value !== 'object') throw new Error('Invalid connection payload.');
  const p = value as Partial<ConnectionPayload>;
  if (
    p.v !== 1 ||
    !['offer', 'answer'].includes(p.type ?? '') ||
    typeof p.sdp !== 'string' ||
    p.sdp.length > LIMITS.payload ||
    !p.sdp.startsWith('v=0') ||
    !p.sdp.includes('a=fingerprint:sha-256 ') ||
    !p.sdp.includes('m=application ') ||
    typeof p.name !== 'string' ||
    p.name.length < 1 ||
    p.name.length > 60 ||
    typeof p.session !== 'string' ||
    !/^[a-f0-9-]{36}$/i.test(p.session) ||
    !Number.isFinite(p.created) ||
    !['local', 'internet'].includes(p.mode ?? '')
  )
    throw new Error('Invalid PeerDrop payload. Copy or import the complete offer or answer.');
  if (Math.abs(Date.now() - p.created!) > 30 * 60_000)
    throw new Error(
      'This payload has expired or the device clocks differ. Generate a fresh connection.',
    );
  return p as ConnectionPayload;
}
export async function encodePayload(payload: ConnectionPayload): Promise<string> {
  validatePayload(payload);
  let bytes = new TextEncoder().encode(JSON.stringify(payload));
  let prefix = 'PD1.';
  if (typeof CompressionStream !== 'undefined') {
    bytes = new Uint8Array(
      await new Response(
        new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate')),
      ).arrayBuffer(),
    );
    prefix = 'PD1Z.';
  }
  return (
    prefix +
    btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(''))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  );
}
export async function decodePayload(input: string): Promise<ConnectionPayload> {
  const { payload: text, role } = unwrapPairingInput(input);
  if (text.length > LIMITS.payload || !/^PD1Z?\.[\w-]+$/.test(text))
    throw new Error('Invalid connection payload. Use a PeerDrop offer or answer.');
  try {
    const [prefix, body] = text.split('.');
    const decoded = Uint8Array.from(atob(body.replace(/-/g, '+').replace(/_/g, '/')), (c) =>
      c.charCodeAt(0),
    );
    let bytes: Uint8Array = decoded;
    if (prefix === 'PD1Z') {
      if (typeof DecompressionStream === 'undefined')
        throw new Error(
          'This browser cannot read compressed pairing payloads. Update your browser.',
        );
      bytes = await readBounded(
        new Blob([decoded]).stream().pipeThrough(new DecompressionStream('deflate')),
        LIMITS.payload,
      );
    }
    const payload = validatePayload(JSON.parse(new TextDecoder().decode(bytes)));
    if (role && role !== payload.type)
      throw new Error('This pairing link does not match its connection payload type.');
    return payload;
  } catch (error) {
    if (error instanceof Error && /expired|browser|payload/.test(error.message)) throw error;
    throw new Error('The connection payload is damaged. Copy or export it again.');
  }
}
export async function connectionFingerprint(local: string, remote: string) {
  const extract = (sdp: string) => sdp.match(/a=fingerprint:sha-256 ([\dA-F:]+)/i)?.[1] ?? '';
  const pair = [extract(local), extract(remote)].sort().join('|');
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pair));
  return Array.from(new Uint8Array(hash).slice(0, 12), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .match(/.{4}/g)!
    .join(' ');
}
