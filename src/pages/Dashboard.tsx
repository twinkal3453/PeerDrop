import { Link, useOutletContext } from 'react-router-dom';
import {
  Activity,
  ArrowDownLeft,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CheckCheck,
  Clock3,
  File,
  FolderOpen,
  HardDrive,
  Laptop,
  Link2,
  LockKeyhole,
  Monitor,
  Plus,
  Radio,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wifi,
} from 'lucide-react';
import { useApp } from '../store/app-store';
import { formatBytes } from '../utils/format';
import { FileIcon } from '../components/common/FileIcon';
import { COPY } from '../config/constants';
export default function Dashboard() {
  const { settings, connection, history, transfers, peerName, hydrated } = useApp();
  const { openHelp } = useOutletContext<{ openHelp: () => void }>();
  const completed = history.filter((t) => t.status === 'completed');
  const sent = completed.filter((t) => t.direction === 'sent').length;
  const received = completed.length - sent;
  const total = completed.reduce((n, t) => n + t.size, 0);
  const active = transfers.filter((t) => ['transferring', 'offered'].includes(t.status));
  const connected = connection === 'connected';
  return (
    <div className="page dashboard-page">
      <div className="page-heading">
        <div>
          <div className="eyebrow greeting">
            <span className="greeting-line" />
            YOUR FILES. YOUR CONNECTION.
          </div>
          <h1>
            Share a little more freely<span className="purple">.</span>
          </h1>
          <p>Big ideas, small files, and everything in between. Just drop it.</p>
        </div>
        <button
          className="button button-secondary"
          onClick={() => useApp.setState({ pairingOpen: true })}
        >
          <Plus size={17} />
          Connect a device
        </button>
      </div>
      <section className="welcome-banner">
        <div className="welcome-content">
          <span className="hero-badge">
            <Sparkles size={14} /> LESS FRICTION. MORE SHARING.
          </span>
          <h2>
            From your device.
            <br />
            Straight to theirs.
          </h2>
          <p>
            No uploads. No waiting on the cloud.
            <br />
            Just a private connection between you and your files.
          </p>
          <button className="hero-link" onClick={openHelp}>
            Meet your new way to share{' '}
            <span>
              <Plus size={14} />
            </span>
          </button>
        </div>
        <div className="device-scene" aria-hidden="true">
          <div className="orbit orbit-one" />
          <div className="orbit orbit-two" />
          <div className="orbit orbit-three" />
          <div className="scene-spark spark-one">✦</div>
          <div className="scene-spark spark-two">✧</div>
          <div className="scene-laptop">
            <div className="laptop-screen">
              <span className="screen-dot" />
              <div className="screen-file">
                <FolderOpen size={33} />
              </div>
              <span className="screen-line" />
              <span className="screen-line short" />
            </div>
            <div className="laptop-base" />
          </div>
          <div className="scene-link">
            <Link2 size={25} />
          </div>
          <div className="scene-phone">
            <div className="phone-notch" />
            <div className="phone-file">
              <Check size={22} />
            </div>
            <span className="phone-line" />
            <span className="phone-line short" />
          </div>
          <div className="scene-file floating-file-one">
            <File size={23} />
          </div>
          <div className="scene-file floating-file-two">
            <File size={20} />
          </div>
          <div className="encrypted-chip">
            <LockKeyhole size={12} />
            End-to-end encrypted
          </div>
        </div>
      </section>
      <div className="share-actions">
        <Link to="/send" className="action-card action-send">
          <span className="action-icon">
            <ArrowUpFromLine size={26} />
          </span>
          <div>
            <h2>Send files</h2>
            <p>A little something to pass along?</p>
            <span className="action-cta">
              Select files <Plus size={15} />
            </span>
          </div>
          <span className="card-decoration" />
        </Link>
        <Link to="/receive" className="action-card action-receive">
          <span className="action-icon">
            <ArrowDownToLine size={26} />
          </span>
          <div>
            <h2>Receive files</h2>
            <p>Make room for something good.</p>
            <span className="action-cta">
              Connect & receive <Plus size={15} />
            </span>
          </div>
          <span className="card-decoration" />
        </Link>
      </div>
      <section className="stats-grid" aria-label="Transfer statistics">
        <div className="stat-card">
          <span className="stat-icon stat-purple">
            <ArrowUpFromLine size={20} />
          </span>
          <div>
            <span>Files sent</span>
            <strong>
              {hydrated ? sent : '—'}
              <small>files shared</small>
            </strong>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon stat-mint">
            <ArrowDownToLine size={20} />
          </span>
          <div>
            <span>Files received</span>
            <strong>
              {hydrated ? received : '—'}
              <small>files welcomed</small>
            </strong>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon stat-blue">
            <HardDrive size={20} />
          </span>
          <div>
            <span>Total transferred</span>
            <strong>
              {formatBytes(total)}
              <small>and counting</small>
            </strong>
          </div>
        </div>
        <div className="stat-card">
          <span className="stat-icon stat-peach">
            <Activity size={20} />
          </span>
          <div>
            <span>Active transfers</span>
            <strong>
              {active.length}
              <small>{active.length ? 'in the flow' : 'all quiet for now'}</small>
            </strong>
          </div>
        </div>
      </section>
      <div className="dashboard-lower">
        <section className="panel recent-panel">
          <div className="panel-heading">
            <h2>
              Recent activity <span className="subtle-count">{history.length}</span>
            </h2>
            <Link to="/history" className="text-button">
              View history
            </Link>
          </div>
          {history.length ? (
            <div className="recent-list">
              {history.slice(0, 4).map((t) => (
                <div className="recent-row" key={t.id}>
                  <FileIcon name={t.name} mime={t.mime} />
                  <div className="file-info">
                    <strong>{t.name}</strong>
                    <span>
                      {t.direction === 'sent' ? 'Sent to' : 'Received from'} {t.peer} ·{' '}
                      {formatBytes(t.size)}
                    </span>
                  </div>
                  <span className={`status-badge status-${t.status}`}>{t.status}</span>
                  <span className="recent-date">
                    {new Date(t.updatedAt).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                    })}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="activity-empty">
              <div className="activity-illustration">
                <span>
                  <ArrowUpFromLine size={22} />
                </span>
                <i />
                <span>
                  <ArrowDownLeft size={22} />
                </span>
              </div>
              <h3>Every good connection starts somewhere.</h3>
              <p>
                Your shared files will find a little home here.
                <br />
                Send your first file to get things moving.
              </p>
              <Link to="/send" className="text-button">
                Let’s share something <Plus size={14} />
              </Link>
            </div>
          )}
          <div className="panel-footnote">
            <Clock3 size={13} />
            Your transfer history stays on this device.
          </div>
        </section>
        <section className="panel device-panel">
          <div className="panel-heading">
            <h2>Your connection</h2>
            <span className={`status-badge ${connected ? 'status-completed' : 'status-idle'}`}>
              {connected ? 'Connected' : 'Standby'}
            </span>
          </div>
          <div className="local-device-graphic">
            <span className="device-halo" />
            <Monitor size={38} />
            <span className="device-check">
              <Check size={12} />
            </span>
          </div>
          <h3>{settings.deviceName}</h3>
          <p className="device-subtitle">
            This device <span>·</span> {settings.mode === 'local' ? 'Local mode' : 'Internet mode'}
          </p>
          <div className="connection-detail">
            <span>
              <Wifi size={15} />
              {settings.mode === 'local'
                ? 'Same network, closer together'
                : 'Your configured ICE servers'}
            </span>
            <span>
              <ShieldCheck size={15} />
              {connected ? `Connected to ${peerName}` : 'Ready for a private connection'}
            </span>
          </div>
          <button
            className="button button-secondary button-full"
            onClick={() => useApp.setState({ pairingOpen: true })}
          >
            <Link2 size={16} />
            {connected ? 'View connection' : 'Pair another device'}
          </button>
          <p className="pair-note">No automatic discovery. Just a simple, secure pairing.</p>
        </section>
      </div>
      <section className="trust-strip">
        <span className="trust-lock">
          <ShieldCheck size={24} />
        </span>
        <div>
          <strong>Good things are better kept between you.</strong>
          <p>{COPY.privacy}</p>
        </div>
        <span className="trust-tag">
          <CheckCheck size={15} />
          Private by design
        </span>
      </section>
      <div className="device-compatibility">
        <span>ONE LITTLE APP. ALL YOUR DEVICES.</span>
        <div>
          <Laptop size={15} />
          Desktop <span>·</span>
          <Smartphone size={15} />
          Mobile <span>·</span>
          <Radio size={15} />
          No account needed
        </div>
      </div>
    </div>
  );
}
