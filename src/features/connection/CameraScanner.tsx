import { useEffect, useRef, useState } from 'react';
import QrScanner from 'qr-scanner';
import { CameraOff } from 'lucide-react';
import { errorMessage } from '../../utils/format';
export function CameraScanner({ onScan }: { onScan: (payload: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError(
        'Camera scanning needs HTTPS or localhost and a supported camera. Paste or import the payload instead.',
      );
      return;
    }
    const scanner = new QrScanner(
      video.current!,
      (result) => {
        scanner.stop();
        onScan(result.data);
      },
      {
        returnDetailedScanResult: true,
        preferredCamera: 'environment',
        maxScansPerSecond: 5,
        highlightScanRegion: true,
      },
    );
    void scanner
      .start()
      .catch((e) =>
        setError(
          `Camera unavailable: ${errorMessage(e)}. Check camera permissions, or paste the payload instead.`,
        ),
      );
    return () => scanner.destroy();
  }, [onScan]);
  return (
    <div className="camera-area">
      {error ? (
        <div className="notice">
          <CameraOff size={22} />
          <p>{error}</p>
        </div>
      ) : (
        <>
          <video ref={video} muted playsInline />
          <p>Point your camera at the other device’s connection QR.</p>
        </>
      )}
    </div>
  );
}
