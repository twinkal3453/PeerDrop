import { create } from 'zustand';
import { DEFAULT_SETTINGS } from '../config/constants';
import { randomUUID } from '../utils/uuid';
import type { LocalPairingState } from '../services/webrtc/local-pairing.service';
import { storage } from '../services/storage/indexed-db.service';
import type {
  ConnectionStatus,
  HistoryRecord,
  PairingInvitation,
  Settings,
  Transfer,
} from '../types';
interface Toast {
  id: string;
  message: string;
  kind: 'info' | 'error';
}
interface AppState {
  settings: Settings;
  hydrated: boolean;
  history: HistoryRecord[];
  transfers: Transfer[];
  connection: ConnectionStatus;
  peerName: string;
  connectionType: string;
  fingerprint: string;
  localPayload: string;
  localRole: 'offer' | 'answer' | null;
  connectionError: string;
  connectionWarning: string;
  pairingOpen: boolean;
  pairingInvitation?: PairingInvitation;
  localPairing: LocalPairingState;
  toasts: Toast[];
  hydrate: () => Promise<void>;
  updateSettings: (patch: Partial<Settings>) => void;
  updateTransfer: (id: string, patch: Partial<Transfer>) => void;
  addTransfer: (transfer: Transfer) => void;
  archive: (id: string) => void;
  toast: (message: string, kind?: Toast['kind']) => void;
  clearHistory: () => Promise<void>;
}
export const useApp = create<AppState>((set, get) => ({
  settings: DEFAULT_SETTINGS,
  hydrated: false,
  history: [],
  transfers: [],
  connection: 'idle',
  peerName: '',
  connectionType: 'Unknown',
  fingerprint: '',
  localPayload: '',
  localRole: null,
  connectionError: '',
  connectionWarning: '',
  pairingOpen: false,
  localPairing: { link: '', origins: [], expires: 0, status: 'idle' },
  toasts: [],
  async hydrate() {
    try {
      const [settings, history] = await Promise.all([storage.settings(), storage.history()]);
      set({
        settings: { ...DEFAULT_SETTINGS, ...settings, mode: 'local' },
        history: history.sort((a, b) => b.updatedAt - a.updatedAt),
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
      get().toast(
        'Local storage is unavailable. Settings and history will last for this session.',
        'error',
      );
    }
  },
  updateSettings(patch) {
    const settings = { ...get().settings, ...patch, mode: 'local' as const };
    set({ settings });
    void storage
      .saveSettings(settings)
      .catch(() => get().toast('Could not save settings locally.', 'error'));
  },
  addTransfer(transfer) {
    set((s) => ({ transfers: [...s.transfers, transfer] }));
  },
  updateTransfer(id, patch) {
    set((s) => ({ transfers: s.transfers.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  },
  archive(id) {
    const transfer = get().transfers.find((t) => t.id === id);
    if (!transfer || !get().settings.keepHistory) return;
    const { file: _file, url: _url, ...record } = transfer;
    void _file;
    void _url;
    set((s) => ({ history: [record, ...s.history.filter((h) => h.id !== id)].slice(0, 2000) }));
    void storage
      .saveHistory(record)
      .catch(() => get().toast('Could not save transfer history.', 'error'));
  },
  toast(message, kind = 'info') {
    const id = randomUUID();
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, kind }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 6000);
  },
  async clearHistory() {
    await storage.clearHistory();
    set({ history: [] });
  },
}));
