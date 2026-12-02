import {
  Check,
  Download,
  RotateCcw,
  X,
  ArrowUpRight,
  ArrowDownLeft,
  HardDrive,
  Trash2,
} from 'lucide-react';
import { engine } from '../../services/runtime';
import { useApp } from '../../store/app-store';
import { errorMessage, formatBytes, formatDuration, transferMetrics } from '../../utils/format';
import type { Transfer } from '../../types';
import { FileIcon } from './FileIcon';
import { FilePreview } from './FilePreview';
const finished = new Set(['completed', 'failed', 'cancelled', 'rejected']);
export function TransferList({
  transfers,
  compact = false,
}: {
  transfers: Transfer[];
  compact?: boolean;
}) {
  const toast = useApp((s) => s.toast);
  const act = (action: () => void | Promise<void>) => {
    try {
      void Promise.resolve(action()).catch((e) => toast(errorMessage(e), 'error'));
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  if (!transfers.length)
    return (
      <div className="empty-state">
        <span className="empty-icon">
          <Download size={25} />
        </span>
        <h3>Nothing in transit. Yet.</h3>
        <p>Your files and their progress will appear here.</p>
      </div>
    );
  return (
    <div className="transfer-list">
      {transfers.map((t) => {
        const metrics = transferMetrics(t.bytes, t.size, t.startedAt, t.endedAt);
        return (
          <article className="transfer-row" key={t.id}>
            <div className="transfer-main">
              <FileIcon name={t.name} mime={t.mime} />
              <div className="file-info">
                <strong title={t.name}>{t.name}</strong>
                <span>
                  {formatBytes(t.size)} <span className="dot-divider">·</span>{' '}
                  {t.direction === 'sent' ? (
                    <ArrowUpRight size={12} />
                  ) : (
                    <ArrowDownLeft size={12} />
                  )}{' '}
                  {t.peer}
                </span>
              </div>
              <span className={`status-badge status-${t.status}`}>
                {t.status === 'completed' && <Check size={12} />}{' '}
                {t.status === 'offered'
                  ? 'Awaiting approval'
                  : t.status === 'queued'
                    ? 'Ready to send'
                    : t.status.charAt(0).toUpperCase() + t.status.slice(1)}
              </span>
            </div>
            {!compact && (
              <>
                {t.status === 'transferring' && (
                  <div className="progress-section">
                    <div
                      className="progress-track"
                      role="progressbar"
                      aria-label={`${t.name} progress`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(metrics.percent)}
                    >
                      <span style={{ width: `${metrics.percent}%` }} />
                    </div>
                    <div className="progress-label">
                      <span>
                        {formatBytes(t.bytes)} / {formatBytes(t.size)} · {formatBytes(t.speed)}/s
                      </span>
                      <span>
                        {Math.round(metrics.percent)}% · {formatDuration(metrics.eta)} left
                      </span>
                    </div>
                    <div className="muted small">
                      {formatBytes(metrics.remaining)} remaining · Average{' '}
                      {formatBytes(metrics.average)}/s · {formatDuration(metrics.elapsed)} elapsed
                    </div>
                  </div>
                )}
                {t.error && <p className="inline-error">{t.error}</p>}
                <div className="transfer-actions">
                  <FilePreview transfer={t} />
                  {t.direction === 'received' && t.status === 'offered' && (
                    <>
                      <button
                        className="button button-primary button-sm"
                        onClick={() => act(() => engine.accept(t.id, false))}
                      >
                        <Check size={15} />
                        Accept
                      </button>
                      {window.showSaveFilePicker && (
                        <button
                          className="button button-secondary button-sm"
                          onClick={() => act(() => engine.accept(t.id, true))}
                        >
                          <HardDrive size={15} />
                          Save directly to disk
                        </button>
                      )}
                      <button
                        className="text-button"
                        onClick={() => act(() => engine.reject(t.id))}
                      >
                        Decline
                      </button>
                    </>
                  )}
                  {t.url && (
                    <a className="button button-primary button-sm" download={t.name} href={t.url}>
                      <Download size={15} />
                      Save file
                    </a>
                  )}
                  {t.status === 'completed' && t.savedToDisk && (
                    <span className="success small">
                      <Check size={15} />
                      Saved to your device
                    </span>
                  )}
                  {t.file && ['failed', 'cancelled', 'rejected'].includes(t.status) && (
                    <button className="text-button" onClick={() => act(() => engine.retry(t.id))}>
                      <RotateCcw size={14} />
                      Retry
                    </button>
                  )}
                  {!finished.has(t.status) &&
                    !(t.direction === 'received' && t.status === 'offered') && (
                      <button className="text-button" onClick={() => engine.cancel(t.id)}>
                        <X size={14} />
                        {t.status === 'queued' ? 'Remove' : 'Cancel'}
                      </button>
                    )}
                  {finished.has(t.status) && (
                    <button
                      className="text-button"
                      aria-label={`Remove ${t.name}`}
                      onClick={() => engine.remove(t.id)}
                    >
                      <Trash2 size={14} />
                      {t.url ? 'Release file' : 'Dismiss'}
                    </button>
                  )}
                  <span className="file-detail">
                    {t.name.split('.').pop()?.toUpperCase()} ·{' '}
                    {t.mime || 'application/octet-stream'}
                  </span>
                </div>
              </>
            )}
          </article>
        );
      })}
    </div>
  );
}
