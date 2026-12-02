import { LIMITS } from '../../config/constants';
import type { FileMeta } from '../../types';
export const PROTOCOL_VERSION = 1;
export type Control =
  | { v: 1; type: 'HANDSHAKE'; name: string }
  | { v: 1; type: 'FILE_OFFER'; file: FileMeta }
  | {
      v: 1;
      type:
        'FILE_ACCEPT' | 'FILE_REJECT' | 'FILE_START' | 'FILE_COMPLETE' | 'FILE_ACK' | 'FILE_CANCEL';
      id: string;
    }
  | { v: 1; type: 'FILE_PROGRESS'; id: string; bytes: number }
  | { v: 1; type: 'FILE_ERROR'; id: string; message: string }
  | { v: 1; type: 'PING' | 'PONG' | 'DISCONNECT' };
export const validId = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
export function parseControl(input: string): Control {
  if (new TextEncoder().encode(input).byteLength > LIMITS.control)
    throw new Error('Peer sent an oversized message.');
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch {
    throw new Error('Peer sent an invalid message.');
  }
  if (!value || typeof value !== 'object') throw new Error('Invalid protocol message.');
  const m = value as Record<string, unknown>;
  if (m.v !== 1 || typeof m.type !== 'string') throw new Error('Unsupported protocol version.');
  switch (m.type) {
    case 'HANDSHAKE':
      if (typeof m.name === 'string' && m.name.length > 0 && m.name.length <= 60)
        return m as Control;
      break;
    case 'FILE_OFFER': {
      const f = m.file as Partial<FileMeta> | undefined;
      if (
        f &&
        validId(f.id) &&
        typeof f.name === 'string' &&
        f.name.length > 0 &&
        f.name.length <= 255 &&
        Number.isSafeInteger(f.size) &&
        f.size! >= 0 &&
        typeof f.mime === 'string' &&
        f.mime.length <= 200
      )
        return m as Control;
      break;
    }
    case 'FILE_ACCEPT':
    case 'FILE_REJECT':
    case 'FILE_START':
    case 'FILE_COMPLETE':
    case 'FILE_ACK':
    case 'FILE_CANCEL':
      if (validId(m.id)) return m as Control;
      break;
    case 'FILE_PROGRESS':
      if (validId(m.id) && Number.isSafeInteger(m.bytes) && (m.bytes as number) >= 0)
        return m as Control;
      break;
    case 'FILE_ERROR':
      if (validId(m.id) && typeof m.message === 'string' && m.message.length <= 300)
        return m as Control;
      break;
    case 'PING':
    case 'PONG':
    case 'DISCONNECT':
      return m as Control;
  }
  throw new Error('Peer sent malformed or unexpected transfer metadata.');
}
