import { useEffect, useState } from 'react';
import { LoaderCircle, QrCode as QrIcon } from 'lucide-react';
import { useApp } from '../../store/app-store';
import { localPairing } from '../../services/runtime';
import {
  getLocalHelper,
  type HelperConfiguration,
} from '../../services/webrtc/local-pairing.service';
import { QrCode } from './QrCode';
import { errorMessage } from '../../utils/format';

export function LocalPairingPanel({ receiving }: { receiving: boolean }) {
  const pairing = useApp((state) => state.localPairing);
  const connection = useApp((state) => state.connection);
  const [helper, setHelper] = useState<HelperConfiguration>();
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let mounted = true;
    void getLocalHelper().then((config) => {
      if (mounted) {
        setHelper(config);
        setChecked(true);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);
  const automatic = ['preparing', 'waiting', 'joining'].includes(pairing.status);
  if (receiving && !automatic) return null;
  if (pairing.status === 'joining')
    return (
      <p className="pair-status" role="status">
        <LoaderCircle className="spin" size={18} /> Pairing with the sender automatically… No answer
        QR is needed.
      </p>
    );
  return (
    <section className="local-pairing-panel" aria-label="One-scan local pairing">
      {!pairing.link && (
        <>
          <h3>Pair with one scan.</h3>
          <p>
            Keep both devices on the same Wi-Fi or LAN. The receiver scans your QR once, then
            approves the selected files.
          </p>
        </>
      )}
      {helper?.sender ? (
        <>
          {!automatic && (
            <button
              className="button button-primary"
              disabled={busy || ['gathering', 'waiting', 'connecting'].includes(connection)}
              onClick={() => {
                setBusy(true);
                setError('');
                void localPairing
                  .start()
                  .catch((e) => setError(errorMessage(e)))
                  .finally(() => setBusy(false));
              }}
            >
              {busy ? <LoaderCircle className="spin" size={18} /> : <QrIcon size={18} />} Generate
              pairing QR
            </button>
          )}
          {pairing.status === 'preparing' && <p role="status">Preparing the local connection…</p>}
          {pairing.link && (
            <div className="pair-payload">
              <div>
                <QrCode payload={pairing.link} />
              </div>
              <div>
                <h3>Scan on the receiving device.</h3>
                <p>No answer QR or copy/paste is needed. Keep this tab and the helper open.</p>
                <label className="field">
                  Local pairing link
                  <input aria-label="Local pairing link" value={pairing.link} readOnly />
                </label>
                {pairing.origins.length > 1 && (
                  <label className="field">
                    Sender’s network address
                    <select
                      value={new URL(pairing.link).origin}
                      onChange={(event) => localPairing.selectOrigin(event.target.value)}
                    >
                      {pairing.origins.map((origin) => (
                        <option key={origin} value={origin}>
                          {origin}
                        </option>
                      ))}
                    </select>
                    <span className="small muted">
                      Choose the address for the network shared with the receiver.
                    </span>
                  </label>
                )}
                <p className="small muted">
                  QR expires at {new Date(pairing.expires).toLocaleTimeString()}. It can be used by
                  one receiver.
                </p>
              </div>
            </div>
          )}
          {helper.transport === 'http' && (
            <p className="small muted">
              Use only a trusted LAN. The local app and pairing messages use HTTP; file data uses
              encrypted WebRTC.
            </p>
          )}
        </>
      ) : checked ? (
        <div className="notice small">
          <div>
            <p>
              Run the local helper on the sender’s computer, then open its localhost URL before
              selecting files:
            </p>
            <code>npm run local</code>
            <p>
              <a className="text-button" href="http://127.0.0.1:4175/#/send">
                Open local sender
              </a>
            </p>
            <p>
              Scan using your phone camera or PeerDrop’s scanner on HTTPS. No cloud service is used.
            </p>
          </div>
        </div>
      ) : (
        <p className="small muted">Checking the local helper…</p>
      )}
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
