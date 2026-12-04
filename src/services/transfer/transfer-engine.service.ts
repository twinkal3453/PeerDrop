import { LIMITS } from '../../config/constants';
import { randomUUID } from '../../utils/uuid';
import { useApp } from '../../store/app-store';
import type { Transfer, WritableFile } from '../../types';
import { errorMessage, uniqueFilename } from '../../utils/format';
import {
  decodeChunk,
  encodeChunk,
  fileChunks,
  HEADER_SIZE,
  waitForBuffer,
} from './chunk-manager.service';
import { parseControl, type Control } from './transfer-protocol';
interface ReceiveState {
  id: string;
  bytes: number;
  index: number;
  chunks: ArrayBuffer[];
  writer?: WritableFile;
  started: boolean;
  lastProgress: number;
}
interface Waiter {
  resolve: () => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}
const terminal = new Set(['completed', 'cancelled', 'rejected', 'failed']);
export class TransferEngine {
  private channel?: RTCDataChannel;
  private incoming = new Map<string, ReceiveState>();
  private waiters = new Map<string, Waiter>();
  private outgoing = new Map<string, AbortController>();
  private names = new Set<string>();
  private processing = false;
  private receiveChain = Promise.resolve();
  private pendingReceiveBytes = 0;
  private pendingReceiveMessages = 0;
  private generation = 0;
  private pingTimer?: ReturnType<typeof setInterval>;
  private handshake = false;
  private lastActivity = Date.now();
  private messageWindow = { at: Date.now(), count: 0 };
  private maxMessage = 65536;
  private started = false;
  private startScope?: Set<string>;
  private ignored = new Set<string>();
  constructor(private onFatal: (message: string) => void) {}
  attach(channel: RTCDataChannel, maxMessageSize?: number) {
    this.disconnect();
    this.channel = channel;
    this.handshake = false;
    this.maxMessage = maxMessageSize && maxMessageSize > 0 ? maxMessageSize : 65536;
    this.lastActivity = Date.now();
    this.messageWindow = { at: Date.now(), count: 0 };
    channel.onmessage = (event) => {
      this.lastActivity = Date.now();
      if (typeof event.data === 'string') {
        if (Date.now() - this.messageWindow.at > 1000)
          this.messageWindow = { at: Date.now(), count: 0 };
        if (++this.messageWindow.count > 300 || event.data.length > LIMITS.control) {
          this.onFatal('Peer exceeded protocol message limits.');
          return;
        }
      }
      const bytes =
        typeof event.data === 'string'
          ? event.data.length * 2
          : event.data instanceof ArrayBuffer
            ? event.data.byteLength
            : Infinity;
      this.pendingReceiveBytes += bytes;
      this.pendingReceiveMessages++;
      if (this.pendingReceiveBytes > 8 * 1024 * 1024 || this.pendingReceiveMessages > 1024) {
        this.onFatal('Peer exceeded the incoming buffer limit.');
        return;
      }
      const generation = this.generation;
      this.receiveChain = this.receiveChain
        .then(async () => {
          if (generation === this.generation) await this.handle(event.data);
        })
        .catch((error) => this.onFatal(errorMessage(error)))
        .finally(() => {
          if (generation === this.generation) {
            this.pendingReceiveBytes -= bytes;
            this.pendingReceiveMessages--;
          }
        });
    };
    this.send({ v: 1, type: 'HANDSHAKE', name: useApp.getState().settings.deviceName });
    this.pingTimer = setInterval(() => {
      if (Date.now() - this.lastActivity > 90_000)
        this.onFatal('The peer stopped responding. Keep both browsers open and reconnect.');
      else {
        try {
          this.send({ v: 1, type: 'PING' });
        } catch {
          this.onFatal('Connection lost. Reconnect to retry.');
        }
      }
    }, 15_000);
  }
  private send(message: Control) {
    if (this.channel?.readyState !== 'open') throw new Error('Connect a device first.');
    this.channel.send(JSON.stringify(message));
  }
  addFiles(files: File[]) {
    const state = useApp.getState();
    const retained = state.transfers.filter((t) => !terminal.has(t.status)).length;
    if (retained + files.length > LIMITS.queue)
      throw new Error(`Select up to ${LIMITS.queue} pending files at a time.`);
    for (const file of files) {
      const now = Date.now();
      state.addTransfer({
        id: randomUUID(),
        name: file.name.slice(0, 255),
        size: file.size,
        mime: file.type.slice(0, 200),
        file,
        direction: 'sent',
        peer: state.peerName || 'Waiting for a device',
        status: 'queued',
        bytes: 0,
        speed: 0,
        startedAt: now,
        updatedAt: now,
      });
    }
  }
  start(ids?: string[]) {
    if (!this.channel || this.channel.readyState !== 'open')
      throw new Error('Connect a device before starting the transfer.');
    this.started = true;
    this.startScope = ids ? new Set(ids) : undefined;
    void this.processQueue();
  }
  private wait(id: string, type: 'FILE_ACCEPT' | 'FILE_ACK', signal: AbortSignal) {
    const key = `${id}:${type}`;
    return new Promise<void>((resolve, reject) => {
      const abort = () => {
        const w = this.waiters.get(key);
        if (w) {
          clearTimeout(w.timer);
          this.waiters.delete(key);
          reject(new Error('Transfer cancelled.'));
        }
      };
      const cleanup = () => signal.removeEventListener('abort', abort);
      const timer = setTimeout(
        () => {
          this.waiters.delete(key);
          cleanup();
          reject(
            new Error(
              type === 'FILE_ACCEPT'
                ? 'The receiver did not respond. Retry when they are ready.'
                : 'The receiver did not acknowledge completion.',
            ),
          );
        },
        type === 'FILE_ACCEPT' ? 120_000 : 60_000,
      );
      this.waiters.set(key, {
        timer,
        resolve: () => {
          clearTimeout(timer);
          cleanup();
          resolve();
        },
        reject: (error) => {
          clearTimeout(timer);
          cleanup();
          reject(error);
        },
      });
      signal.addEventListener('abort', abort, { once: true });
      if (signal.aborted) abort();
    });
  }
  private resolve(id: string, type: string) {
    const key = `${id}:${type}`;
    this.waiters.get(key)?.resolve();
    this.waiters.delete(key);
  }
  private rejectWaiters(id: string, message: string) {
    for (const [key, waiter] of this.waiters)
      if (key.startsWith(`${id}:`)) {
        waiter.reject(new Error(message));
        this.waiters.delete(key);
      }
  }
  private async processQueue() {
    if (this.processing || !this.started || this.channel?.readyState !== 'open' || !this.handshake)
      return;
    this.processing = true;
    const generation = this.generation;
    try {
      while (generation === this.generation && this.channel?.readyState === 'open') {
        const transfer = useApp
          .getState()
          .transfers.find(
            (t) =>
              t.direction === 'sent' &&
              t.status === 'queued' &&
              t.file &&
              (!this.startScope || this.startScope.has(t.id)),
          );
        if (!transfer?.file) break;
        const controller = new AbortController();
        this.outgoing.set(transfer.id, controller);
        try {
          await this.sendFile(transfer, transfer.file, controller.signal);
        } catch (error) {
          if (!terminal.has(this.find(transfer.id)?.status ?? '')) {
            this.finish(transfer.id, 'failed', errorMessage(error));
            try {
              this.send({
                v: 1,
                type: 'FILE_ERROR',
                id: transfer.id,
                message: 'The sender could not finish this file. Please retry.',
              });
            } catch {
              /* Connection is closed. */
            }
          }
        } finally {
          this.outgoing.delete(transfer.id);
        }
      }
    } finally {
      if (generation === this.generation) {
        this.processing = false;
        this.started = false;
      }
    }
  }
  private async sendFile(t: Transfer, file: File, signal: AbortSignal) {
    const state = useApp.getState();
    const started = Date.now();
    state.updateTransfer(t.id, {
      status: 'offered',
      peer: state.peerName,
      startedAt: started,
      updatedAt: started,
      bytes: 0,
      error: undefined,
      endedAt: undefined,
    });
    const accepted = this.wait(t.id, 'FILE_ACCEPT', signal);
    void accepted.catch(() => undefined);
    this.send({
      v: 1,
      type: 'FILE_OFFER',
      file: { id: t.id, name: t.name, size: t.size, mime: t.mime },
    });
    await accepted;
    signal.throwIfAborted();
    this.send({ v: 1, type: 'FILE_START', id: t.id });
    state.updateTransfer(t.id, { status: 'transferring', startedAt: Date.now() });
    const channel = this.channel!;
    const chunkSize = Math.min(state.settings.chunkSize, this.maxMessage - HEADER_SIZE, 65536);
    if (chunkSize < 1024)
      throw new Error('Negotiated message size is too small for file transfer.');
    for await (const chunk of fileChunks(file, chunkSize, signal)) {
      // Receiver progress acts as credit: never outrun disk writes by more than 2 MiB.
      const waitingSince = Date.now();
      while (chunk.offset - (this.find(t.id)?.bytes ?? 0) >= 2 * 1024 * 1024) {
        signal.throwIfAborted();
        if (Date.now() - waitingSince > 30_000)
          throw new Error('Receiver stopped writing. Check storage and reconnect.');
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await waitForBuffer(channel, signal);
      signal.throwIfAborted();
      channel.send(encodeChunk(t.id, chunk.index, chunk.offset, chunk.data));
    }
    await waitForBuffer(channel, signal);
    signal.throwIfAborted();
    const acknowledged = this.wait(t.id, 'FILE_ACK', signal);
    void acknowledged.catch(() => undefined);
    this.send({ v: 1, type: 'FILE_COMPLETE', id: t.id });
    await acknowledged;
    this.finish(t.id, 'completed');
  }
  private find(id: string) {
    return useApp.getState().transfers.find((t) => t.id === id);
  }
  private progress(id: string, bytes: number) {
    const t = this.find(id);
    if (!t || terminal.has(t.status)) return;
    const now = Date.now();
    const elapsed = (now - t.updatedAt) / 1000;
    useApp.getState().updateTransfer(id, {
      bytes,
      updatedAt: now,
      speed: elapsed > 0 ? Math.max(0, bytes - t.bytes) / elapsed : t.speed,
    });
  }
  private finish(id: string, status: Transfer['status'], error?: string) {
    const t = this.find(id);
    if (!t || terminal.has(t.status)) return;
    useApp.getState().updateTransfer(id, {
      status,
      error,
      endedAt: Date.now(),
      updatedAt: Date.now(),
      ...(status === 'completed' ? { bytes: t.size } : {}),
    });
    useApp.getState().archive(id);
  }
  async accept(id: string, disk: boolean) {
    const t = this.find(id);
    if (!t || t.direction !== 'received' || t.status !== 'offered' || this.incoming.has(id)) return;
    let writer: WritableFile | undefined;
    if (disk) {
      if (!window.showSaveFilePicker)
        throw new Error('Direct saving is unavailable. Use browser download instead.');
      const handle = await window.showSaveFilePicker({ suggestedName: t.name });
      writer = await handle.createWritable();
    } else {
      const settings = useApp.getState().settings;
      const reserved = useApp
        .getState()
        .transfers.filter(
          (item) =>
            item.direction === 'received' &&
            (item.url || this.incoming.has(item.id)) &&
            !item.savedToDisk,
        )
        .reduce((n, item) => n + item.size, 0);
      if (t.size + reserved > settings.blobLimitBytes)
        throw new Error(
          'Browser memory limit reached. Save directly to disk, release downloaded files, or lower the selection size.',
        );
    }
    if (this.channel?.readyState !== 'open' || this.find(id)?.status !== 'offered') {
      await writer?.abort();
      throw new Error('The transfer is no longer available.');
    }
    this.incoming.set(id, {
      id,
      bytes: 0,
      index: 0,
      chunks: [],
      writer,
      started: false,
      lastProgress: 0,
    });
    useApp
      .getState()
      .updateTransfer(id, { status: 'transferring', savedToDisk: !!writer, startedAt: Date.now() });
    this.send({ v: 1, type: 'FILE_ACCEPT', id });
  }
  reject(id: string) {
    if (this.find(id)?.status !== 'offered') return;
    this.send({ v: 1, type: 'FILE_REJECT', id });
    this.finish(id, 'rejected');
  }
  cancel(id: string) {
    if (!this.find(id) || terminal.has(this.find(id)!.status)) return;
    this.outgoing.get(id)?.abort();
    this.rejectWaiters(id, 'Transfer cancelled.');
    void this.releaseIncoming(id);
    this.finish(id, 'cancelled');
    if (this.channel?.readyState === 'open') this.send({ v: 1, type: 'FILE_CANCEL', id });
  }
  cancelAll() {
    for (const t of useApp.getState().transfers) if (!terminal.has(t.status)) this.cancel(t.id);
  }
  retry(id: string) {
    const t = this.find(id);
    if (t?.file && ['failed', 'cancelled', 'rejected'].includes(t.status)) {
      this.addFiles([t.file]);
      this.start();
    }
  }
  remove(id: string) {
    const t = this.find(id);
    if (!t) return;
    if (!terminal.has(t.status)) this.cancel(id);
    if (t.url) URL.revokeObjectURL(t.url);
    useApp.setState((s) => ({ transfers: s.transfers.filter((item) => item.id !== id) }));
  }
  private async releaseIncoming(id: string) {
    const incoming = this.incoming.get(id);
    this.incoming.delete(id);
    this.ignored.add(id);
    if (this.ignored.size > 2000) this.ignored.delete(this.ignored.values().next().value!);
    await incoming?.writer?.abort().catch(() => undefined);
  }
  private async handle(data: unknown) {
    if (data instanceof ArrayBuffer) {
      if (!this.handshake) throw new Error('Received data before the protocol handshake.');
      await this.handleChunk(data);
      return;
    }
    if (typeof data !== 'string') throw new Error('Unsupported data channel message.');
    const m = parseControl(data);
    if (m.type === 'HANDSHAKE') {
      if (this.handshake) return;
      this.handshake = true;
      useApp.setState({ peerName: m.name });
      // Answer the introduction as well: an early open event can precede the other peer's listener.
      this.send({ v: 1, type: 'HANDSHAKE', name: useApp.getState().settings.deviceName });
      void this.processQueue();
      return;
    }
    if (!this.handshake) throw new Error('The peer did not complete its handshake.');
    switch (m.type) {
      case 'PING':
        this.send({ v: 1, type: 'PONG' });
        break;
      case 'PONG':
        break;
      case 'DISCONNECT':
        this.onFatal('The peer disconnected. Pair again to continue.');
        break;
      case 'FILE_OFFER': {
        const state = useApp.getState();
        if (this.find(m.file.id)) {
          this.send({ v: 1, type: 'FILE_ERROR', id: m.file.id, message: 'Duplicate transfer ID.' });
          return;
        }
        if (
          m.file.size > state.settings.maxIncomingBytes ||
          state.transfers.filter((t) => t.direction === 'received' && !terminal.has(t.status))
            .length >= LIMITS.incomingPending
        ) {
          this.send({ v: 1, type: 'FILE_REJECT', id: m.file.id });
          state.toast(
            'Incoming file rejected: file size or pending request limit exceeded.',
            'error',
          );
          return;
        }
        const now = Date.now();
        state.addTransfer({
          ...m.file,
          name: uniqueFilename(m.file.name, this.names),
          peer: state.peerName,
          direction: 'received',
          status: 'offered',
          bytes: 0,
          speed: 0,
          startedAt: now,
          updatedAt: now,
        });
        state.toast(`${state.peerName} wants to send ${m.file.name.slice(0, 80)}`);
        break;
      }
      case 'FILE_ACCEPT':
        if (terminal.has(this.find(m.id)?.status ?? '')) break;
        if (this.find(m.id)?.status !== 'offered' || !this.outgoing.has(m.id))
          throw new Error('Unexpected file acceptance.');
        this.resolve(m.id, m.type);
        break;
      case 'FILE_ACK':
        if (terminal.has(this.find(m.id)?.status ?? '')) break;
        if (this.find(m.id)?.status !== 'transferring' || !this.outgoing.has(m.id))
          throw new Error('Unexpected completion acknowledgment.');
        this.resolve(m.id, m.type);
        break;
      case 'FILE_REJECT':
        if (terminal.has(this.find(m.id)?.status ?? '')) break;
        if (this.find(m.id)?.direction !== 'sent' || this.find(m.id)?.status !== 'offered')
          throw new Error('Unexpected file rejection.');
        this.rejectWaiters(m.id, 'The receiver declined this file.');
        this.finish(m.id, 'rejected', 'The receiver declined this file.');
        break;
      case 'FILE_START': {
        if (this.ignored.has(m.id) || terminal.has(this.find(m.id)?.status ?? '')) break;
        const r = this.incoming.get(m.id);
        if (!r || r.started) throw new Error('Unexpected file start.');
        r.started = true;
        break;
      }
      case 'FILE_PROGRESS': {
        const t = this.find(m.id);
        if (!t || t.direction !== 'sent' || m.bytes > t.size || m.bytes < t.bytes)
          throw new Error('Invalid transfer progress.');
        this.progress(m.id, m.bytes);
        break;
      }
      case 'FILE_COMPLETE':
        await this.complete(m.id);
        break;
      case 'FILE_CANCEL':
        this.outgoing.get(m.id)?.abort();
        this.rejectWaiters(m.id, 'The peer cancelled this transfer.');
        await this.releaseIncoming(m.id);
        this.finish(m.id, 'cancelled');
        break;
      case 'FILE_ERROR':
        this.outgoing.get(m.id)?.abort();
        this.rejectWaiters(m.id, m.message);
        await this.releaseIncoming(m.id);
        this.finish(m.id, 'failed', m.message);
        break;
    }
  }
  private async handleChunk(buffer: ArrayBuffer) {
    const chunk = decodeChunk(buffer);
    const r = this.incoming.get(chunk.id);
    const t = this.find(chunk.id);
    if (this.ignored.has(chunk.id)) return;
    // Ordered data already in flight can arrive after a local cancellation.
    if (t && terminal.has(t.status)) return;
    if (
      !r ||
      !t ||
      !r.started ||
      chunk.offset !== r.bytes ||
      chunk.index !== r.index ||
      r.bytes + chunk.data.byteLength > t.size
    )
      throw new Error('Received an out-of-order or oversized file chunk. Transfer stopped.');
    try {
      if (r.writer) await r.writer.write(chunk.data);
      else r.chunks.push(chunk.data);
      r.bytes += chunk.data.byteLength;
      r.index++;
      if (
        Date.now() - r.lastProgress >= 150 ||
        r.bytes === t.size ||
        r.bytes - t.bytes >= 512 * 1024
      ) {
        this.progress(t.id, r.bytes);
        this.send({ v: 1, type: 'FILE_PROGRESS', id: t.id, bytes: r.bytes });
        r.lastProgress = Date.now();
      }
    } catch {
      await this.releaseIncoming(t.id);
      this.finish(t.id, 'failed', 'Could not write the received file. Check available storage.');
      this.send({
        v: 1,
        type: 'FILE_ERROR',
        id: t.id,
        message: 'Receiver could not write the file.',
      });
    }
  }
  private async complete(id: string) {
    const r = this.incoming.get(id);
    const t = this.find(id);
    if (this.ignored.has(id)) return;
    if (t && terminal.has(t.status)) return;
    if (!r || !t || !r.started || r.bytes !== t.size)
      throw new Error('The received file is incomplete. Reconnect and retry.');
    try {
      if (r.writer) await r.writer.close();
      else {
        // Files stay opaque and are only offered as downloads; never render untrusted HTML.
        const url = URL.createObjectURL(new Blob(r.chunks, { type: 'application/octet-stream' }));
        useApp.getState().updateTransfer(id, { url });
      }
      r.chunks = [];
      this.incoming.delete(id);
      this.send({ v: 1, type: 'FILE_ACK', id });
      this.finish(id, 'completed');
    } catch {
      await this.releaseIncoming(id);
      this.finish(id, 'failed', 'The received file could not be saved. Check your storage.');
      this.send({ v: 1, type: 'FILE_ERROR', id, message: 'Receiver could not save the file.' });
    }
  }
  disconnect() {
    this.generation++;
    clearInterval(this.pingTimer);
    if (this.channel) this.channel.onmessage = null;
    this.channel = undefined;
    for (const controller of this.outgoing.values()) controller.abort();
    this.outgoing.clear();
    for (const waiter of this.waiters.values()) waiter.reject(new Error('Peer disconnected.'));
    this.waiters.clear();
    for (const id of this.incoming.keys()) void this.releaseIncoming(id);
    for (const t of useApp.getState().transfers)
      if (['transferring', 'offered'].includes(t.status))
        this.finish(t.id, 'failed', 'Connection interrupted. Reconnect and retry.');
    this.processing = false;
    this.started = false;
    this.pendingReceiveBytes = 0;
    this.pendingReceiveMessages = 0;
    this.receiveChain = Promise.resolve();
    this.handshake = false;
  }
}
