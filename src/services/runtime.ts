import { PeerConnectionService } from './webrtc/peer-connection.service';
import { TransferEngine } from './transfer/transfer-engine.service';
import { LocalPairingService } from './webrtc/local-pairing.service';
import { useApp } from '../store/app-store';
export const peer = new PeerConnectionService();
export const engine = new TransferEngine((message) => peer.fail(message));
export const localPairing = new LocalPairingService(peer, (ids) => engine.start(ids));
peer.onChannel = (channel) => {
  engine.attach(channel, peer.pc?.sctp?.maxMessageSize);
  localPairing.connected();
};
peer.onDisconnect = () => {
  engine.disconnect();
  localPairing.cancel();
};
window.addEventListener('pagehide', () => {
  peer.disconnect();
  for (const t of useApp.getState().transfers) if (t.url) URL.revokeObjectURL(t.url);
});
