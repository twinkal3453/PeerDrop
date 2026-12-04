import { useApp } from '../../store/app-store';
import type { PeerConnectionService } from './peer-connection.service';
import { decodePayload } from './signaling.service';

const API = '/_peerdrop';
const ID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const TOKEN = /^[\w-]{43}$/;
export interface HelperConfiguration {
  version: 1;
  sender: boolean;
  origins: string[];
  transport: 'http' | 'https';
}
export interface LocalPairingState {
  link: string;
  origins: string[];
  expires: number;
  status: 'idle' | 'preparing' | 'waiting' | 'joining' | 'connected';
}
export const EMPTY_LOCAL_PAIRING: LocalPairingState = {
  link: '',
  origins: [],
  expires: 0,
  status: 'idle',
};

export function isLocalHostname(host: string) {
  if (host === 'localhost') return true;
  const octets = host.split('.').map(Number);
  return (
    octets.length === 4 &&
    octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) &&
    (octets[0] === 127 ||
      octets[0] === 10 ||
      (octets[0] === 192 && octets[1] === 168) ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31))
  );
}
export function parseLocalPairingLink(input: string) {
  if (input.length > 1024 || !/^https?:\/\//i.test(input)) return undefined;
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return undefined;
  }
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    !isLocalHostname(url.hostname) ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search
  )
    return undefined;
  const match = /^#\/receive\?lan=([^&#]+)$/.exec(url.hash);
  const [id, secret, extra] = match?.[1].split('.') ?? [];
  if (!id || !ID.test(id) || !secret || !TOKEN.test(secret) || extra !== undefined)
    return undefined;
  return { url: url.href, origin: url.origin, id, secret };
}

async function request<T>(
  path: string,
  options: { method?: string; token?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(API + path, {
    method: options.method ?? 'GET',
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    signal: options.signal ? AbortSignal.any([options.signal, timeout]) : timeout,
    headers: {
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token ? { 'X-PeerDrop-Token': options.token } : {}),
    },
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  // Both the helper and the browser bound signaling messages; never accept a file here.
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Empty local pairing response.');
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 100_000) throw new Error('Local pairing response is too large.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const text = new TextDecoder().decode(bytes);
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(
      'Local helper is unavailable. Start it on the sender and open its localhost URL.',
    );
  }
  if (!response.ok)
    throw new Error(typeof data.error === 'string' ? data.error : 'Local pairing failed.');
  return data as T;
}
export async function getLocalHelper(
  signal?: AbortSignal,
): Promise<HelperConfiguration | undefined> {
  if (!isLocalHostname(window.location.hostname)) return undefined;
  try {
    const config = await request<HelperConfiguration>('/config', {
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(2000)])
        : AbortSignal.timeout(2000),
    });
    if (
      config.version !== 1 ||
      typeof config.sender !== 'boolean' ||
      !Array.isArray(config.origins) ||
      config.origins.length > 32 ||
      !['http', 'https'].includes(config.transport) ||
      config.origins.some(
        (origin) =>
          !parseLocalPairingLink(
            `${origin}/#/receive?lan=00000000-0000-4000-8000-000000000000.${'a'.repeat(43)}`,
          ),
      )
    )
      return undefined;
    return config;
  } catch {
    return undefined;
  }
}

