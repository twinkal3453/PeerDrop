import { PeerConnectionService } from './webrtc/peer-connection.service';
import { TransferEngine } from './transfer/transfer-engine.service';
import { useApp } from '../store/app-store';
export const peer = new PeerConnectionService();
export const engine = new TransferEngine((message) => peer.fail(message));
peer.onChannel = (channel) => engine.attach(channel, peer.pc?.sctp?.maxMessageSize);
peer.onDisconnect = () => engine.disconnect();
// TURN credentials deliberately remain in memory and never enter persisted settings.
let iceServers: RTCIceServer[] = [];
export const getIceServers = () => iceServers;
export function setIceServers(input: string) {
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch {
    throw new Error('Enter valid JSON: an array of ICE server objects.');
  }
  if (!Array.isArray(value) || value.length > 8)
    throw new Error('Configure at most eight ICE servers.');
  for (const item of value) {
    if (!item || typeof item !== 'object') throw new Error('Invalid ICE server.');
    const urls = typeof item.urls === 'string' ? [item.urls] : item.urls;
    if (
      !Array.isArray(urls) ||
      !urls.length ||
      urls.length > 8 ||
      urls.some(
        (url: unknown) => typeof url !== 'string' || !/^(stun|stuns|turn|turns):[^\s]+$/.test(url),
      )
    )
      throw new Error('ICE URLs must begin with stun:, stuns:, turn: or turns:.');
    if (
      (item.username !== undefined &&
        (typeof item.username !== 'string' || item.username.length > 500)) ||
      (item.credential !== undefined &&
        (typeof item.credential !== 'string' || item.credential.length > 1000))
    )
      throw new Error('Invalid ICE credentials.');
  }
  iceServers = value as RTCIceServer[];
}
window.addEventListener('pagehide', () => {
  peer.disconnect();
  for (const t of useApp.getState().transfers) if (t.url) URL.revokeObjectURL(t.url);
});
