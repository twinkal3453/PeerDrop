import { useEffect, useState } from 'react';
import { generateQR } from 'code-generator-library';
import { QrCode as QrIcon } from 'lucide-react';
import { LIMITS } from '../../config/constants';
export function QrCode({ payload }: { payload: string }) {
  const [source, setSource] = useState('');
  const [failed, setFailed] = useState(false);
  const [enlarged, setEnlarged] = useState(false);
  const oversized = new TextEncoder().encode(payload).byteLength > LIMITS.qr;
  useEffect(() => {
    let cancelled = false;
    setSource('');
    setFailed(false);
    if (payload && !oversized)
      void generateQR(payload, {
        type: 'dataUrl',
        width: 1024,
        margin: 4,
        errorCorrectionLevel: 'L',
      })
        .then((value) => {
          if (!cancelled) setSource(value);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
    return () => {
      cancelled = true;
    };
  }, [payload, oversized]);
  if (oversized || failed)
    return (
      <div className="qr-fallback">
        <QrIcon size={32} />
        <strong>
          {oversized
            ? 'This connection needs a little more room.'
            : 'QR generation is unavailable.'}
        </strong>
        <p>Copy the complete payload or export a connection file below.</p>
      </div>
    );
  return (
    <>
      <button
        className={`qr-frame ${enlarged ? 'qr-enlarged' : ''}`}
        onClick={() => setEnlarged(!enlarged)}
        aria-label={enlarged ? 'Reduce QR size' : 'Enlarge QR for scanning'}
      >
        {source ? (
          <img src={source} width="300" height="300" alt="Scan this PeerDrop connection payload" />
        ) : (
          <div className="skeleton qr-skeleton" aria-label="Generating QR code" />
        )}
      </button>
      {source && (
        <button className="text-button qr-enlarge-hint" onClick={() => setEnlarged(!enlarged)}>
          {enlarged ? 'Show smaller code' : 'Enlarge for easier scanning'}
        </button>
      )}
    </>
  );
}
