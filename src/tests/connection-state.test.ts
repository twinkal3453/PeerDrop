// @vitest-environment node
import { afterEach, expect, it } from 'vitest';
import { PeerConnectionService } from '../services/webrtc/peer-connection.service';
import { encodePayload } from '../services/webrtc/signaling.service';
import { useApp } from '../store/app-store';
afterEach(() => useApp.setState({ connection: 'idle', peerName: '', fingerprint: '' }));
it('preserves an open-channel state when native WebRTC opens before remote-description resolution', async () => {
  const session = crypto.randomUUID();
  const service = new PeerConnectionService();
  Object.assign(service, { session });
  service.pc = {
    signalingState: 'have-local-offer',
    setRemoteDescription: async () => {
      // Models the ordering of the native open callback during the pending promise.
      useApp.setState({ connection: 'connected' });
    },
  } as unknown as RTCPeerConnection;
  const answer = await encodePayload({
    v: 1,
    type: 'answer',
    sdp: 'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 12:34\r\n',
    name: 'Other device',
    session,
    created: Date.now(),
    mode: 'local',
  });
  await service.applyAnswer(answer);
  expect(useApp.getState().connection).toBe('connected');
  expect(useApp.getState().peerName).toBe('Other device');
});
it('calculates the fingerprint once the answer commits, even if the channel opened earlier', async () => {
  const session = crypto.randomUUID();
  const service = new PeerConnectionService();
  const sdp =
    'v=0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=fingerprint:sha-256 12:34\r\n';
  const native = {
    localDescription: { sdp },
    remoteDescription: null as { sdp: string } | null,
    signalingState: 'have-local-offer',
    setRemoteDescription: async (description: RTCSessionDescriptionInit) => {
      useApp.setState({ connection: 'connected' });
      native.remoteDescription = { sdp: description.sdp! };
    },
  };
  Object.assign(service, { session, pc: native });
  const answer = await encodePayload({
    v: 1,
    type: 'answer',
    sdp,
    name: 'Peer',
    session,
    created: Date.now(),
    mode: 'local',
  });
  await service.applyAnswer(answer);
  expect(useApp.getState().fingerprint).toMatch(/^[a-f0-9]{4}( [a-f0-9]{4}){5}$/);
  expect(useApp.getState().connection).toBe('connected');
});
