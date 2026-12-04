// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../config/constants';
import { PeerConnectionService } from '../services/webrtc/peer-connection.service';
import { getIceServers } from '../services/webrtc/ice-configuration.service';
import { decodePayload, encodePayload } from '../services/webrtc/signaling.service';
import { useApp } from '../store/app-store';

const baseSdp =
  'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 12:34\r\n';
const host = 'a=candidate:1 1 UDP 2122260223 192.168.1.5 50000 typ host\r\n';
const publicAddress =
  'a=candidate:2 1 UDP 1686052607 203.0.113.5 50001 typ srflx raddr 192.168.1.5 rport 50000\r\n';
const settings = { ...DEFAULT_SETTINGS, mode: 'internet' as const, connectionTimeout: 30 };

class GatheringPeer extends EventTarget {
  static instances: GatheringPeer[] = [];
  connectionState = 'new';
  iceConnectionState = 'new';
  iceGatheringState = 'gathering';
  localDescription?: RTCSessionDescriptionInit;
  oniceconnectionstatechange?: () => void;
  constructor() {
    super();
    GatheringPeer.instances.push(this);
  }
  createDataChannel() {
    return {
      label: 'peerdrop-v1',
      ordered: true,
      maxRetransmits: null,
      maxPacketLifeTime: null,
      readyState: 'connecting',
      close: vi.fn(),
    };
  }
  async createOffer() {
    return { type: 'offer', sdp: baseSdp };
  }
  async createAnswer() {
    return { type: 'answer', sdp: baseSdp };
  }
  async setLocalDescription(description: RTCSessionDescriptionInit) {
    this.localDescription = { ...description, sdp: baseSdp + host + publicAddress };
  }
  async setRemoteDescription() {}
  complete() {
    this.iceGatheringState = 'complete';
    this.dispatchEvent(new Event('icegatheringstatechange'));
  }
  close() {
    this.connectionState = 'closed';
    // Native close() need not dispatch a connectionstatechange event.
  }
}

