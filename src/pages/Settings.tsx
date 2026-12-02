import { useCallback, useState } from 'react';
import {
  Check,
  Globe2,
  HardDrive,
  Info,
  Monitor,
  Moon,
  ShieldCheck,
  Sun,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useApp } from '../store/app-store';
import { engine, peer, setIceServers } from '../services/runtime';
import { storage } from '../services/storage/indexed-db.service';
import { DEFAULT_SETTINGS, MiB } from '../config/constants';
import { Modal } from '../components/ui/Modal';
import { errorMessage } from '../utils/format';
export default function Settings() {
  const { settings, updateSettings, toast, connection } = useApp();
  const [name, setName] = useState(settings.deviceName);
  const [ice, setIce] = useState('[]');
  const [confirm, setConfirm] = useState(false);
  const close = useCallback(() => setConfirm(false), []);
  const modeLocked = !['idle', 'disconnected', 'failed'].includes(connection);
  const clear = async () => {
    try {
      peer.disconnect();
      for (const t of [...useApp.getState().transfers]) engine.remove(t.id);
      await storage.clearAll();
      useApp.setState({ settings: DEFAULT_SETTINGS, history: [], transfers: [] });
      setName(DEFAULT_SETTINGS.deviceName);
      setIce('[]');
      setIceServers('[]');
      close();
      toast('Local application data has been cleared.');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  const compatible = [
    ['WebRTC', typeof RTCPeerConnection !== 'undefined'],
    ['Camera', !!navigator.mediaDevices?.getUserMedia],
    ['Clipboard', !!navigator.clipboard],
    ['IndexedDB', !!window.indexedDB],
    ['Direct to disk', !!window.showSaveFilePicker],
    ['Streams', typeof WritableStream !== 'undefined'],
    ['Service worker', 'serviceWorker' in navigator],
    ['Secure context', window.isSecureContext],
  ] as const;
  return (
    <div className="page settings-page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">MAKE YOURSELF AT HOME</span>
          <h1>
            A little more you<span className="purple">.</span>
          </h1>
          <p>Your device, your preferences, your way to share.</p>
        </div>
      </div>
      <div className="settings-columns">
        <div className="settings-main">
          <section className="panel settings-section">
            <div className="settings-section-heading">
              <Monitor size={21} />
              <div>
                <h2>Your device</h2>
                <p>A familiar name for the other side of your connection.</p>
              </div>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (name.trim()) {
                  updateSettings({ deviceName: name.trim() });
                  toast('Your device name is saved.');
                }
              }}
            >
              <label className="field">
                Device name
                <div className="input-action">
                  <input
                    maxLength={60}
                    minLength={1}
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="off"
                  />
                  <button className="button button-primary button-sm" type="submit">
                    Save name
                  </button>
                </div>
              </label>
            </form>
          </section>
          <section className="panel settings-section">
            <div className="settings-section-heading">
              <Sun size={21} />
              <div>
                <h2>A change of atmosphere</h2>
                <p>Find the light that feels right.</p>
              </div>
            </div>
            <div className="theme-options">
              {(
                [
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'system', label: 'System', icon: Monitor },
                ] as const
              ).map((t) => (
                <button
                  className={settings.theme === t.id ? 'selected' : ''}
                  key={t.id}
                  aria-pressed={settings.theme === t.id}
                  onClick={() => updateSettings({ theme: t.id })}
                >
                  <t.icon size={21} />
                  <span>{t.label}</span>
                  {settings.theme === t.id && <Check size={15} />}
                </button>
              ))}
            </div>
          </section>
          <section className="panel settings-section">
            <div className="settings-section-heading">
              <Wifi size={21} />
              <div>
                <h2>Your connection</h2>
                <p>Local by default. A little further when you need it.</p>
              </div>
            </div>
            <div className="mode-options">
              <button
                disabled={modeLocked}
                className={settings.mode === 'local' ? 'selected' : ''}
                aria-pressed={settings.mode === 'local'}
                onClick={() => updateSettings({ mode: 'local' })}
              >
                <Wifi size={22} />
                <strong>Strict local</strong>
                <p>
                  Same network. Empty ICE server configuration. No external STUN or TURN traffic.
                </p>
              </button>
              <button
                disabled={modeLocked}
                className={settings.mode === 'internet' ? 'selected' : ''}
                aria-pressed={settings.mode === 'internet'}
                onClick={() => updateSettings({ mode: 'internet' })}
              >
                <Globe2 size={22} />
                <strong>Internet</strong>
                <p>
                  Your own STUN/TURN servers. Manual pairing, with the option of an encrypted relay.
                </p>
              </button>
            </div>
            {modeLocked && (
              <p className="small muted">
                Disconnect or reset pairing before changing connection mode.
              </p>
            )}
            {settings.mode === 'internet' && (
              <div className="ice-settings">
                <label className="field">
                  Custom ICE servers (JSON)
                  <textarea
                    rows={6}
                    maxLength={16000}
                    spellCheck={false}
                    value={ice}
                    onChange={(e) => setIce(e.target.value)}
                    placeholder={'[{"urls":"stun:your-server.example:3478"}]'}
                  />
                </label>
                <button
                  className="button button-secondary button-sm"
                  onClick={() => {
                    try {
                      setIceServers(ice);
                      toast('ICE configuration applied for this session.');
                    } catch (e) {
                      toast(errorMessage(e), 'error');
                    }
                  }}
                >
                  Apply for this session
                </button>
                <p className="small muted">
                  STUN helps discover connectivity. TURN may relay encrypted file traffic.
                  Credentials stay in memory and are cleared on reload. Both peers may need
                  reachable servers.
                </p>
              </div>
            )}
            <label className="field setting-field">
              Pairing timeout
              <select
                value={settings.connectionTimeout}
                onChange={(e) => updateSettings({ connectionTimeout: Number(e.target.value) })}
              >
                {[30, 60, 120, 300].map((n) => (
                  <option key={n} value={n}>
                    {n} seconds
                  </option>
                ))}
              </select>
            </label>
          </section>
          <section className="panel settings-section">
            <div className="settings-section-heading">
              <HardDrive size={21} />
              <div>
                <h2>A comfortable amount of room</h2>
                <p>Keep transfers within your browser’s limits.</p>
              </div>
            </div>
            <div className="settings-fields">
              <label className="field">
                Chunk size
                <select
                  value={settings.chunkSize}
                  onChange={(e) => updateSettings({ chunkSize: Number(e.target.value) })}
                >
                  {[4, 8, 16, 32, 64].map((n) => (
                    <option key={n} value={n * 1024}>
                      {n} KiB{n === 16 ? ' (recommended)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Maximum incoming file
                <select
                  value={settings.maxIncomingBytes}
                  onChange={(e) => updateSettings({ maxIncomingBytes: Number(e.target.value) })}
                >
                  {[32, 128, 512, 1024, 4096].map((n) => (
                    <option key={n} value={n * MiB}>
                      {n >= 1024 ? `${n / 1024} GiB` : `${n} MiB`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Browser download memory budget
                <select
                  value={settings.blobLimitBytes}
                  onChange={(e) => updateSettings({ blobLimitBytes: Number(e.target.value) })}
                >
                  {[32, 64, 128, 256].map((n) => (
                    <option key={n} value={n * MiB}>
                      {n} MiB
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <p className="small muted">
              Direct-to-disk support varies by browser. Other browsers use the bounded memory budget
              across active and unsaved received files. File size support is limited by browser
              memory and storage.
            </p>
          </section>
          <section className="panel settings-section">
            <div className="settings-section-heading">
              <ShieldCheck size={21} />
              <div>
                <h2>Just on this device</h2>
                <p>A little history, without the baggage.</p>
              </div>
            </div>
            <label className="toggle-row">
              <span>
                <strong>Remember transfer history</strong>
                <small>Store file metadata locally. File contents are never persisted.</small>
              </span>
              <input
                type="checkbox"
                className="switch"
                checked={settings.keepHistory}
                onChange={(e) => updateSettings({ keepHistory: e.target.checked })}
              />
            </label>
            <button className="button button-danger button-sm" onClick={() => setConfirm(true)}>
              <Trash2 size={16} />
              Clear local application data
            </button>
          </section>
        </div>
        <aside className="settings-aside">
          <section className="panel compatibility-panel">
            <span className="stat-icon stat-purple">
              <Monitor size={23} />
            </span>
            <h3>A quick compatibility check.</h3>
            <p>What this browser can help you do.</p>
            {compatible.map(([label, supported]) => (
              <div className="compatibility-row" key={label}>
                <span>{label}</span>
                <span className={supported ? 'success' : 'muted'}>
                  {supported ? <Check size={16} /> : <Info size={16} />}{' '}
                  {supported ? 'Available' : 'Unavailable'}
                </span>
              </div>
            ))}
            <p className="small">
              Camera, clipboard and offline installation require HTTPS or localhost.
            </p>
          </section>
          <div className="notice">
            <ShieldCheck size={22} />
            <p>
              No analytics. No tracking. No cloud storage.
              <br />
              PeerDrop v1.0.0
            </p>
          </div>
        </aside>
      </div>
      {confirm && (
        <Modal title="Clear this device’s application data?" close={close}>
          <p>
            This disconnects peers, stops transfers, releases received files, and removes saved
            settings and history. Downloaded files in your filesystem stay there.
          </p>
          <div className="button-row">
            <button className="button button-danger" onClick={() => void clear()}>
              Clear local data
            </button>
            <button className="button button-secondary" onClick={close}>
              Keep my data
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