export class LocalPairingService {
  private controller?: AbortController;
  private pendingFiles?: string[];
  private session?: { id: string; token: string };
  private joining?: { link: string; promise: Promise<void> };
  constructor(
    private peer: PeerConnectionService,
    private startFiles: (ids: string[]) => void,
  ) {}
  private state(patch: Partial<LocalPairingState>) {
    useApp.setState((state) => ({ localPairing: { ...state.localPairing, ...patch } }));
  }
  cancel() {
    this.controller?.abort();
    this.controller = undefined;
    this.joining = undefined;
    this.pendingFiles = undefined;
    this.deleteSession();
    this.state(EMPTY_LOCAL_PAIRING);
  }
  private deleteSession() {
    const session = this.session;
    this.session = undefined;
    if (session)
      void request(`/sessions/${session.id}`, {
        method: 'DELETE',
        token: session.token,
        signal: AbortSignal.timeout(2000),
      }).catch(() => undefined);
  }
  connected() {
    if (!this.controller || this.controller.signal.aborted) return;
    const files = this.pendingFiles;
    this.pendingFiles = undefined;
    this.deleteSession();
    this.state({ ...EMPTY_LOCAL_PAIRING, status: 'connected' });
    useApp.setState({ pairingOpen: false });
    if (files?.length) this.startFiles(files);
  }
  async start() {
    const state = useApp.getState();
    if (
      ['gathering', 'waiting', 'connecting', 'connected'].includes(state.connection) ||
      ['preparing', 'waiting', 'joining'].includes(state.localPairing.status)
    )
      throw new Error('Finish or reset the current connection before generating another QR.');
    this.peer.disconnect();
    const controller = new AbortController();
    this.controller = controller;
    this.pendingFiles = useApp
      .getState()
      .transfers.filter(
        (file) => file.direction === 'sent' && file.status === 'queued' && file.file,
      )
      .map((file) => file.id);
    this.state({ ...EMPTY_LOCAL_PAIRING, status: 'preparing' });
    try {
      const config = await getLocalHelper(controller.signal);
      controller.signal.throwIfAborted();
      if (!config?.sender)
        throw new Error(
          'Start the local helper on the sender, then open its localhost URL before selecting files.',
        );
      if (!config.origins.length)
        throw new Error(
          'No LAN address found. Connect the sender to Wi-Fi or Ethernet and restart the helper.',
        );
      await this.peer.offer(useApp.getState().settings);
      controller.signal.throwIfAborted();
      const session = await request<{
        id: string;
        senderToken: string;
        receiverToken: string;
        expires: number;
        origins: string[];
      }>('/sessions', {
        method: 'POST',
        body: {
          offer: useApp.getState().localPayload,
          timeout: useApp.getState().settings.connectionTimeout,
        },
        signal: controller.signal,
      });
      controller.signal.throwIfAborted();
      if (
        !ID.test(session.id) ||
        !TOKEN.test(session.senderToken) ||
        !TOKEN.test(session.receiverToken) ||
        !Number.isFinite(session.expires)
      )
        throw new Error('Invalid local helper session.');
      this.session = { id: session.id, token: session.senderToken };
      const links = config.origins.map(
        (origin) => `${origin}/#/receive?lan=${session.id}.${session.receiverToken}`,
      );
      this.state({
        status: 'waiting',
        link: links[0],
        origins: config.origins,
        expires: session.expires,
      });
      // The polling loop belongs to the service, so closing the QR modal does not
      // drop the answer. All traffic stays on the sender's localhost origin.
      void this.waitForAnswer(session.id, session.senderToken, session.expires, controller);
    } catch (error) {
      if (!controller.signal.aborted)
        this.peer.fail(error instanceof Error ? error.message : 'Local pairing failed.');
      throw error;
    }
  }
  selectOrigin(origin: string) {
    const state = useApp.getState().localPairing;
    if (!state.origins.includes(origin)) return;
    const parsed = parseLocalPairingLink(state.link);
    if (parsed) this.state({ link: `${origin}/#/receive?lan=${parsed.id}.${parsed.secret}` });
  }
  private async waitForAnswer(
    id: string,
    token: string,
    expires: number,
    controller: AbortController,
  ) {
    try {
      while (!controller.signal.aborted) {
        if (Date.now() >= expires) throw new Error('This QR expired. Create a fresh connection.');
        const result = await request<{ answer: string | null }>(`/sessions/${id}/answer`, {
          token,
          signal: controller.signal,
        });
        controller.signal.throwIfAborted();
        if (result.answer) {
          await this.peer.applyAnswer(result.answer);
          controller.signal.throwIfAborted();
          this.deleteSession();
          return;
        }
        await new Promise<void>((resolve, reject) => {
          const done = () => {
            controller.signal.removeEventListener('abort', abort);
            resolve();
          };
          const timer = setTimeout(done, 500);
          const abort = () => {
            clearTimeout(timer);
            reject(new DOMException('Cancelled', 'AbortError'));
          };
          controller.signal.addEventListener('abort', abort, { once: true });
        });
      }
    } catch (error) {
      if (!controller.signal.aborted)
        this.peer.fail(error instanceof Error ? error.message : 'Local helper stopped responding.');
    }
  }
  join(input: string): Promise<void> {
    if (this.joining?.link === input) return this.joining.promise;
    const promise = this.joinOnce(input);
    this.joining = { link: input, promise };
    // Keep the result while this invitation is displayed, including React's
    // development effect replay. A capability can only be claimed once.
    return promise;
  }
  private async joinOnce(input: string) {
    const link = parseLocalPairingLink(input);
    if (!link || link.origin !== window.location.origin)
      throw new Error('Open this local QR link on the receiver first.');
    if (
      ['gathering', 'waiting', 'connecting', 'connected'].includes(useApp.getState().connection) ||
      ['preparing', 'waiting', 'joining'].includes(useApp.getState().localPairing.status)
    )
      throw new Error('Finish or reset the current connection before scanning another QR.');
    this.peer.disconnect();
    const controller = new AbortController();
    this.controller = controller;
    this.state({ ...EMPTY_LOCAL_PAIRING, status: 'joining' });
    useApp.setState({ pairingOpen: true });
    try {
      const config = await getLocalHelper(controller.signal);
      controller.signal.throwIfAborted();
      if (!config)
        throw new Error(
          'Local helper is unavailable. Keep the sender’s helper running and use the same network.',
        );
      const result = await request<{ offer: string; claimToken: string; expires: number }>(
        `/sessions/${link.id}/claim`,
        { method: 'POST', token: link.secret, signal: controller.signal },
      );
      controller.signal.throwIfAborted();
      // The helper enforces expiry with its own clock; a receiver's clock can differ.
      if (!TOKEN.test(result.claimToken) || !Number.isFinite(result.expires))
        throw new Error('This QR expired. Ask for a fresh connection.');
      const offer = await decodePayload(result.offer);
      if (offer.type !== 'offer') throw new Error('This QR did not contain a sender’s offer.');
      controller.signal.throwIfAborted();
      await this.peer.receive(result.offer, useApp.getState().settings);
      controller.signal.throwIfAborted();
      await request(`/sessions/${link.id}/answer`, {
        method: 'POST',
        token: result.claimToken,
        body: { answer: useApp.getState().localPayload },
        signal: controller.signal,
      });
    } catch (error) {
      if (!controller.signal.aborted)
        this.peer.fail(error instanceof Error ? error.message : 'Local pairing failed.');
      throw error;
    }
  }
}