let service: PeerConnectionService;
beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('RTCPeerConnection', GatheringPeer);
  vi.stubGlobal('CompressionStream', undefined);
  GatheringPeer.instances = [];
  service = new PeerConnectionService();
  useApp.setState({
    connection: 'idle',
    connectionError: '',
    connectionWarning: '',
    localPayload: '',
  });
});
afterEach(() => {
  service.disconnect(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function begin(role: 'offer' | 'answer', mode: 'local' | 'internet' = 'internet') {
  const input = await encodePayload({
    v: 1,
    type: 'offer',
    sdp: baseSdp + host + publicAddress,
    name: 'Sender',
    session: crypto.randomUUID(),
    created: Date.now(),
    mode,
  });
  const pending =
    role === 'offer'
      ? service.offer({ ...settings, mode }, getIceServers())
      : service.receive(input, { ...settings, mode }, getIceServers());
  await vi.advanceTimersByTimeAsync(0);
  return { pc: GatheringPeer.instances.at(-1)!, pending };
}

it.each(['offer', 'answer'] as const)(
  'allows %s gathering to finish after the old 15-second cutoff',
  async (role) => {
    const { pc, pending } = await begin(role);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(useApp.getState().connection).toBe('gathering');
    expect(useApp.getState().localPayload).toBe('');
    pc.complete();
    await pending;
    expect(useApp.getState().connection).toBe('waiting');
    expect(useApp.getState().connectionWarning).toBe('');
    const payload = await decodePayload(useApp.getState().localPayload);
    expect(payload.type).toBe(role);
    expect(payload.sdp).toContain(publicAddress);
  },
);

it.each(['offer', 'answer'] as const)(
  'preserves a partial %s at the gathering deadline with a warning',
  async (role) => {
    const { pc, pending } = await begin(role);
    const remove = vi.spyOn(pc, 'removeEventListener');
    await vi.advanceTimersByTimeAsync(44_999);
    expect(useApp.getState().connection).toBe('gathering');
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    const payload = useApp.getState().localPayload;
    expect(useApp.getState().connection).toBe('waiting');
    expect(useApp.getState().connectionError).toBe('');
    expect(useApp.getState().connectionWarning).toContain('Some network checks did not finish');
    expect(useApp.getState().connectionWarning).not.toContain('No STUN-discovered');
    expect((await decodePayload(payload)).sdp).toBe(baseSdp + host + publicAddress);
    expect(remove).toHaveBeenCalledWith('icegatheringstatechange', expect.any(Function));
    expect(remove).toHaveBeenCalledWith('connectionstatechange', expect.any(Function));
    pc.localDescription!.sdp += 'a=candidate:late 1 UDP 1 203.0.113.6 50002 typ srflx\r\n';
    pc.complete();
    expect(useApp.getState().localPayload).toBe(payload);
    expect(useApp.getState().connectionWarning).toContain('late addresses will not be shared');
  },
);

it('gives manual exchange its full configured timeout after gathering', async () => {
  const { pending } = await begin('answer');
  await vi.advanceTimersByTimeAsync(45_000);
  await pending;
  await vi.advanceTimersByTimeAsync(29_999);
  expect(useApp.getState().connection).toBe('waiting');
  await vi.advanceTimersByTimeAsync(1);
  expect(useApp.getState().connection).toBe('failed');
  expect(useApp.getState().connectionError).toContain('Pairing timed out');
});

it.each([false, true])(
  'explains host-only Internet candidates when gathering is partial=%s',
  async (partial) => {
    const { pc, pending } = await begin('answer');
    pc.localDescription!.sdp = baseSdp + host;
    if (partial) await vi.advanceTimersByTimeAsync(45_000);
    else pc.complete();
    await pending;
    expect(useApp.getState().connection).toBe('waiting');
    expect(useApp.getState().connectionWarning).toContain(
      'No STUN-discovered address or TURN relay',
    );
    expect(useApp.getState().connectionWarning).toContain('TCP/TLS');
    expect((await decodePayload(useApp.getState().localPayload)).sdp).toBe(baseSdp + host);
  },
);

it('retains gathered TURN relay candidates without a host-only warning', async () => {
  const { pc, pending } = await begin('answer');
  const relay =
    'a=candidate:3 1 UDP 1 203.0.113.8 50003 typ relay raddr 192.168.1.5 rport 50000\r\n';
  pc.localDescription!.sdp = baseSdp + host + relay;
  await vi.advanceTimersByTimeAsync(45_000);
  await pending;
  expect((await decodePayload(useApp.getState().localPayload)).sdp).toContain(relay);
  expect(useApp.getState().connectionWarning).not.toContain('No STUN-discovered');
});

it('keeps local candidate warnings independent of external servers', async () => {
  const { pc, pending } = await begin('answer', 'local');
  pc.localDescription!.sdp = baseSdp + host;
  await vi.advanceTimersByTimeAsync(45_000);
  await pending;
  expect(useApp.getState().connection).toBe('waiting');
  expect(useApp.getState().connectionWarning).toContain('Some network checks did not finish');
  expect(useApp.getState().connectionWarning).not.toContain('STUN');
});

it('rejects a timed-out answer with no gathered candidates rather than producing an empty payload', async () => {
  const { pc, pending } = await begin('answer');
  const result = pending.catch((error: unknown) => error);
  pc.localDescription!.sdp = baseSdp;
  await vi.advanceTimersByTimeAsync(45_000);
  expect(await result).toBeInstanceOf(Error);
  expect(useApp.getState().connectionError).toContain('No connection addresses were gathered');
  expect(useApp.getState().connection).toBe('failed');
  expect(useApp.getState().localPayload).toBe('');
  expect(service.pc).toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

it('cancels gathering immediately without relying on close events and clears its listeners', async () => {
  const { pc, pending } = await begin('answer');
  const result = pending.catch((error: unknown) => error);
  const remove = vi.spyOn(pc, 'removeEventListener');
  service.disconnect();
  expect(await result).toMatchObject({ message: 'Connection was cancelled.' });
  expect(vi.getTimerCount()).toBe(0);
  expect(remove).toHaveBeenCalledWith('icegatheringstatechange', expect.any(Function));
  pc.complete();
  expect(useApp.getState().connection).toBe('idle');
  expect(useApp.getState().localPayload).toBe('');
});

it('preserves the actual ICE failure reason when aborting answer gathering', async () => {
  const { pc, pending } = await begin('answer');
  const result = pending.catch((error: unknown) => error);
  pc.iceConnectionState = 'failed';
  pc.oniceconnectionstatechange?.();
  expect(await result).toMatchObject({ message: expect.stringContaining('Connection failed.') });
  expect(useApp.getState().connection).toBe('failed');
  expect(useApp.getState().connectionError).toContain('Add an authenticated TURN server');
  expect(vi.getTimerCount()).toBe(0);
});

it('prevents a cancelled generation from overwriting a new connection', async () => {
  const first = await begin('offer');
  const result = first.pending.catch((error: unknown) => error);
  const second = await begin('offer');
  expect(await result).toBeInstanceOf(Error);
  first.pc.complete();
  expect(useApp.getState().connection).toBe('gathering');
  expect(useApp.getState().localPayload).toBe('');
  second.pc.complete();
  await second.pending;
  expect(useApp.getState().connection).toBe('waiting');
  expect(useApp.getState().connectionWarning).toBe('');
});
