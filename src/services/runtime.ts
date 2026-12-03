import { PeerConnectionService } from './webrtc/peer-connection.service';
import { TransferEngine } from './transfer/transfer-engine.service';
import { useApp } from '../store/app-store';
export const peer = new PeerConnectionService();
export const engine = new TransferEngine((message) => peer.fail(message));
peer.onChannel = (channel) => engine.attach(channel, peer.pc?.sctp?.maxMessageSize);
peer.onDisconnect = () => engine.disconnect();
export { getIceServers, resetIceServers, setIceServers } from './webrtc/ice-configuration.service';
window.addEventListener('pagehide', () => {
  peer.disconnect();
  for (const t of useApp.getState().transfers) if (t.url) URL.revokeObjectURL(t.url);
});
