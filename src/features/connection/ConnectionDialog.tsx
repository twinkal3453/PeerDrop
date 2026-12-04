import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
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
import { peer } from '../../services/runtime';
import { downloadBlob, errorMessage } from '../../utils/format';
import { QrCode } from './QrCode';
import { CameraScanner } from './CameraScanner';
import { COPY } from '../../config/constants';
import { parseLocalPairingLink } from '../../services/webrtc/local-pairing.service';
import { LocalPairingPanel } from './LocalPairingPanel';
import {
  createPairingLink,
  MAX_PAIRING_INPUT_LENGTH,
  pairingQrValue,
} from '../../services/webrtc/pairing-links.service';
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
    pairingInvitation,
    localPairing,
  } = useApp();
  const location = useLocation();
  const [role, setRole] = useState<'send' | 'receive'>(
    localRole === 'answer' || location.pathname === '/receive' ? 'receive' : 'send',
  );
  const [input, setInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [copied, setCopied] = useState<'payload' | 'link' | ''>('');
  useEffect(() => {
    if (!pairingInvitation) return;
    setInput(pairingInvitation.input);
    setRole(pairingInvitation.type === 'offer' ? 'receive' : 'send');
    setError('');
    setCopied('');
  }, [pairingInvitation]);
  const close = useCallback(
    () => useApp.setState({ pairingOpen: false, pairingInvitation: undefined }),
    [],
  );
  const scan = useCallback((value: string) => {
    const local = parseLocalPairingLink(value);
    if (local) {
      // Navigate to the helper-served app instead of issuing mixed-content,
      // cross-origin requests from a hosted HTTPS scanner.
      window.location.assign(local.url);
      return;
    }
    useApp.setState({ pairingInvitation: undefined });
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
    if (file.size > MAX_PAIRING_INPUT_LENGTH) {
      setError('Connection file is too large.');
      return;
    }
    try {
      setInput(await file.text());
      useApp.setState({ pairingInvitation: undefined });
    } catch {
      setError('Could not read this connection file.');
    }
  };
  const active = ['gathering', 'waiting', 'connecting'].includes(connection);
  const automatic = ['preparing', 'waiting', 'joining'].includes(localPairing.status);
  let shareLink = '';
  try {
    if (localPayload && localRole)
      shareLink = createPairingLink(localPayload, localRole, window.location.href);
  } catch {
    // Raw payload/file exchange remains available when a link cannot be created.
  }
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
          {!automatic && (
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
                <p>{COPY.localHelp}</p>
              </div>
            </>
          )}
          {pairingInvitation && (
            <div className="notice small" role="status" aria-label="Pairing invitation">
              <div>
                <p>
                  {pairingInvitation.type === 'offer' ? 'Connection offer' : 'Connection answer'}{' '}
                  from {pairingInvitation.name}.{' '}
                  {pairingInvitation.type === 'offer'
                    ? 'Accept the offer to create an answer, then return that answer to the sender. Files still need your approval.'
                    : 'Review this answer and select Connect device in this original sender tab.'}
                </p>
              </div>
            </div>
          )}
          <LocalPairingPanel receiving={role === 'receive'} />
          {connectionWarning && (
            <div className="notice small" role="status" aria-label="Connection gathering warning">
              <p>{connectionWarning}</p>
            </div>
          )}
          {!automatic && !localPayload && role === 'send' && (
            <div className="pair-start">
              <div className="pair-orbit">
                <Link2 size={36} />
              </div>
              <h3>Manual pairing fallback.</h3>
              <p>Without the helper, exchange an offer and answer yourself.</p>
              <button
                className="button button-primary"
                disabled={busy}
                onClick={() => void run(() => peer.offer(settings))}
              >
                {busy ? <LoaderCircle className="spin" size={18} /> : <QrIcon size={18} />}Generate
                connection offer
              </button>
            </div>
          )}
          {!automatic && localPayload && (
            <div className="pair-payload">
              <div>
                <QrCode payload={pairingQrValue(localPayload, shareLink)} />
                {shareLink && pairingQrValue(localPayload, shareLink) !== shareLink && (
                  <p className="small muted">
                    Scan this payload QR inside PeerDrop, or copy the pairing link to open the app.
                  </p>
                )}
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
                    ? 'Scan this QR with your other device’s camera to open PeerDrop, or share the pairing link. The receiver must send an answer back. Keep this original tab open.'
                    : 'Return this answer QR or link to the sender. In the original sender tab, review the answer and select Connect device. Keep both tabs open.'}
                </p>
                {shareLink && (
                  <label className="field">
                    Pairing link
                    <input aria-label="Pairing link" value={shareLink} readOnly />
                  </label>
                )}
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
                  {shareLink && (
                    <button
                      className="button button-secondary button-sm"
                      onClick={() =>
                        void run(async () => {
                          if (!navigator.clipboard)
                            throw new Error(
                              'Clipboard unavailable. Select and copy the pairing link manually.',
                            );
                          await navigator.clipboard.writeText(shareLink);
                          setCopied('link');
                        })
                      }
                    >
                      {copied === 'link' ? <Check size={15} /> : <Link2 size={15} />}
                      {copied === 'link' ? 'Link copied' : 'Copy pairing link'}
                    </button>
                  )}
                  <button
                    className="button button-secondary button-sm"
                    onClick={() =>
                      void run(async () => {
                        if (!navigator.clipboard)
                          throw new Error(
                            'Clipboard unavailable. Select and copy the payload manually.',
                          );
                        await navigator.clipboard.writeText(localPayload);
                        setCopied('payload');
                      })
                    }
                  >
                    {copied === 'payload' ? <Check size={15} /> : <Copy size={15} />}{' '}
                    {copied === 'payload' ? 'Copied' : 'Copy payload'}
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
          {!automatic && ((role === 'receive' && !localPayload) || localRole === 'offer') && (
            <div className="answer-input">
              <label className="field">
                {localRole === 'offer'
                  ? 'Finish by pasting the receiver’s answer'
                  : 'Paste the sender’s connection offer'}
                <textarea
                  aria-label={localRole === 'offer' ? 'Paste answer' : 'Paste offer'}
                  value={input}
                  maxLength={MAX_PAIRING_INPUT_LENGTH}
                  onChange={(e) => {
                    useApp.setState({ pairingInvitation: undefined });
                    setInput(e.target.value);
                  }}
                  rows={3}
                  placeholder="PD1Z.…"
                />
              </label>
              <div className="button-row">
                <button
                  className="button button-primary button-sm"
                  disabled={busy || !input.trim()}
                  onClick={() =>
                    void run(() =>
                      localRole === 'offer'
                        ? peer.applyAnswer(input)
                        : peer.receive(input, settings),
                    )
                  }
                >
                  {busy ? <LoaderCircle className="spin" size={16} /> : <Link2 size={16} />}{' '}
                  {localRole === 'offer'
                    ? 'Connect device'
                    : pairingInvitation?.type === 'offer'
                      ? 'Accept offer and create answer'
                      : 'Create answer'}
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
            </div>
          )}
          {active && !automatic && (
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
          {(automatic || localPayload || connection === 'failed') && (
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
