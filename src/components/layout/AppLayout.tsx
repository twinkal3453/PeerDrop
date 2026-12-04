import { useEffect, useState, lazy, Suspense, useCallback } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import {
  Activity,
  ArrowDownToLine,
  ArrowUpFromLine,
  Bell,
  Check,
  ChevronDown,
  CircleHelp,
  Download,
  Globe2,
  History,
  LayoutDashboard,
  Link2,
  Menu,
  Monitor,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useApp } from '../../store/app-store';
import { usePwa } from '../../hooks/usePwa';
import { peer } from '../../services/runtime';
import { Modal } from '../ui/Modal';
import { COPY } from '../../config/constants';
import { IncomingRequest } from '../common/IncomingRequest';
import { PairingLinkImport } from '../../features/connection/PairingLinkImport';
const ConnectionDialog = lazy(() =>
  import('../../features/connection/ConnectionDialog').then((m) => ({
    default: m.ConnectionDialog,
  })),
);
const navigation = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/send', label: 'Send files', icon: ArrowUpFromLine },
  { to: '/receive', label: 'Receive files', icon: ArrowDownToLine },
  { to: '/transfers', label: 'Active transfers', icon: Activity },
  { to: '/history', label: 'Transfer history', icon: History },
];
export function AppLayout() {
  const { settings, connection, connectionError, pairingOpen, peerName, toasts, transfers } =
    useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const [disconnect, setDisconnect] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const pwa = usePwa();
  const location = useLocation();
  const closeHelp = useCallback(() => setHelp(false), []);
  const closeDisconnect = useCallback(() => setDisconnect(false), []);
  const active = transfers.filter((t) => ['offered', 'transferring'].includes(t.status)).length;
  useEffect(() => {
    setMobileOpen(false);
    document.getElementById('main-content')?.focus();
  }, [location.pathname]);
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.dataset.theme =
        settings.theme === 'system' ? (media.matches ? 'dark' : 'light') : settings.theme;
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [settings.theme]);
  const connected = connection === 'connected';
  return (
    <div className="app-layout">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {mobileOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`} aria-label="Main navigation">
        <Link className="brand" to="/">
          <img src="./icon.svg" width="38" height="38" alt="" />
          <span>
            PeerDrop<span className="brand-dot">.</span>
          </span>
        </Link>
        <button
          className="icon-button mobile-close"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        >
          <X />
        </button>
        <div className="workspace-label">YOUR WORKSPACE</div>
        <nav>
          {navigation.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              aria-label={item.label}
              end={item.to === '/'}
              className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}
            >
              <item.icon size={19} />
              <span>{item.label}</span>
              {item.to === '/transfers' && active > 0 && (
                <span className="nav-count" aria-hidden="true">
                  {active}
                </span>
              )}
            </NavLink>
          ))}
          <div className="nav-divider" />
          <NavLink
            to="/settings"
            className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}
          >
            <Settings size={19} />
            <span>Settings</span>
          </NavLink>
          <NavLink
            to="/about"
            className={({ isActive }) => `nav-item ${isActive ? 'nav-active' : ''}`}
          >
            <CircleHelp size={19} />
            <span>About PeerDrop</span>
          </NavLink>
        </nav>
        <div className="sidebar-bottom">
          <div className="privacy-mini">
            <span className="privacy-mini-icon">
              <ShieldCheck size={23} />
            </span>
            <strong>Just between devices.</strong>
            <p>
              No cloud. No accounts.
              <br />
              Your files stay yours.
            </p>
            <Link to="/about">A little about your privacy</Link>
          </div>
          <button className="device-profile" onClick={() => useApp.setState({ pairingOpen: true })}>
            <span className="device-avatar">
              <Monitor size={19} />
            </span>
            <span>
              <strong>{settings.deviceName}</strong>
              <small>
                <span className={`status-dot ${connected ? 'green' : ''}`} />
                {connected ? 'Connected' : 'Ready to connect'}
              </small>
            </span>
            <ChevronDown size={15} />
          </button>
        </div>
      </aside>
      <div className="main-wrapper">
        <header className="topbar">
          <div className="topbar-start">
            <button
              className="icon-button menu-toggle"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={22} />
            </button>
            <span className={`mode-pill ${settings.mode === 'internet' ? 'mode-internet' : ''}`}>
              {settings.mode === 'local' ? <Wifi size={14} /> : <Globe2 size={14} />}{' '}
              {settings.mode === 'local' ? 'Local network' : 'Internet mode'}
              <span className="mode-dot" />
            </span>
            <span className="topbar-caption">A direct connection. A simpler way.</span>
          </div>
          <div className="topbar-actions">
            {!pwa.online && (
              <span className="offline-badge">
                <WifiOff size={14} />
                Offline
              </span>
            )}
            <button
              className="icon-button theme-toggle"
              aria-label={
                settings.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
              }
              onClick={() =>
                useApp.getState().updateSettings({
                  theme: document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark',
                })
              }
            >
              {settings.theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
            </button>
            <div className="notification-wrap">
              <button
                className="icon-button"
                aria-label="Notifications"
                aria-expanded={notifications}
                onClick={() => setNotifications(!notifications)}
              >
                <Bell size={19} />
                {active > 0 && <span className="notification-dot" />}
              </button>
              {notifications && (
                <div className="notification-popover">
                  <strong>You’re all caught up.</strong>
                  <p>
                    {active
                      ? `${active} transfer${active > 1 ? 's' : ''} need your attention.`
                      : 'Connection and transfer updates will appear as they happen.'}
                  </p>
                  <Link to="/transfers" onClick={() => setNotifications(false)}>
                    View transfers
                  </Link>
                </div>
              )}
            </div>
            <span className="topbar-divider" />
            <button className="help-button" onClick={() => setHelp(true)}>
              <CircleHelp size={17} />
              <span>How it works</span>
            </button>
          </div>
        </header>
        <PairingLinkImport />
        {pwa.needRefresh && (
          <div className="update-banner">
            <span>
              A fresh version of PeerDrop is ready. Finish active transfers before updating.
            </span>
            <button className="text-button" onClick={() => void pwa.update()}>
              Update app
            </button>
          </div>
        )}
        {connectionError && !pairingOpen && (
          <div className="connection-error-banner" role="alert">
            <span>{connectionError}</span>
            <button className="text-button" onClick={() => useApp.setState({ pairingOpen: true })}>
              Reconnect
            </button>
          </div>
        )}
        <main id="main-content" tabIndex={-1}>
          <Suspense
            fallback={
              <div className="page skeleton-page">
                <div className="skeleton" />
                <div className="skeleton" />
              </div>
            }
          >
            <Outlet context={{ ...pwa, openHelp: () => setHelp(true) }} />
          </Suspense>
        </main>
        <footer className="app-footer">
          <span>
            <ShieldCheck size={13} /> Made for sharing. Built for privacy.
          </span>
          <span>
            PeerDrop v1.0 <span className="footer-separator">·</span>{' '}
            <Link to="/about">A little more about us</Link>
          </span>
        </footer>
      </div>
      <IncomingRequest />
      <div className="toast-region" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            {t.kind === 'info' ? <Check size={18} /> : <CircleHelp size={18} />}
            <span>{t.message}</span>
            <button
              className="icon-button"
              aria-label="Dismiss notification"
              onClick={() =>
                useApp.setState((s) => ({ toasts: s.toasts.filter((item) => item.id !== t.id) }))
              }
            >
              <X size={15} />
            </button>
          </div>
        ))}
      </div>
      {pairingOpen && (
        <Suspense
          fallback={
            <div className="modal-overlay">
              <div className="modal skeleton">Loading pairing…</div>
            </div>
          }
        >
          <ConnectionDialog />
        </Suspense>
      )}
      {help && (
        <Modal title="A direct route to your other device." close={closeHelp}>
          <div className="how-steps">
            <div>
              <span>
                <ArrowUpFromLine size={22} />
              </span>
              <section>
                <h3>Pick what you’d like to share.</h3>
                <p>
                  Choose files on the sending device. Open PeerDrop on both devices, on the same
                  network.
                </p>
              </section>
            </div>
            <div>
              <span>
                <Link2 size={22} />
              </span>
              <section>
                <h3>Make the introduction.</h3>
                <p>
                  The sender generates an offer. The receiver scans or pastes it, creates an answer,
                  and shares it back. Paste the answer on the sender.
                </p>
              </section>
            </div>
            <div>
              <span>
                <ShieldCheck size={22} />
              </span>
              <section>
                <h3>Compare, accept, and share.</h3>
                <p>
                  Compare connection fingerprints through a trusted channel. The receiver approves
                  each file; it travels over an encrypted WebRTC connection.
                </p>
              </section>
            </div>
          </div>
          <div className="notice small">
            <Wifi size={20} />
            <p>
              {COPY.localHelp} {COPY.offlineHelp}
            </p>
          </div>
          <button className="button button-primary" onClick={closeHelp}>
            Got it, let’s share
          </button>
        </Modal>
      )}
      {disconnect && (
        <Modal title={`Disconnect from ${peerName}?`} close={closeDisconnect}>
          <p>Active transfers will stop. You can generate a fresh connection to share again.</p>
          <div className="button-row">
            <button
              className="button button-danger"
              onClick={() => {
                peer.disconnect();
                closeDisconnect();
              }}
            >
              Disconnect
            </button>
            <button className="button button-secondary" onClick={closeDisconnect}>
              Keep connected
            </button>
          </div>
        </Modal>
      )}
      {connected && (
        <button className="connection-floating" onClick={() => setDisconnect(true)}>
          <span className="status-dot green" />
          {peerName}
          <span>Disconnect</span>
        </button>
      )}
      {pwa.canInstall && (
        <button className="install-floating" onClick={() => void pwa.install()}>
          <Download size={16} />
          Install PeerDrop
        </button>
      )}
    </div>
  );
}
