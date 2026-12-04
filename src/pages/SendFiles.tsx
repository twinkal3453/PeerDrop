import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpFromLine, FilePlus2, FolderPlus, Link2, ShieldCheck, X } from 'lucide-react';
import { engine, localPairing } from '../services/runtime';
import { getLocalHelper } from '../services/webrtc/local-pairing.service';
import { useApp } from '../store/app-store';
import { errorMessage, formatBytes } from '../utils/format';
import { TransferList } from '../components/common/TransferList';
export default function SendFiles() {
  const { transfers, connection, toast, peerName } = useApp();
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const selected = transfers.filter((t) => t.direction === 'sent' && t.status === 'queued');
  const add = (files: FileList | File[]) => {
    try {
      engine.addFiles(Array.from(files));
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  const start = () => {
    try {
      engine.start();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  const pairToSend = () => {
    useApp.setState({ pairingOpen: true });
    void getLocalHelper()
      .then(async (helper) => {
        if (
          helper?.sender &&
          ['idle', 'failed', 'disconnected'].includes(useApp.getState().connection)
        )
          await localPairing.start();
      })
      .catch((error) => toast(errorMessage(error), 'error'));
  };
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">A DIRECT ROUTE TO YOUR PEOPLE</span>
          <h1>
            Good things are for sharing<span className="purple">.</span>
          </h1>
          <p>Select your files. Make a connection. Pass them along.</p>
        </div>
        <button
          className="button button-secondary"
          onClick={() => useApp.setState({ pairingOpen: true })}
        >
          <Link2 size={17} />
          {connection === 'connected' ? peerName : 'Connect a device'}
        </button>
      </div>
      <section
        className={`drop-zone ${dragging ? 'drop-active' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          add(e.dataTransfer.files);
        }}
      >
        <span className="drop-icon">
          <ArrowUpFromLine size={34} />
        </span>
        <span className="eyebrow">YOUR FILES, READY FOR TAKEOFF</span>
        <h2>Drop a little something here.</h2>
        <p>
          Photos, documents, videos, or that entire project.
          <br />
          All file types are welcome.
        </p>
        <div className="button-row">
          <button className="button button-primary" onClick={() => input.current?.click()}>
            <FilePlus2 size={18} />
            Select files
          </button>
          {'webkitdirectory' in HTMLInputElement.prototype && (
            <button className="button button-secondary" onClick={() => folder.current?.click()}>
              <FolderPlus size={18} />
              Select folder
            </button>
          )}
        </div>
        <input
          ref={input}
          aria-label="Select files"
          className="sr-only"
          type="file"
          multiple
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={folder}
          aria-label="Select folder"
          className="sr-only"
          type="file"
          multiple
          {...{ webkitdirectory: '' }}
          onChange={(e) => {
            if (e.target.files) add(e.target.files);
            e.target.value = '';
          }}
        />
        <span className="drop-footnote">
          <ShieldCheck size={14} />
          Files stay on your device until you’re connected and the receiver accepts.
        </span>
      </section>
      <section className="panel selected-panel">
        <div className="panel-heading">
          <h2>
            Your selection <span className="subtle-count">{selected.length}</span>
          </h2>
          {selected.length > 0 && (
            <button
              className="text-button"
              onClick={() => selected.forEach((t) => engine.remove(t.id))}
            >
              <X size={14} />
              Clear selection
            </button>
          )}
        </div>
        <TransferList transfers={selected} />
        {selected.length > 0 && (
          <div className="selection-footer">
            <span>
              <strong>{selected.length} files</strong> ·{' '}
              {formatBytes(selected.reduce((n, t) => n + t.size, 0))}
            </span>
            <button
              className="button button-primary"
              onClick={connection === 'connected' ? start : pairToSend}
            >
              {connection === 'connected' ? <ArrowUpFromLine size={18} /> : <Link2 size={18} />}{' '}
              {connection === 'connected' ? 'Start transfer' : 'Connect to send'}
            </button>
          </div>
        )}
      </section>
      <div className="notice">
        <ShieldCheck size={21} />
        <p>
          Files travel in encrypted chunks, directly between browsers. Keep both tabs open. Browser
          download uses a bounded memory limit; larger files need direct-to-disk support.{' '}
          <Link to="/transfers">View transfer progress</Link>
        </p>
      </div>
    </div>
  );
}
