import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../config/constants';
import { EMPTY_LOCAL_PAIRING, LocalPairingService } from '../services/webrtc/local-pairing.service';
import type { PeerConnectionService } from '../services/webrtc/peer-connection.service';
import { useApp } from '../store/app-store';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
const config = {
  version: 1,
  sender: true,
  origins: ['http://192.168.1.7:4175'],
  transport: 'http',
};
const session = (last: string) => ({
  id: `00000000-0000-4000-8000-00000000000${last}`,
  senderToken: 's'.repeat(43),
  receiverToken: 'r'.repeat(43),
  expires: Date.now() + 60_000,
  origins: config.origins,
});
const response = (data: unknown) =>
  new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });
let local: LocalPairingService;
const peer = {
  disconnect: vi.fn(() => {
    local?.cancel();
    useApp.setState({ connection: 'idle', localPayload: '' });
  }),
  offer: vi.fn(async () => {
    useApp.setState({ connection: 'waiting', localPayload: 'PD1.offer' });
  }),
  fail: vi.fn(),
  applyAnswer: vi.fn<() => Promise<void>>(async () => undefined),
};
beforeEach(() => {
  vi.clearAllMocks();
  useApp.setState({
    settings: DEFAULT_SETTINGS,
    transfers: [],
    connection: 'idle',
    localPairing: EMPTY_LOCAL_PAIRING,
  });
  local = new LocalPairingService(peer as unknown as PeerConnectionService, vi.fn());
});
afterEach(() => {
  local.cancel();
  vi.unstubAllGlobals();
});

it('reset during helper detection cannot start a late peer or republish the QR', async () => {
  const lookup = deferred<Response>();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => lookup.promise),
  );
  const pending = local.start().catch((error: unknown) => error);
  local.cancel();
  lookup.resolve(response(config));
  expect(await pending).toMatchObject({ name: 'AbortError' });
  expect(peer.offer).not.toHaveBeenCalled();
  expect(peer.fail).not.toHaveBeenCalled();
  expect(useApp.getState().localPairing).toEqual(EMPTY_LOCAL_PAIRING);
});

it('a session response arriving after reset cannot recreate the old QR or begin polling', async () => {
  const creation = deferred<Response>();
  const fetch = vi.fn((url: string) =>
    url.endsWith('/config') ? Promise.resolve(response(config)) : creation.promise,
  );
  vi.stubGlobal('fetch', fetch);
  const pending = local.start().catch((error: unknown) => error);
  await vi.waitFor(() =>
    expect(fetch).toHaveBeenCalledWith('/_peerdrop/sessions', expect.anything()),
  );
  peer.disconnect();
  creation.resolve(response(session('1')));
  expect(await pending).toMatchObject({ name: 'AbortError' });
  expect(useApp.getState().localPairing).toEqual(EMPTY_LOCAL_PAIRING);
  expect(fetch.mock.calls.filter(([url]) => url.endsWith('/answer'))).toHaveLength(0);
  expect(peer.fail).not.toHaveBeenCalled();
});

it('a cancelled answer continuation cannot delete the new session', async () => {
  const applied = deferred<void>();
  peer.applyAnswer.mockImplementationOnce(() => applied.promise);
  let created = 0;
  const deleted: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, options: RequestInit) => {
      if (url.endsWith('/config')) return response(config);
      if (options.method === 'DELETE') {
        deleted.push(url);
        return response({ cancelled: true });
      }
      if (url.endsWith('/sessions')) return response(session(String(++created)));
      if (url.endsWith('/answer'))
        return response({ answer: url.includes(session('1').id) ? 'PD1.answer' : null });
      throw new Error('Unexpected request');
    }),
  );
  await local.start();
  await vi.waitFor(() => expect(peer.applyAnswer).toHaveBeenCalledOnce());
  peer.disconnect();
  await local.start();
  const fresh = useApp.getState().localPairing.link;
  applied.resolve();
  await vi.waitFor(() => expect(deleted).toContain(`/_peerdrop/sessions/${session('1').id}`));
  // Flush the old applyAnswer continuation before inspecting the fresh session.
  await Promise.resolve();
  await Promise.resolve();
  expect(deleted).not.toContain(`/_peerdrop/sessions/${session('2').id}`);
  expect(useApp.getState().localPairing.link).toBe(fresh);
  expect(peer.fail).not.toHaveBeenCalled();
});
