import type { Settings } from '../../types';
import {
  connectionFingerprint,
  decodePayload,
  encodePayload,
  type ConnectionPayload,
} from './signaling.service';
import { useApp } from '../../store/app-store';
import { errorMessage } from '../../utils/format';
import { connectionIceServers, hasTurnServer } from './ice-configuration.service';
import { unwrapPairingInput } from './pairing-links.service';
import { forwardPairingAnswer, listenForPairingAnswers } from './pairing-tabs.service';

const ICE_GATHERING_TIMEOUT_MS = 45_000;

export class PeerConnectionService {
  pc?: RTCPeerConnection;
  channel?: RTCDataChannel;
  private session = '';
  private timer?: ReturnType<typeof setTimeout>;
  private statsTimer?: ReturnType<typeof setInterval>;
  private generation = 0;
  private networkHelp = '';
  private iceError = '';
  private cancelGathering?: (reason?: Error) => void;
  private stopAnswerInbox?: () => void;
  private mode?: Settings['mode'];
  onChannel?: (channel: RTCDataChannel) => void;
  onDisconnect?: () => void;
  private state(patch: Partial<ReturnType<typeof useApp.getState>>) {
    useApp.setState(patch);
  }
  private create(settings: Settings, servers: RTCIceServer[]) {
    const iceServers = connectionIceServers(settings.mode, servers);
    this.disconnect(false);
    if (!globalThis.RTCPeerConnection)
      throw new Error(
        'WebRTC is unavailable. Use a current Chrome, Edge, Firefox or Safari browser.',
      );
    const pc = new RTCPeerConnection({ iceServers });
    this.pc = pc;
    this.mode = settings.mode;
    this.iceError = '';
    this.networkHelp =
      settings.mode === 'local'
        ? 'Check that both devices share a network and that the firewall allows peer connections.'
        : hasTurnServer(iceServers)
          ? 'Check the TURN server address, credentials and firewall on both devices. Keep both tabs open and exchange a fresh offer and answer.'
          : 'STUN alone cannot connect every pair of networks. Add an authenticated TURN server in Settings on both devices, then exchange a fresh offer and answer.';
    this.state({ connection: 'gathering', connectionError: '', fingerprint: '', localPayload: '' });
    pc.onicecandidateerror = (event) => {
      if (this.pc !== pc) return;
      // One endpoint/address can fail while another succeeds. Report only if pairing fails.
      if ([401, 403, 438].includes(event.errorCode))
        this.iceError =
          'The ICE server rejected authentication. Check the TURN username and password.';
      else if (event.errorCode === 701 && !this.iceError)
        this.iceError = 'An ICE server could not be reached. Check its address and network access.';
    };
    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === 'failed') this.fail(this.failureMessage('Connection failed.'));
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
    pc.oniceconnectionstatechange = () => {
      if (this.pc !== pc) return;
      // ICE can fail before the aggregate connection state changes in some browsers.
      if (pc.iceConnectionState === 'failed') this.fail(this.failureMessage('Connection failed.'));
    };
    pc.ondatachannel = (e) => this.attachChannel(e.channel);
    return pc;
  }
  private startPairingTimer(pc: RTCPeerConnection, settings: Settings) {
    clearTimeout(this.timer);
    if (this.pc !== pc || this.channel?.readyState === 'open') return;
    this.timer = setTimeout(
      () =>
        this.pc === pc &&
        this.fail(
          this.failureMessage(
            'Pairing timed out. Exchange both payloads before the pairing timeout, or increase it in Settings.',
          ),
        ),
      settings.connectionTimeout * 1000,
    );
  }
  private failureMessage(reason: string) {
    return [reason, this.iceError, this.networkHelp].filter(Boolean).join(' ');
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
      this.stopAnswerInbox?.();
      this.stopAnswerInbox = undefined;
      this.state({
        connection: 'connected',
        connectionError: '',
        connectionWarning: '',
        pairingInvitation: undefined,
      });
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
  private async gather(
    pc: RTCPeerConnection,
    description: RTCSessionDescriptionInit,
    mode: Settings['mode'],
  ) {
    await pc.setLocalDescription(description);
    if (this.pc !== pc) throw new Error('Connection was cancelled.');
    const snapshot = (partial = false) => {
      const sdp = pc.localDescription?.sdp ?? '';
      const candidates = sdp.match(/^a=candidate:.*\btyp (?:host|srflx|prflx|relay)\b.*$/gim) ?? [];
      if (partial && !candidates.length)
        throw new Error(
          this.failureMessage(
            'No connection addresses were gathered within 45 seconds. Check browser WebRTC access and whether this network can reach your STUN/TURN servers.',
          ),
        );
      const warning = [
        partial
          ? 'Some network checks did not finish within 45 seconds. This payload uses only the addresses found so far; late addresses will not be shared. If pairing fails, check your server settings and create a fresh connection.'
          : '',
        mode === 'internet' &&
        !candidates.some((candidate) => /\btyp (?:srflx|relay)\b/i.test(candidate))
          ? 'No STUN-discovered address or TURN relay was found. Your network may block STUN. Pairing across different networks may need authenticated TURN; use your provider’s TCP/TLS endpoint if UDP is blocked.'
          : '',
      ]
        .filter(Boolean)
        .join(' ');
      this.state({ connectionWarning: warning });
      return sdp;
    };
    if (pc.iceGatheringState === 'complete') return snapshot();
    return new Promise<string>((resolve, reject) => {
      const cleanup = () => {
        clearTimeout(timer);
        pc.removeEventListener('icegatheringstatechange', check);
        pc.removeEventListener('connectionstatechange', closed);
        if (this.cancelGathering === cancel) this.cancelGathering = undefined;
      };
      const finish = (partial = false) => {
        cleanup();
        try {
          resolve(snapshot(partial));
        } catch (error) {
          reject(error);
        }
      };
      const cancel = (reason = new Error('Connection was cancelled.')) => {
        cleanup();
        reject(reason);
      };
      const check = () => {
        if (this.pc !== pc || pc.connectionState === 'closed') cancel();
        else if (pc.iceGatheringState === 'complete') finish();
      };
      const closed = () => {
        if (pc.connectionState === 'closed') cancel();
      };
      const timer = setTimeout(() => {
        if (this.pc !== pc || pc.connectionState === 'closed') cancel();
        else finish(pc.iceGatheringState !== 'complete');
      }, ICE_GATHERING_TIMEOUT_MS);
      this.cancelGathering = cancel;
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
      const sdp = await this.gather(pc, await pc.createOffer(), settings.mode);
      if (generation !== this.generation) return;
      const payload = await this.payload('offer', settings, sdp);
      if (generation !== this.generation) return;
      this.state({ localPayload: payload, localRole: 'offer', connection: 'waiting' });
      this.startPairingTimer(pc, settings);
      this.stopAnswerInbox = listenForPairingAnswers(async (input) => {
        const payload = await decodePayload(input);
        if (this.pc !== pc || !this.matchesCurrentOffer(payload)) return false;
        this.stageInvitation(payload, input);
        return true;
      });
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
      const sdp = await this.gather(pc, await pc.createAnswer(), settings.mode);
      if (generation !== this.generation) return;
      const answer = await this.payload('answer', settings, sdp);
      if (generation !== this.generation) return;
      this.state({ localPayload: answer, localRole: 'answer', connection: 'waiting' });
      this.startPairingTimer(pc, settings);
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
    if (this.mode && payload.mode !== this.mode)
      throw new Error(
        'This answer uses a different connection mode. Exchange a fresh offer and answer.',
      );
    this.state({ connection: 'connecting', peerName: payload.name });
    // The channel can open before setRemoteDescription resolves on a fast local connection.
    // Set the pending state first so the open event remains the final authority.
    const pc = this.pc;
    await pc.setRemoteDescription({ type: 'answer', sdp: payload.sdp });
    await this.updateFingerprint(pc);
  }
  private matchesCurrentOffer(payload: ConnectionPayload) {
    return (
      payload.type === 'answer' &&
      payload.session === this.session &&
      this.pc?.signalingState === 'have-local-offer' &&
      (!this.mode || payload.mode === this.mode)
    );
  }
  private stageInvitation(payload: ConnectionPayload, input: string) {
    const state = useApp.getState();
    if (
      payload.type === 'offer' &&
      (['gathering', 'waiting', 'connecting', 'connected'].includes(state.connection) ||
        state.transfers.some((transfer) => ['offered', 'transferring'].includes(transfer.status)))
    )
      throw new Error('Finish or reset your current connection before opening another offer.');
    if (payload.type === 'answer' && !this.matchesCurrentOffer(payload))
      throw new Error(
        'Open the sender’s original PeerDrop tab and scan or paste this answer there. Keep that tab open; an offer cannot be restored after reload.',
      );
    this.state({
      pairingInvitation: {
        input,
        type: payload.type,
        mode: payload.mode,
        name: payload.name.replace(/\p{Cc}/gu, ' ').trim() || 'Other device',
      },
      pairingOpen: true,
      connectionError: '',
    });
  }
  async importInvitation(input: string, signal?: AbortSignal) {
    const generation = this.generation;
    const payload = await decodePayload(input);
    if (signal?.aborted || generation !== this.generation) return 'cancelled';
    const raw = unwrapPairingInput(input).payload;
    if (payload.type === 'answer' && !this.matchesCurrentOffer(payload)) {
      const forwarded = await forwardPairingAnswer(raw, signal);
      if (signal?.aborted || generation !== this.generation) return 'cancelled';
      if (forwarded) return 'forwarded';
    }
    this.stageInvitation(payload, raw);
    return 'review';
  }
  useInvitationMode() {
    const state = useApp.getState();
    const invitation = state.pairingInvitation;
    if (
      !invitation ||
      invitation.type !== 'offer' ||
      ['gathering', 'waiting', 'connecting', 'connected'].includes(state.connection)
    )
      throw new Error('Reset pairing before changing connection mode.');
    state.updateSettings({ mode: invitation.mode });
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
  private payload(type: ConnectionPayload['type'], settings: Settings, sdp: string) {
    return encodePayload({
      v: 1,
      type,
      sdp,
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
    this.cancelGathering?.(new Error(message));
    this.disconnect(false);
    this.state({ connection: 'failed', connectionError: message });
    this.onDisconnect?.();
  }
  disconnect(notify = true) {
    this.generation++;
    this.cancelGathering?.();
    this.stopAnswerInbox?.();
    this.stopAnswerInbox = undefined;
    this.mode = undefined;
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
      this.pc.oniceconnectionstatechange = null;
      this.pc.ondatachannel = null;
      this.pc.onicecandidateerror = null;
      this.pc.close();
    }
    this.pc = undefined;
    this.channel = undefined;
    this.state({
      connection: 'idle',
      connectionError: '',
      connectionWarning: '',
      localPayload: '',
      localRole: null,
      pairingInvitation: undefined,
      peerName: '',
      fingerprint: '',
      connectionType: 'Unknown',
    });
    if (notify) this.onDisconnect?.();
  }
}
