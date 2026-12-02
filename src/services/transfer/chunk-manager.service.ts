import { validId } from './transfer-protocol';
import { LIMITS } from '../../config/constants';
export const HEADER_SIZE = 52;
const MAGIC = 0x50443101;
export function encodeChunk(
  id: string,
  index: number,
  offset: number,
  data: ArrayBuffer,
): ArrayBuffer {
  if (
    !validId(id) ||
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    !Number.isInteger(index) ||
    index < 0 ||
    data.byteLength > 65536
  )
    throw new Error('Invalid chunk.');
  const buffer = new ArrayBuffer(HEADER_SIZE + data.byteLength);
  const view = new DataView(buffer);
  view.setUint32(0, MAGIC);
  new Uint8Array(buffer, 4, 36).set(new TextEncoder().encode(id));
  view.setUint32(40, index);
  view.setFloat64(44, offset);
  new Uint8Array(buffer, HEADER_SIZE).set(new Uint8Array(data));
  return buffer;
}
export function decodeChunk(buffer: ArrayBuffer) {
  if (buffer.byteLength <= HEADER_SIZE || buffer.byteLength > HEADER_SIZE + 65536)
    throw new Error('Invalid chunk size.');
  const view = new DataView(buffer);
  const id = new TextDecoder().decode(new Uint8Array(buffer, 4, 36));
  const offset = view.getFloat64(44);
  if (view.getUint32(0) !== MAGIC || !validId(id) || !Number.isSafeInteger(offset) || offset < 0)
    throw new Error('Invalid chunk header.');
  return { id, index: view.getUint32(40), offset, data: buffer.slice(HEADER_SIZE) };
}
export async function* fileChunks(file: Blob, size: number, signal: AbortSignal) {
  if (!Number.isInteger(size) || size < 1024 || size > 65536)
    throw new Error('Unsupported chunk size.');
  for (let offset = 0, index = 0; offset < file.size; offset += size, index++) {
    signal.throwIfAborted();
    const data = await file.slice(offset, offset + size).arrayBuffer();
    signal.throwIfAborted();
    yield { offset, index, data };
  }
}
export function waitForBuffer(channel: RTCDataChannel, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (channel.readyState !== 'open') return Promise.reject(new Error('The peer disconnected.'));
  if (channel.bufferedAmount < LIMITS.bufferHigh) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const finish = (error?: Error) => {
      clearTimeout(timeout);
      channel.removeEventListener('bufferedamountlow', low);
      channel.removeEventListener('close', close);
      signal.removeEventListener('abort', abort);
      if (error) reject(error);
      else resolve();
    };
    const low = () => finish();
    const close = () => finish(new Error('The peer disconnected.'));
    const abort = () => finish(new Error('Transfer cancelled.'));
    const timeout = setTimeout(
      () => finish(new Error('Transfer stalled. Check the peer connection.')),
      30_000,
    );
    channel.bufferedAmountLowThreshold = LIMITS.bufferLow;
    channel.addEventListener('bufferedamountlow', low);
    channel.addEventListener('close', close);
    signal.addEventListener('abort', abort, { once: true });
    if (channel.bufferedAmount <= LIMITS.bufferLow) low();
  });
}
