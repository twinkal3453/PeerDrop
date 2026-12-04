// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../config/constants';
import { PeerConnectionService } from '../services/webrtc/peer-connection.service';
import { decodePayload, encodePayload } from '../services/webrtc/signaling.service';
import { useApp } from '../store/app-store';
import {
  DEFAULT_STUN_URL,
  getIceServers,
  resetIceServers,
} from '../services/webrtc/ice-configuration.service';

const sdp =
  'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 12:34\r\n';
const settings = { ...DEFAULT_SETTINGS, mode: 'internet' as const };
const offer = () =>
  encodePayload({
    v: 1,
    type: 'offer',
    sdp,
    name: 'Sender',
    session: crypto.randomUUID(),
    created: Date.now(),
    mode: 'internet',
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
  resetIceServers();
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
  resetIceServers();
  vi.unstubAllGlobals();
  useApp.setState({ connection: 'idle', connectionError: '' });
});

it('rejects both Internet pairing entry points after servers were explicitly cleared', async () => {
  await expect(service.offer(settings, [])).rejects.toThrow('Internet setup required');
  expect(service.pc).toBeUndefined();
  expect(useApp.getState().localPayload).toBe('');
  await expect(service.receive(await offer(), settings, [])).rejects.toThrow(
    'Internet setup required',
  );
  expect(service.pc).toBeUndefined();
});

it.each(['offer', 'answer'] as const)(
  'passes the default Google STUN server to Internet %s creation without manual setup',
  async (role) => {
    if (role === 'offer') await service.offer(settings, getIceServers());
    else await service.receive(await offer(), settings, getIceServers());
    expect((service.pc as unknown as NativePeerStub).configuration.iceServers).toEqual([
      { urls: [DEFAULT_STUN_URL] },
    ]);
    expect((await decodePayload(useApp.getState().localPayload)).mode).toBe('internet');
    expect(useApp.getState().connection).toBe('waiting');
  },
);

it.each(['offer', 'answer'] as const)(
  'uses the supplied TURN configuration to create an Internet %s',
  async (role) => {
    const servers = [
      { urls: 'turns:example.org:5349?transport=tcp', username: 'user', credential: 'secret' },
    ];
    if (role === 'offer') await service.offer(settings, servers);
    else await service.receive(await offer(), settings, servers);
    const pc = service.pc as unknown as NativePeerStub;
    expect(pc.configuration.iceServers).toEqual([{ ...servers[0], urls: [servers[0].urls] }]);
    const payload = await decodePayload(useApp.getState().localPayload);
    expect(payload.mode).toBe('internet');
    expect(payload.type).toBe(role);
    expect(JSON.stringify(payload)).not.toContain('secret');
    expect(useApp.getState().connection).toBe('waiting');
  },
);

it('keeps Strict local free of user-configured external ICE servers', async () => {
  await service.offer(DEFAULT_SETTINGS, [{ urls: 'stun:example.org:3478' }]);
  expect((service.pc as unknown as NativePeerStub).configuration.iceServers).toEqual([]);
});

it('keeps trying after an ICE endpoint error and explains TURN fallback only on failure', async () => {
  await service.offer(settings, [{ urls: 'stun:example.org:3478' }]);
  const pc = service.pc as unknown as NativePeerStub;
  pc.onicecandidateerror?.({ errorCode: 701 });
  expect(useApp.getState().connection).toBe('waiting');
  pc.connectionState = 'failed';
  pc.onconnectionstatechange?.();
  expect(useApp.getState().connectionError).toContain('could not be reached');
  expect(useApp.getState().connectionError).toContain('Add an authenticated TURN server');
  expect(service.pc).toBeUndefined();
});

it('reports TURN authentication failure without exposing credentials', async () => {
  await service.offer(settings, [
    { urls: 'turn:example.org:3478', username: 'private-user', credential: 'private-password' },
  ]);
  const pc = service.pc as unknown as NativePeerStub;
  pc.onicecandidateerror?.({ errorCode: 401 });
  pc.connectionState = 'failed';
  pc.onconnectionstatechange?.();
  expect(useApp.getState().connectionError).toContain('rejected authentication');
  expect(useApp.getState().connectionError).not.toContain('private-user');
  expect(useApp.getState().connectionError).not.toContain('private-password');
});

it('handles ICE failure before the aggregate connection state changes and releases the session', async () => {
  await service.offer(settings, getIceServers());
  const pc = service.pc as unknown as NativePeerStub;
  const channel = service.channel!;
  const closePeer = vi.spyOn(pc, 'close');
  const disconnected = vi.fn();
  service.onDisconnect = disconnected;
  pc.iceConnectionState = 'failed';
  pc.oniceconnectionstatechange?.();

  expect(pc.connectionState).toBe('new');
  expect(useApp.getState().connection).toBe('failed');
  expect(useApp.getState().connectionError).toContain('Add an authenticated TURN server');
  expect(useApp.getState().localPayload).toBe('');
  expect(service.pc).toBeUndefined();
  expect(channel.close).toHaveBeenCalledOnce();
  expect(closePeer).toHaveBeenCalledOnce();
  expect(disconnected).toHaveBeenCalledOnce();
  expect(pc.oniceconnectionstatechange).toBeNull();
});

it('uses TURN-specific recovery for ICE failure after a relay was configured', async () => {
  await service.offer(settings, [
    { urls: 'turns:example.org:5349?transport=tcp', username: 'user', credential: 'secret' },
  ]);
  const pc = service.pc as unknown as NativePeerStub;
  pc.iceConnectionState = 'checking';
  pc.oniceconnectionstatechange?.();
  expect(useApp.getState().connection).toBe('waiting');
  pc.iceConnectionState = 'failed';
  pc.oniceconnectionstatechange?.();
  expect(useApp.getState().connectionError).toContain('Check the TURN server address');
  expect(useApp.getState().connectionError).not.toContain('Add an authenticated TURN server');
});

it('keeps local ICE failure guidance independent of Internet server configuration', async () => {
  await service.offer(DEFAULT_SETTINGS, getIceServers());
  const pc = service.pc as unknown as NativePeerStub;
  pc.iceConnectionState = 'failed';
  pc.oniceconnectionstatechange?.();
  expect(useApp.getState().connectionError).toContain('both devices share a network');
  expect(useApp.getState().connectionError).not.toContain('TURN');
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
    mode: 'internet',
    name: 'Sender',
  });
  service.useInvitationMode();
  expect(useApp.getState().settings.mode).toBe('internet');
  expect(service.pc).toBeUndefined();
});

it('does not let a new offer replace an active pairing', async () => {
  await service.offer(settings, getIceServers());
  const pc = service.pc;
  const original = useApp.getState().localPayload;
  await expect(service.importInvitation(await offer())).rejects.toThrow('Finish or reset');
  expect(service.pc).toBe(pc);
  expect(useApp.getState().localPayload).toBe(original);
});

it('stages an answer for explicit review before applying it', async () => {
  await service.offer(settings, getIceServers());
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

it('rejects answers that change the original offer mode', async () => {
  await service.offer(settings, getIceServers());
  const pc = service.pc as unknown as NativePeerStub;
  const nativeApply = vi.spyOn(pc, 'setRemoteDescription');
  const local = await decodePayload(useApp.getState().localPayload);
  const input = await encodePayload({ ...local, type: 'answer', mode: 'local' });
  await expect(service.applyAnswer(input)).rejects.toThrow('different connection mode');
  expect(nativeApply).not.toHaveBeenCalled();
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
  await service.offer(settings, getIceServers());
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
