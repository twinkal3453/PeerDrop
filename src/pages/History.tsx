import { useCallback, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Download,
  History as HistoryIcon,
  Search,
  Trash2,
} from 'lucide-react';
import { useApp } from '../store/app-store';
import { FileIcon } from '../components/common/FileIcon';
import { Modal } from '../components/ui/Modal';
import { csvCell, downloadBlob, errorMessage, formatBytes, formatDuration } from '../utils/format';
export default function History() {
  const { history, clearHistory, toast } = useApp();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [date, setDate] = useState('');
  const [confirm, setConfirm] = useState(false);
  const close = useCallback(() => setConfirm(false), []);
  const records = useMemo(
    () =>
      history.filter(
        (t) =>
          (t.name.toLowerCase().includes(search.toLowerCase()) ||
            t.peer.toLowerCase().includes(search.toLowerCase())) &&
          (status === 'all' || t.status === status) &&
          (!date || new Date(t.updatedAt).toLocaleDateString('en-CA') === date),
      ),
    [history, search, status, date],
  );
  const csv = () => {
    // Prevent spreadsheet formula execution when opening peer-controlled names.
    const rows = [
      [
        'File',
        'Bytes',
        'Direction',
        'Device',
        'Date',
        'Duration seconds',
        'Average bytes/sec',
        'Status',
      ],
      ...records.map((t) => [
        t.name,
        t.size,
        t.direction,
        t.peer,
        new Date(t.updatedAt).toISOString(),
        ((t.endedAt ?? t.updatedAt) - t.startedAt) / 1000,
        t.bytes / Math.max(1, ((t.endedAt ?? t.updatedAt) - t.startedAt) / 1000),
        t.status,
      ]),
    ];
    downloadBlob(
      new Blob(['\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n')], {
        type: 'text/csv;charset=utf-8',
      }),
      'peerdrop-history.csv',
    );
  };
  return (
    <div className="page">
      <div className="page-heading">
        <div>
          <span className="eyebrow">A LITTLE LOOK BACK</span>
          <h1>
            Every file has a story<span className="purple">.</span>
          </h1>
          <p>Your sharing history, kept privately on this device.</p>
        </div>
        <div className="button-row">
          <button className="button button-secondary" onClick={csv} disabled={!records.length}>
            <Download size={17} />
            Export CSV
          </button>
          <button
            className="icon-button danger"
            aria-label="Clear transfer history"
            disabled={!history.length}
            onClick={() => setConfirm(true)}
          >
            <Trash2 size={19} />
          </button>
        </div>
      </div>
      <section className="panel history-panel">
        <div className="history-filters">
          <div className="search-field">
            <Search size={18} />
            <input
              aria-label="Search history"
              placeholder="Find a file or device…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="all">All statuses</option>
            {['completed', 'failed', 'cancelled', 'rejected'].map((s) => (
              <option key={s} value={s}>
                {s.charAt(0).toUpperCase() + s.slice(1)}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label="Filter by date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {(date || status !== 'all' || search) && (
            <button
              className="text-button"
              onClick={() => {
                setDate('');
                setStatus('all');
                setSearch('');
              }}
            >
              Reset
            </button>
          )}
        </div>
        {records.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>File</th>
                  <th>Direction / device</th>
                  <th>Date</th>
                  <th>Duration / average</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {records.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <div className="table-file">
                        <FileIcon name={t.name} mime={t.mime} />
                        <div>
                          <strong>{t.name}</strong>
                          <small>{formatBytes(t.size)}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className="direction-label">
                        {t.direction === 'sent' ? (
                          <ArrowUpRight size={15} />
                        ) : (
                          <ArrowDownLeft size={15} />
                        )}{' '}
                        {t.direction === 'sent' ? 'Sent to' : 'Received from'}
                      </span>
                      <small>{t.peer}</small>
                    </td>
                    <td>
                      {new Date(t.updatedAt).toLocaleDateString()}
                      <small>
                        {new Date(t.updatedAt).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </small>
                    </td>
                    <td>
                      {formatDuration(((t.endedAt ?? t.updatedAt) - t.startedAt) / 1000)}
                      <small>
                        {formatBytes(
                          t.bytes / Math.max(1, ((t.endedAt ?? t.updatedAt) - t.startedAt) / 1000),
                        )}
                        /s
                      </small>
                    </td>
                    <td>
                      <span className={`status-badge status-${t.status}`}>{t.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state history-empty">
            <span className="empty-icon">
              <HistoryIcon size={27} />
            </span>
            <h3>
              {history.length ? 'No files match that search.' : 'A fresh start looks good on you.'}
            </h3>
            <p>
              {history.length
                ? 'Try a different name, date, or status.'
                : 'Your completed, declined, and interrupted transfers will appear here.'}
            </p>
          </div>
        )}
        <div className="panel-footnote">
          {records.length} of {history.length} records · File contents are never saved in history.
        </div>
      </section>
      {confirm && (
        <Modal title="Clear your sharing history?" close={close}>
          <p>
            This removes all history records from this device. Downloaded files stay in your
            downloads folder.
          </p>
          <div className="button-row">
            <button
              className="button button-danger"
              onClick={() =>
                void clearHistory()
                  .then(() => {
                    close();
                    toast('Your transfer history has been cleared.');
                  })
                  .catch((e) => toast(errorMessage(e), 'error'))
              }
            >
              Clear history
            </button>
            <button className="button button-secondary" onClick={close}>
              Keep history
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
