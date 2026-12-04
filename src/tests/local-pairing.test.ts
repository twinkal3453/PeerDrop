// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../config/constants';
import { PeerConnectionService } from '../services/webrtc/peer-connection.service';
import { decodePayload, encodePayload } from '../services/webrtc/signaling.service';
import { useApp } from '../store/app-store';

const sdp =
  'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 12:34\r\n';
const settings = DEFAULT_SETTINGS;
const offer = () =>
  encodePayload({
    v: 1,
    type: 'offer',
    sdp,
    name: 'Sender',
    session: crypto.randomUUID(),
    created: Date.now(),
    mode: 'local',
  });

class NativePeerStub {
  configuration: RTCConfiguration;
  connectionState = 'new';
  iceConnectionState = 'new';
  iceGatheringState = 'complete';
  signalingState = 'stable';
  localDescription?: RTCSessionDescriptionInit;
  onicecandidateerror?: (event: { errorCode: number }) => void;
  onconnectionstatechange?: () => void;
  oniceconnectionstatechange?: () => void;
  constructor(configuration: RTCConfiguration) {
    this.configuration = configuration;
  }
  createDataChannel() {
    return {
      label: 'peerdrop-v1',
      ordered: true,
      maxRetransmits: null,
      maxPacketLifeTime: null,
      close: vi.fn(),
    };
  }
  async createOffer() {
    return { type: 'offer', sdp };
  }
  async createAnswer() {
    return { type: 'answer', sdp };
  }
  async setLocalDescription(description: RTCSessionDescriptionInit) {
    this.localDescription = description;
    this.signalingState = description.type === 'offer' ? 'have-local-offer' : 'stable';
  }
  async setRemoteDescription(description: RTCSessionDescriptionInit) {
    this.signalingState = description.type === 'offer' ? 'have-remote-offer' : 'stable';
  }
  close() {}
}

let service: PeerConnectionService;
beforeEach(() => {
  service = new PeerConnectionService();
  vi.stubGlobal('RTCPeerConnection', NativePeerStub);
  useApp.setState({
    settings: DEFAULT_SETTINGS,
    transfers: [],
    pairingInvitation: undefined,
    pairingOpen: false,
  });
});
afterEach(() => {
  service.disconnect(false);
  vi.unstubAllGlobals();
  useApp.setState({ connection: 'idle', connectionError: '' });
});

it.each(['offer', 'answer'] as const)(
  'always creates a local %s with no external ICE servers',
  async (role) => {
    // Simulate legacy persisted preferences: even these cannot enable external ICE.
    const legacy = { ...settings, mode: 'internet' } as unknown as typeof settings;
    if (role === 'offer') await service.offer(legacy);
    else await service.receive(await offer(), legacy);
    expect((service.pc as unknown as NativePeerStub).configuration.iceServers).toEqual([]);
    expect((await decodePayload(useApp.getState().localPayload)).mode).toBe('local');
  },
);

it('releases the entire session when ICE fails before the aggregate connection state', async () => {
  await service.offer(settings);
  const pc = service.pc as unknown as NativePeerStub;
  const channel = service.channel!;
  const close = vi.spyOn(pc, 'close');
  service.onDisconnect = vi.fn();
  pc.iceConnectionState = 'failed';
  pc.oniceconnectionstatechange?.();
  expect(useApp.getState().connection).toBe('failed');
  expect(useApp.getState().connectionError).toContain('same network');
  expect(useApp.getState().connectionError).not.toMatch(/STUN|TURN/);
  expect(service.pc).toBeUndefined();
  expect(channel.close).toHaveBeenCalledOnce();
  expect(close).toHaveBeenCalledOnce();
  expect(service.onDisconnect).toHaveBeenCalledOnce();
});

it('reviews an imported offer without starting WebRTC or changing connection mode', async () => {
  const input = await offer();
  expect(await service.importInvitation(input)).toBe('review');
  expect(service.pc).toBeUndefined();
  expect(useApp.getState().connection).toBe('idle');
  expect(useApp.getState().settings.mode).toBe('local');
  expect(useApp.getState().pairingInvitation).toMatchObject({
    input,
    type: 'offer',
    mode: 'local',
    name: 'Sender',
  });
  expect(service.pc).toBeUndefined();
});

it('does not let a new offer replace an active pairing', async () => {
  await service.offer(settings);
  const pc = service.pc;
  const original = useApp.getState().localPayload;
  await expect(service.importInvitation(await offer())).rejects.toThrow('Finish or reset');
  expect(service.pc).toBe(pc);
  expect(useApp.getState().localPayload).toBe(original);
});

it('stages an answer for explicit review before applying it', async () => {
  await service.offer(settings);
  const pc = service.pc as unknown as NativePeerStub;
  const nativeApply = vi.spyOn(pc, 'setRemoteDescription');
  const local = await decodePayload(useApp.getState().localPayload);
  const input = await encodePayload({ ...local, type: 'answer', name: 'Receiver' });
  expect(await service.importInvitation(input)).toBe('review');
  expect(nativeApply).not.toHaveBeenCalled();
  expect(useApp.getState().connection).toBe('waiting');
  expect(useApp.getState().pairingInvitation?.type).toBe('answer');
  await service.applyAnswer(input);
  expect(nativeApply).toHaveBeenCalledOnce();
});

it('rejects legacy Internet offers before creating a native peer', async () => {
  const local = await decodePayload(await offer());
  const input =
    'PD1.' + Buffer.from(JSON.stringify({ ...local, mode: 'internet' })).toString('base64url');
  await expect(service.receive(input, settings)).rejects.toThrow(
    'Internet pairing is no longer supported',
  );
  expect(service.pc).toBeUndefined();
});

it('ignores a cancelled invitation import', async () => {
  const controller = new AbortController();
  const input = await offer();
  controller.abort();
  expect(await service.importInvitation(input, controller.signal)).toBe('cancelled');
  expect(useApp.getState().pairingInvitation).toBeUndefined();
  expect(service.pc).toBeUndefined();
});

it('hands an answer to its original same-origin tab without automatically connecting', async () => {
  await service.offer(settings);
  const pc = service.pc as unknown as NativePeerStub;
  const nativeApply = vi.spyOn(pc, 'setRemoteDescription');
  const local = await decodePayload(useApp.getState().localPayload);
  const input = await encodePayload({ ...local, type: 'answer', name: 'Receiver' });
  const newTab = new PeerConnectionService();
  try {
    expect(await newTab.importInvitation(input)).toBe('forwarded');
    expect(useApp.getState().pairingInvitation).toMatchObject({ input, type: 'answer' });
    expect(useApp.getState().connection).toBe('waiting');
    expect(nativeApply).not.toHaveBeenCalled();
  } finally {
    newTab.disconnect(false);
  }
});

it('gives manual fallback when an answer opens without an original tab and tab channels are unavailable', async () => {
  vi.stubGlobal('BroadcastChannel', undefined);
  const decoded = await decodePayload(await offer());
  const input = await encodePayload({ ...decoded, type: 'answer' });
  await expect(service.importInvitation(input)).rejects.toThrow('original PeerDrop tab');
  expect(service.pc).toBeUndefined();
  expect(useApp.getState().pairingInvitation).toBeUndefined();
});
