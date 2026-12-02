import { useState } from 'react';
import { Activity, Link2, X } from 'lucide-react';
import { TransferList } from '../components/common/TransferList';
import { useApp } from '../store/app-store';
import { engine } from '../services/runtime';
import { formatBytes } from '../utils/format';
export default function Transfers() {
  const { transfers, connection, connectionType } = useApp();
  const [filter, setFilter] = useState('all');
  const visible = transfers.filter((t) => filter === 'all' || t.direction === filter);
  const total = transfers.reduce((n, t) => n + t.size, 0),
    bytes = transfers.reduce((n, t) => n + t.bytes, 0);
  const live = transfers.filter((t) => ['offered', 'transferring', 'queued'].includes(t.status));
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">FOLLOW THE FLOW</span>
          <h1>
            A little progress, in real time<span className="purple">.</span>
          </h1>
          <p>Every file, every connection. Right here as it happens.</p>
        </div>
        <button
          className="button button-secondary"
          onClick={() => useApp.setState({ pairingOpen: true })}
        >
          <Link2 size={17} />
          {connection === 'connected' ? connectionType : 'Connect a device'}
        </button>
      </div>
      <section className="panel overview-panel">
        <span className="stat-icon stat-purple">
          <Activity size={24} />
        </span>
        <div>
          <h2>{live.length} files in the flow</h2>
          <p>
            {formatBytes(bytes)} of {formatBytes(total)} ·{' '}
            {transfers.filter((t) => t.status === 'completed').length} completed ·{' '}
            {transfers.filter((t) => t.status === 'queued' || t.status === 'offered').length}{' '}
            pending · {transfers.filter((t) => t.status === 'failed').length} failed ·{' '}
            {transfers.filter((t) => t.status === 'cancelled').length} cancelled
          </p>
        </div>
        <strong>{total ? Math.round((bytes / total) * 100) : 0}%</strong>
      </section>
      <section className="panel selected-panel">
        <div className="panel-heading">
          <div className="tabs">
            {['all', 'sent', 'received'].map((value) => (
              <button
                className={filter === value ? 'active' : ''}
                onClick={() => setFilter(value)}
                key={value}
              >
                {value === 'all' ? 'All transfers' : value === 'sent' ? 'Sending' : 'Receiving'}
              </button>
            ))}
          </div>
          {live.length > 0 && (
            <button className="text-button danger" onClick={() => engine.cancelAll()}>
              <X size={15} />
              Cancel all
            </button>
          )}
        </div>
        <TransferList transfers={visible} />
      </section>
    </div>
  );
}
