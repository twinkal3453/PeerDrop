import { useCallback, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Check,
  Copy,
  Download,
  FileInput,
  Link2,
  LoaderCircle,
  QrCode as QrIcon,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
import { useApp } from '../../store/app-store';
import { getIceServers, peer } from '../../services/runtime';
import { downloadBlob, errorMessage } from '../../utils/format';
import { QrCode } from './QrCode';
import { CameraScanner } from './CameraScanner';
import { COPY, LIMITS } from '../../config/constants';
import { INTERNET_SETUP_HELP } from '../../services/webrtc/ice-configuration.service';
export function ConnectionDialog() {
  const {
    settings,
    localPayload,
    localRole,
    connection,
    connectionError,
    connectionWarning,
    fingerprint,
    peerName,
  } = useApp();
  const location = useLocation();
  const [role, setRole] = useState<'send' | 'receive'>(
    localRole === 'answer' || location.pathname === '/receive' ? 'receive' : 'send',
  );
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [copied, setCopied] = useState(false);
  const close = useCallback(() => useApp.setState({ pairingOpen: false }), []);
  const scan = useCallback((value: string) => {
    setInput(value);
    setScanning(false);
  }, []);
  const run = async (action: () => Promise<void>) => {
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const importFile = async (file?: File) => {
    if (!file) return;
    if (file.size > LIMITS.payload) {
      setError('Connection file is too large.');
      return;
    }
    try {
      setInput(await file.text());
    } catch {
      setError('Could not read this connection file.');
    }
  };
  const active = ['gathering', 'waiting', 'connecting'].includes(connection);
  const setupRequired = settings.mode === 'internet' && !getIceServers().length;
  return (
    <Modal
      title={connection === 'connected' ? 'You’re connected.' : 'Bring your devices together.'}
      close={close}
      wide
    >
      {connection === 'connected' ? (
        <div className="connected-panel">
          <span className="connected-icon">
            <Check size={36} />
          </span>
          <h3>Say hello to {peerName}.</h3>
          <p>Your encrypted connection is ready. Either device can send files.</p>
          <div className="fingerprint">
            <ShieldCheck size={18} />
            <div>
              <strong>Compare this fingerprint on both devices</strong>
              <code>{fingerprint || 'Calculating…'}</code>
            </div>
          </div>
          <p className="small muted">
            Compare through a trusted channel to verify who is connected. Encryption alone does not
            confirm their identity.
          </p>
          <button className="button button-primary" onClick={close}>
            Let’s share files
          </button>
        </div>
      ) : (
        <>
          <p className="muted dialog-intro">
            Pair once. Share over an encrypted connection. No account needed.
          </p>
          <div className="segmented">
            <button
              className={role === 'send' ? 'selected' : ''}
              disabled={active}
              onClick={() => setRole('send')}
            >
              I’m sending
            </button>
            <button
              className={role === 'receive' ? 'selected' : ''}
              disabled={active}
              onClick={() => setRole('receive')}
            >
              I’m receiving
            </button>
          </div>
          <div className="notice small">
            <ShieldCheck size={18} />
            <p>
              {settings.mode === 'local'
                ? COPY.localHelp
                : 'Internet mode uses Google STUN by default, or your custom ICE servers. Some networks need an authenticated TURN relay configured in Settings on both devices. Pairing remains manual.'}
            </p>
          </div>
          {setupRequired && (
            <div className="error-box" role="alert">
              <p>{INTERNET_SETUP_HELP}</p>
              <Link className="text-button" to="/settings" onClick={close}>
                Configure Internet connection
              </Link>
            </div>
          )}
          {connectionWarning && (
            <div className="notice small" role="status" aria-label="Connection gathering warning">
              <p>{connectionWarning}</p>
            </div>
          )}
          {!localPayload && role === 'send' && (
            <div className="pair-start">
              <div className="pair-orbit">
                <Link2 size={36} />
              </div>
              <h3>Start with a connection offer.</h3>
              <p>Generate an offer, share it with your other device, then paste its answer here.</p>
              <button
                className="button button-primary"
                disabled={busy || setupRequired}
                onClick={() => void run(() => peer.offer(settings, getIceServers()))}
              >
                {busy ? <LoaderCircle className="spin" size={18} /> : <QrIcon size={18} />}Generate
                connection offer
              </button>
            </div>
          )}
          {localPayload && (
            <div className="pair-payload">
              <div>
                <QrCode payload={localPayload} />
                <span className="eyebrow">
                  {localRole === 'offer'
                    ? 'SCAN ON THE RECEIVING DEVICE'
                    : 'SCAN ON THE SENDING DEVICE'}
                </span>
              </div>
              <div>
                <span className="step-label">
                  {localRole === 'offer' ? 'Share your offer' : 'Send your answer back'}
                </span>
                <h3>{localRole === 'offer' ? 'One scan closer.' : 'Almost together.'}</h3>
                <p className="muted">
                  {localRole === 'offer'
                    ? 'On the other device, choose Receive Files and scan this code, paste the payload, or import its file.'
                    : 'On the sender, paste this answer into the connection dialog to finish pairing.'}
                </p>
                <label className="field">
                  Connection {localRole}
                  <textarea
                    aria-label={`Connection ${localRole}`}
                    value={localPayload}
                    readOnly
                    rows={3}
                  />
                </label>
                <div className="button-row">
                  <button
                    className="button button-secondary button-sm"
                    onClick={() =>
                      void run(async () => {
                        if (!navigator.clipboard)
                          throw new Error(
                            'Clipboard unavailable. Select and copy the payload manually.',
                          );
                        await navigator.clipboard.writeText(localPayload);
                        setCopied(true);
                      })
                    }
                  >
                    {copied ? <Check size={15} /> : <Copy size={15} />}{' '}
                    {copied ? 'Copied' : 'Copy payload'}
                  </button>
                  <button
                    className="button button-secondary button-sm"
                    onClick={() =>
                      downloadBlob(
                        new Blob([localPayload], { type: 'text/plain' }),
                        `peerdrop-${localRole}.txt`,
                      )
                    }
                  >
                    <Download size={15} />
                    Export
                  </button>
                </div>
              </div>
            </div>
          )}
          {((role === 'receive' && !localPayload) || localRole === 'offer') && (
            <div className="answer-input">
              <label className="field">
                {localRole === 'offer'
                  ? 'Finish by pasting the receiver’s answer'
                  : 'Paste the sender’s connection offer'}
                <textarea
                  aria-label={localRole === 'offer' ? 'Paste answer' : 'Paste offer'}
                  value={input}
                  maxLength={LIMITS.payload}
                  onChange={(e) => setInput(e.target.value)}
                  rows={3}
                  placeholder="PD1Z.…"
                />
              </label>
              <div className="button-row">
                <button
                  className="button button-primary button-sm"
                  disabled={busy || !input.trim() || setupRequired}
                  onClick={() =>
                    void run(() =>
                      localRole === 'offer'
                        ? peer.applyAnswer(input)
                        : peer.receive(input, settings, getIceServers()),
                    )
                  }
                >
                  {busy ? <LoaderCircle className="spin" size={16} /> : <Link2 size={16} />}{' '}
                  {localRole === 'offer' ? 'Connect device' : 'Create answer'}
                </button>
                <button
                  className="button button-secondary button-sm"
                  onClick={() => setScanning(!scanning)}
                >
                  <QrIcon size={16} />
                  {scanning ? 'Stop camera' : 'Scan QR'}
                </button>
                <label className="button button-secondary button-sm file-label">
                  <FileInput size={16} />
                  Import file
                  <input
                    type="file"
                    accept=".txt,.json"
                    onChange={(e) => {
                      void importFile(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
              {scanning && <CameraScanner onScan={scan} />}
            </div>
          )}
          {(error || connectionError) && (
            <div className="error-box" role="alert">
              <p>{error || connectionError}</p>
              {settings.mode === 'internet' && connection === 'failed' && !setupRequired && (
                <Link className="text-button" to="/settings" onClick={close}>
                  Configure Internet connection
                </Link>
              )}
            </div>
          )}
          {active && (
            <p className="pair-status">
              <span className="pulse-dot" />
              {connection === 'gathering'
                ? 'Preparing your connection…'
                : connection === 'connecting'
                  ? 'Establishing encrypted connection…'
                  : localRole === 'offer'
                    ? 'Waiting for the other device’s answer'
                    : 'Waiting for sender to apply your answer'}
            </p>
          )}
          {(localPayload || connection === 'failed') && (
            <button
              className="text-button"
              onClick={() => {
                peer.disconnect();
                setInput('');
                setError('');
              }}
            >
              <RefreshCw size={14} />
              Start a fresh connection
            </button>
          )}
        </>
      )}
    </Modal>
  );
}
