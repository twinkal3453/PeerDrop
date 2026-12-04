import { ArrowDownToLine, FileInput, Link2, QrCode, ShieldCheck } from 'lucide-react';
import { useApp } from '../store/app-store';
import { TransferList } from '../components/common/TransferList';
import { formatBytes } from '../utils/format';
export default function ReceiveFiles() {
  const { transfers, connection, peerName, settings } = useApp();
  const incoming = transfers.filter((t) => t.direction === 'received');
  const open = () => useApp.setState({ pairingOpen: true });
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">SOMETHING GOOD IS ON ITS WAY</span>
          <h1>
            Make a little room<span className="purple">.</span>
          </h1>
          <p>A private connection. A warm welcome for your files.</p>
        </div>
        <span
          className={`status-badge ${connection === 'connected' ? 'status-completed' : 'status-idle'}`}
        >
          <span className={`status-dot ${connection === 'connected' ? 'green' : ''}`} />
          {connection === 'connected' ? `Connected to ${peerName}` : 'Waiting for a connection'}
        </span>
      </div>
      {connection !== 'connected' && (
        <div className="receive-hero panel">
          <div className="receive-hero-copy">
            <span className="action-icon">
              <ArrowDownToLine size={30} />
            </span>
            <h2>Let’s connect the dots.</h2>
            <p>
              Ask the sender to generate a local pairing QR.
              <br />
              Scan it once to pair automatically on the same network.
              <br />
              Then approve the files you want to receive.
            </p>
            <button className="button button-primary" onClick={open}>
              <Link2 size={18} />
              Pair with sender
            </button>
          </div>
          <div className="receive-options">
            <button onClick={open}>
              <span>
                <QrCode size={24} />
              </span>
              <div>
                <strong>Scan a QR code</strong>
                <p>Point, scan, and get a little closer.</p>
              </div>
            </button>
            <button onClick={open}>
              <span>
                <Link2 size={24} />
              </span>
              <div>
                <strong>Paste a connection payload</strong>
                <p>The complete offer. No lookup server.</p>
              </div>
            </button>
            <button onClick={open}>
              <span>
                <FileInput size={24} />
              </span>
              <div>
                <strong>Import a connection file</strong>
                <p>For when a QR needs more room.</p>
              </div>
            </button>
          </div>
        </div>
      )}
      <section className="panel selected-panel">
        <div className="panel-heading">
          <h2>
            Incoming files <span className="subtle-count">{incoming.length}</span>
          </h2>
          <span className="muted small">You choose what to accept</span>
        </div>
        <TransferList transfers={incoming} />
      </section>
      <div className="notice">
        <ShieldCheck size={21} />
        <p>
          Every file needs your approval. Your incoming limit is{' '}
          {formatBytes(settings.maxIncomingBytes)}; browser downloads share a{' '}
          {formatBytes(settings.blobLimitBytes)} memory budget. Save directly to disk when
          available, or release saved files to free memory.
        </p>
      </div>
    </div>
  );
}
