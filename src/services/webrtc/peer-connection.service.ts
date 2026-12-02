import type { Settings } from '../../types';
import {
  connectionFingerprint,
  decodePayload,
  encodePayload,
  type ConnectionPayload,
} from './signaling.service';
import { useApp } from '../../store/app-store';
import { errorMessage } from '../../utils/format';
export class PeerConnectionService {
  pc?: RTCPeerConnection;
  channel?: RTCDataChannel;
  private session = '';
  private timer?: ReturnType<typeof setTimeout>;
  private statsTimer?: ReturnType<typeof setInterval>;
  private generation = 0;
  onChannel?: (channel: RTCDataChannel) => void;
  onDisconnect?: () => void;
  private state(patch: Partial<ReturnType<typeof useApp.getState>>) {
    useApp.setState(patch);
  }
  private create(settings: Settings, servers: RTCIceServer[]) {
    this.disconnect(false);
    if (!globalThis.RTCPeerConnection)
      throw new Error(
        'WebRTC is unavailable. Use a current Chrome, Edge, Firefox or Safari browser.',
      );
    const pc = new RTCPeerConnection({ iceServers: settings.mode === 'local' ? [] : servers });
    this.pc = pc;
    this.state({ connection: 'gathering', connectionError: '', fingerprint: '', localPayload: '' });
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === 'failed')
        this.fail(
          'Connection failed. Check the network and firewall, then create a new connection.',
        );
      else if (pc.connectionState === 'disconnected') {
        this.state({
          connection: 'disconnected',
          connectionError: 'Connection interrupted. Transfers were stopped; pair again to retry.',
        });
        this.onDisconnect?.();
      } else if (pc.connectionState === 'connecting') this.state({ connection: 'connecting' });
      else if (pc.connectionState === 'connected') {
        void this.updateStats();
        clearInterval(this.statsTimer);
        this.statsTimer = setInterval(() => void this.updateStats(), 5000);
      }
    };
    pc.ondatachannel = (e) => this.attachChannel(e.channel);
    this.timer = setTimeout(
      () => this.fail('Pairing timed out. Generate a new offer and exchange both payloads again.'),
      settings.connectionTimeout * 1000,
    );
    return pc;
  }
  private attachChannel(channel: RTCDataChannel) {
    if (
      !channel.ordered ||
      channel.maxRetransmits !== null ||
      channel.maxPacketLifeTime !== null ||
      channel.label !== 'peerdrop-v1'
    ) {
      channel.close();
      this.fail('The peer opened an unsupported data channel.');
      return;
    }
    this.channel = channel;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      if (this.channel !== channel) return;
      clearTimeout(this.timer);
      this.state({ connection: 'connected', connectionError: '' });
      this.onChannel?.(channel);
      const pc = this.pc;
      void this.updateFingerprint(pc);
    };
    channel.onclose = () => {
      if (this.channel === channel) {
        this.state({ connection: 'disconnected' });
        this.onDisconnect?.();
      }
    };
    channel.onerror = () => {
      if (this.channel === channel)
        this.fail('The data channel encountered a network error. Reconnect to retry.');
    };
  }
  private async gather(pc: RTCPeerConnection, description: RTCSessionDescriptionInit) {
    await pc.setLocalDescription(description);
    if (pc.iceGatheringState === 'complete') return;
    await new Promise<void>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', check);
        pc.removeEventListener('connectionstatechange', closed);
      };
      const check = () => {
        if (pc.iceGatheringState === 'complete') {
          cleanup();
          resolve();
        }
      };
      const closed = () => {
        if (pc.connectionState === 'closed') {
          cleanup();
          reject(new Error('Connection was cancelled.'));
        }
      };
      const timer = setTimeout(() => {
        cleanup();
        reject(
          new Error(
            'ICE gathering timed out. Check the network or your custom ICE server settings.',
          ),
        );
      }, 15_000);
      pc.addEventListener('icegatheringstatechange', check);
      pc.addEventListener('connectionstatechange', closed);
      check();
    });
  }
  async offer(settings: Settings, servers: RTCIceServer[]) {
    let generation = this.generation;
    try {
      const pc = this.create(settings, servers);
      generation = this.generation;
      this.session = crypto.randomUUID();
      this.attachChannel(pc.createDataChannel('peerdrop-v1', { ordered: true }));
      await this.gather(pc, await pc.createOffer());
      const payload = await this.payload('offer', settings);
      if (generation !== this.generation) return;
      this.state({ localPayload: payload, localRole: 'offer', connection: 'waiting' });
    } catch (error) {
      if (generation === this.generation) this.fail(errorMessage(error));
      throw error;
    }
  }
  async receive(input: string, settings: Settings, servers: RTCIceServer[]) {
    const payload = await decodePayload(input);
    if (payload.type !== 'offer')
      throw new Error('The receiving device needs an offer. Paste the sender’s offer here.');
    if (payload.mode !== settings.mode)
      throw new Error(
        `Both devices must use the same mode. Select ${payload.mode === 'local' ? 'Strict local' : 'Internet'} in Settings.`,
      );
    let generation = this.generation;
    try {
      const pc = this.create(settings, servers);
      generation = this.generation;
      this.session = payload.session;
      this.state({ peerName: payload.name });
      await pc.setRemoteDescription({ type: 'offer', sdp: payload.sdp });
      await this.gather(pc, await pc.createAnswer());
      const answer = await this.payload('answer', settings);
      if (generation !== this.generation) return;
      this.state({ localPayload: answer, localRole: 'answer', connection: 'waiting' });
    } catch (error) {
      if (generation === this.generation) this.fail(errorMessage(error));
      throw error;
    }
  }
  async applyAnswer(input: string) {
    const payload = await decodePayload(input);
    if (payload.type !== 'answer' || payload.session !== this.session)
      throw new Error(
        'This answer belongs to another connection. Use the answer created from your current offer.',
      );
    if (!this.pc || this.pc.signalingState !== 'have-local-offer')
      throw new Error('Create a fresh offer before applying an answer.');
    this.state({ connection: 'connecting', peerName: payload.name });
    // The channel can open before setRemoteDescription resolves on a fast local connection.
    // Set the pending state first so the open event remains the final authority.
    const pc = this.pc;
    await pc.setRemoteDescription({ type: 'answer', sdp: payload.sdp });
    await this.updateFingerprint(pc);
  }
  private async updateFingerprint(pc = this.pc) {
    if (!pc?.localDescription?.sdp || !pc.remoteDescription?.sdp) return;
    try {
      const fingerprint = await connectionFingerprint(
        pc.localDescription.sdp,
        pc.remoteDescription.sdp,
      );
      if (this.pc === pc) this.state({ fingerprint });
    } catch {
      if (this.pc === pc)
        this.state({ fingerprint: 'Unavailable. Open on HTTPS or localhost to verify.' });
    }
  }
  private payload(type: ConnectionPayload['type'], settings: Settings) {
    return encodePayload({
      v: 1,
      type,
      sdp: this.pc!.localDescription!.sdp,
      name: settings.deviceName,
      session: this.session,
      created: Date.now(),
      mode: settings.mode,
    });
  }
  private async updateStats() {
    const pc = this.pc;
    if (!pc) return;
    try {
      const report = await pc.getStats();
      let selected: RTCStats | undefined;
      report.forEach((stat) => {
        if (stat.type === 'transport' && stat.selectedCandidatePairId)
          selected = report.get(stat.selectedCandidatePairId);
      });
      if (!selected)
        report.forEach((stat) => {
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stat.nominated)
            selected = stat;
        });
      const pair = selected as
        (RTCStats & { localCandidateId: string; remoteCandidateId: string }) | undefined;
      if (pair && this.pc === pc) {
        const local = report.get(pair.localCandidateId);
        const remote = report.get(pair.remoteCandidateId);
        this.state({
          connectionType:
            local?.candidateType === 'relay' || remote?.candidateType === 'relay'
              ? 'Relayed (TURN)'
              : 'Direct',
        });
      }
    } catch {
      /* Statistics are optional and unavailable in some browsers. */
    }
  }
  fail(message: string) {
    this.disconnect(false);
    this.state({ connection: 'failed', connectionError: message });
    this.onDisconnect?.();
  }
  disconnect(notify = true) {
    this.generation++;
    clearTimeout(this.timer);
    clearInterval(this.statsTimer);
    if (this.channel) {
      this.channel.onclose = null;
      this.channel.onerror = null;
      this.channel.onopen = null;
      this.channel.close();
    }
    if (this.pc) {
      this.pc.onconnectionstatechange = null;
      this.pc.ondatachannel = null;
      this.pc.close();
    }
    this.pc = undefined;
    this.channel = undefined;
    this.state({
      connection: 'idle',
      localPayload: '',
      localRole: null,
      peerName: '',
      fingerprint: '',
      connectionType: 'Unknown',
    });
    if (notify) this.onDisconnect?.();
  }
}
