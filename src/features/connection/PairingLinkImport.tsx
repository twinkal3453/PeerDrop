import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useApp } from '../../store/app-store';
import { localPairing, peer } from '../../services/runtime';
import { parseLocalPairingLink } from '../../services/webrtc/local-pairing.service';
import { MAX_PAIRING_INPUT_LENGTH } from '../../services/webrtc/pairing-links.service';
import { errorMessage } from '../../utils/format';

export function PairingLinkImport() {
  const hydrated = useApp((state) => state.hydrated);
  const location = useLocation();
  const navigate = useNavigate();
  const [notice, setNotice] = useState<{ text: string; error: boolean }>();
  useEffect(() => {
    if (!hydrated || !location.search) return;
    const oversized = location.search.length > MAX_PAIRING_INPUT_LENGTH;
    const query = new URLSearchParams(location.search);
    if (!oversized && !query.has('connect') && !query.has('lan')) return;
    const controller = new AbortController();
    const url = new URL(window.location.href);
    url.hash = location.pathname + location.search;
    void (async () => {
      try {
        if (oversized) throw new Error('Connection input is too large.');
        if (query.has('lan')) {
          if (!parseLocalPairingLink(url.href)) throw new Error('Invalid local pairing link.');
          await localPairing.join(url.href);
          if (!controller.signal.aborted) setNotice(undefined);
          return;
        }
        const result = await peer.importInvitation(url.href, controller.signal);
        if (!controller.signal.aborted)
          setNotice(
            result === 'forwarded'
              ? {
                  text: 'Answer sent to your original sender tab. Return there and select Connect device.',
                  error: false,
                }
              : undefined,
          );
      } catch (error) {
        if (!controller.signal.aborted) setNotice({ text: errorMessage(error), error: true });
      } finally {
        // Clear the address bar and replace the current navigation entry after importing.
        if (!controller.signal.aborted) navigate(location.pathname, { replace: true });
      }
    })();
    return () => controller.abort();
  }, [hydrated, location.pathname, location.search, navigate]);
  if (!notice) return null;
  return (
    <div
      className={notice.error ? 'connection-error-banner' : 'update-banner'}
      role={notice.error ? 'alert' : 'status'}
    >
      <span>{notice.text}</span>
      <button className="text-button" onClick={() => setNotice(undefined)}>
        Dismiss
      </button>
    </div>
  );
}
