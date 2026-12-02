// @vitest-environment node
import { describe, expect, it } from 'vitest';
import {
  decodePayload,
  encodePayload,
  validatePayload,
  type ConnectionPayload,
} from '../services/webrtc/signaling.service';
import {
  decodeChunk,
  encodeChunk,
  fileChunks,
  HEADER_SIZE,
  waitForBuffer,
} from '../services/transfer/chunk-manager.service';
import { parseControl } from '../services/transfer/transfer-protocol';
import {
  csvCell,
  formatBytes,
  formatDuration,
  sanitizeFilename,
  transferMetrics,
  uniqueFilename,
} from '../utils/format';
import { storage } from '../services/storage/indexed-db.service';
import { DEFAULT_SETTINGS, LIMITS } from '../config/constants';
import { Blob as NodeBlob } from 'node:buffer';
const id = '12345678-1234-1234-1234-123456789abc';
const payload = (): ConnectionPayload => ({
  v: 1,
  type: 'offer',
  name: 'My laptop',
  sdp: 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 12:34\r\n',
  session: id,
  mode: 'local',
  created: Date.now(),
});
describe('manual signaling', () => {
  it('round-trips a complete connection payload', async () => {
    const p = payload();
    expect(await decodePayload(await encodePayload(p))).toEqual(p);
  });
  it.each(['hello', 'PD1.!', '', 'PD1.' + 'A'.repeat(LIMITS.payload)])(
    'rejects malformed payload %s',
    async (value) => {
      await expect(decodePayload(value)).rejects.toThrow();
    },
  );
  it('rejects expired payloads and invalid SDP', () => {
    expect(() => validatePayload({ ...payload(), created: Date.now() - 31 * 60_000 })).toThrow(
      'expired',
    );
    expect(() => validatePayload({ ...payload(), sdp: '<script/>' })).toThrow();
  });
  it('rejects a wrong protocol version', () =>
    expect(() => validatePayload({ ...payload(), v: 2 })).toThrow());
});
describe('transfer protocol and binary framing', () => {
  it('validates file offers including empty files', () =>
    expect(
      parseControl(
        JSON.stringify({
          v: 1,
          type: 'FILE_OFFER',
          file: { id, name: 'empty.txt', size: 0, mime: 'text/plain' },
        }),
      ).type,
    ).toBe('FILE_OFFER'));
  it.each([
    { v: 1, type: 'FILE_OFFER', file: { id, name: 'x', size: -1, mime: '' } },
    { v: 1, type: 'FILE_ACK', id: 'bad' },
    { v: 2, type: 'PING' },
    { v: 1, type: 'FILE_PROGRESS', id, bytes: NaN },
    { v: 1, type: 'BOGUS' },
  ])('rejects malformed controls', (value) =>
    expect(() => parseControl(JSON.stringify(value))).toThrow(),
  );
  it('bounds control message sizes', () =>
    expect(() => parseControl('a'.repeat(LIMITS.control + 1))).toThrow('oversized'));
  it('round-trips a binary chunk without encoding file contents as text', () => {
    const data = new Uint8Array([0, 255, 3, 50]).buffer;
    const frame = encodeChunk(id, 5, 80_000, data);
    expect(frame.byteLength).toBe(HEADER_SIZE + 4);
    expect(decodeChunk(frame)).toEqual({ id, index: 5, offset: 80_000, data });
  });
  it('rejects corrupt and oversized chunk frames', () => {
    expect(() => decodeChunk(new ArrayBuffer(20))).toThrow();
    const frame = encodeChunk(id, 0, 0, new Uint8Array([1]).buffer);
    new DataView(frame).setUint32(0, 0);
    expect(() => decodeChunk(frame)).toThrow();
    expect(() => encodeChunk(id, 0, 0, new ArrayBuffer(65537))).toThrow();
  });
  it('reads a file in bounded chunks and reconstructs the original bytes', async () => {
    const bytes = Uint8Array.from({ length: 5000 }, (_, n) => n % 251);
    const blob = new NodeBlob([bytes]) as unknown as Blob;
    const chunks = [];
    for await (const chunk of fileChunks(blob, 1024, new AbortController().signal))
      chunks.push(chunk);
    expect(chunks).toHaveLength(5);
    const result = new Uint8Array(5000);
    for (const chunk of chunks)
      result.set(
        new Uint8Array(decodeChunk(encodeChunk(id, chunk.index, chunk.offset, chunk.data)).data),
        chunk.offset,
      );
    expect(result).toEqual(bytes);
  });
  it('cancels before reading another chunk', async () => {
    const controller = new AbortController();
    const iterator = fileChunks(
      new NodeBlob([new Uint8Array(5000)]) as unknown as Blob,
      1024,
      controller.signal,
    );
    await iterator.next();
    controller.abort();
    await expect(iterator.next()).rejects.toThrow();
  });
  it('sends no binary chunks for an empty file', async () => {
    const chunks = [];
    for await (const chunk of fileChunks(
      new NodeBlob([]) as unknown as Blob,
      1024,
      new AbortController().signal,
    ))
      chunks.push(chunk);
    expect(chunks).toHaveLength(0);
  });
});
describe('backpressure', () => {
  const channel = () =>
    Object.assign(new EventTarget(), {
      readyState: 'open',
      bufferedAmount: LIMITS.bufferHigh + 1,
      bufferedAmountLowThreshold: 0,
    }) as unknown as RTCDataChannel;
  it('waits until the buffer drains', async () => {
    const c = channel();
    let done = false;
    const waiting = waitForBuffer(c, new AbortController().signal).then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(done).toBe(false);
    c.dispatchEvent(new Event('bufferedamountlow'));
    await waiting;
    expect(done).toBe(true);
  });
  it('rejects on cancellation and channel closure', async () => {
    const c = channel();
    const abort = new AbortController();
    const waiting = waitForBuffer(c, abort.signal);
    abort.abort();
    await expect(waiting).rejects.toThrow('cancelled');
    const closed = waitForBuffer(c, new AbortController().signal);
    c.dispatchEvent(new Event('close'));
    await expect(closed).rejects.toThrow('disconnected');
  });
});
describe('formatting, sanitization and real statistics', () => {
  it('preserves CSV values while preventing formula execution and quoting delimiters', () => {
    expect(csvCell('=SUM(A1)')).toBe('"\'=SUM(A1)"');
    expect(csvCell('\n=SUM(A1)')).toBe('"\'\n=SUM(A1)"');
    expect(csvCell('one,"two"')).toBe('"one,""two"""');
  });
  it('formats file sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1024)).toBe('1 KB');
    expect(formatBytes(1024 ** 2 * 1.5)).toBe('1.5 MB');
  });
  it('removes path traversal and unsafe filename characters', () => {
    expect(sanitizeFilename('../../<test>.txt')).not.toMatch(/[<>/\\]|\.\./);
    expect(sanitizeFilename('...')).toBe('unnamed-file');
  });
  it('disambiguates duplicate filenames', () => {
    const used = new Set<string>();
    expect(uniqueFilename('a.txt', used)).toBe('a.txt');
    expect(uniqueFilename('a.txt', used)).toBe('a (1).txt');
  });
  it('calculates progress, average speed, remaining bytes and ETA', () => {
    expect(transferMetrics(1000, 4000, 1000, 3000)).toEqual({
      percent: 25,
      elapsed: 2,
      average: 500,
      remaining: 3000,
      eta: 6,
    });
    expect(formatDuration(Infinity)).toBe('Calculating…');
    expect(formatDuration(65)).toBe('1m 5s');
  });
});
describe('IndexedDB metadata persistence', () => {
  it('saves settings, records history and clears all local data', async () => {
    await storage.clearAll();
    await storage.saveSettings(DEFAULT_SETTINGS);
    expect(await storage.settings()).toEqual(DEFAULT_SETTINGS);
    await storage.saveHistory({
      id,
      name: 'test.txt',
      size: 10,
      mime: 'text/plain',
      peer: 'Other device',
      direction: 'sent',
      status: 'completed',
      bytes: 10,
      speed: 10,
      startedAt: 1,
      updatedAt: 2,
    });
    expect(await storage.history()).toHaveLength(1);
    await storage.clearAll();
    expect(await storage.history()).toEqual([]);
    expect(await storage.settings()).toBeUndefined();
  });
});
