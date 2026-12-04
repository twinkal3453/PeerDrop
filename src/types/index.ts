export type ConnectionMode = 'local' | 'internet';
export interface PairingInvitation {
  input: string;
  type: 'offer' | 'answer';
  mode: ConnectionMode;
  name: string;
}
export type ConnectionStatus =
  'idle' | 'gathering' | 'waiting' | 'connecting' | 'connected' | 'disconnected' | 'failed';
export type TransferStatus =
  'queued' | 'offered' | 'transferring' | 'completed' | 'rejected' | 'cancelled' | 'failed';
export interface Settings {
  deviceName: string;
  theme: 'light' | 'dark' | 'system';
  mode: ConnectionMode;
  chunkSize: number;
  maxIncomingBytes: number;
  blobLimitBytes: number;
  connectionTimeout: number;
  keepHistory: boolean;
}
export interface FileMeta {
  id: string;
  name: string;
  size: number;
  mime: string;
}
export interface Transfer extends FileMeta {
  direction: 'sent' | 'received';
  peer: string;
  status: TransferStatus;
  bytes: number;
  speed: number;
  startedAt: number;
  updatedAt: number;
  endedAt?: number;
  error?: string;
  file?: File;
  url?: string;
  savedToDisk?: boolean;
}
export type HistoryRecord = Omit<Transfer, 'file' | 'url'>;
export interface WritableFile {
  write: (data: BufferSource) => Promise<void>;
  close: () => Promise<void>;
  abort: () => Promise<void>;
}
export interface SaveHandle {
  createWritable: () => Promise<WritableFile>;
}
export interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}
declare global {
  interface Window {
    showSaveFilePicker?: (options: { suggestedName: string }) => Promise<SaveHandle>;
  }
}
