import { useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, HardDrive } from 'lucide-react';
import { useApp } from '../../store/app-store';
import { engine } from '../../services/runtime';
import { Modal } from '../ui/Modal';
import { FileIcon } from './FileIcon';
import { errorMessage, formatBytes } from '../../utils/format';
export function IncomingRequest() {
  const incoming = useApp((s) =>
    s.transfers.find((t) => t.direction === 'received' && t.status === 'offered'),
  );
  const pathname = useLocation().pathname;
  const navigate = useNavigate();
  const close = useCallback(() => navigate('/receive'), [navigate]);
  if (!incoming || ['/receive', '/transfers'].includes(pathname)) return null;
  const accept = (disk: boolean) => {
    void engine
      .accept(incoming.id, disk)
      .catch((e) => useApp.getState().toast(errorMessage(e), 'error'));
  };
  return (
    <Modal title={`${incoming.peer} has something to share.`} close={close}>
      <div className="incoming-file">
        <FileIcon name={incoming.name} mime={incoming.mime} />
        <div>
          <strong>{incoming.name}</strong>
          <p>
            {formatBytes(incoming.size)} · {incoming.mime || 'Unknown type'}
          </p>
        </div>
      </div>
      <p>
        Accept this file only if you trust the connected device. You can review the connection
        fingerprint from the pairing dialog.
      </p>
      <div className="button-row">
        <button className="button button-primary" onClick={() => accept(false)}>
          <Check size={17} />
          Accept
        </button>
        {window.showSaveFilePicker && (
          <button className="button button-secondary" onClick={() => accept(true)}>
            <HardDrive size={17} />
            Save to disk
          </button>
        )}
        <button className="text-button danger" onClick={() => engine.reject(incoming.id)}>
          Decline
        </button>
      </div>
    </Modal>
  );
}
