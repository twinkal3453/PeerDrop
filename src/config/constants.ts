import type { Settings } from '../types';
export const APP_VERSION = '1.0.0';
export const MiB = 1024 * 1024;
export const DEFAULT_SETTINGS: Settings = {
  deviceName: 'My device',
  theme: 'system',
  mode: 'local',
  chunkSize: 16 * 1024,
  maxIncomingBytes: 512 * MiB,
  blobLimitBytes: 128 * MiB,
  connectionTimeout: 60,
  keepHistory: true,
};
export const LIMITS = {
  payload: 96_000,
  control: 8192,
  queue: 200,
  qr: 1800,
  incomingPending: 16,
  bufferHigh: MiB,
  bufferLow: 256 * 1024,
};
export const COPY = {
  tagline: 'A little closer. A lot more connected.',
  privacy: 'Your files take the direct route. Encrypted between devices, never stored on a server.',
  localHelp:
    'Connect both devices to the same network. Firewalls, browser policies or Wi-Fi client isolation can prevent pairing.',
  offlineHelp:
    'A cached app can open offline. Peer connectivity still depends on your network. Keep both tabs open during a transfer.',
};
