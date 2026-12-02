import { useCallback, useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import { Modal } from '../ui/Modal';
import type { Transfer } from '../../types';
export function FilePreview({ transfer }: { transfer: Transfer }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open) return;
    if (transfer.file) {
      const source = URL.createObjectURL(transfer.file);
      setUrl(source);
      return () => URL.revokeObjectURL(source);
    }
    setUrl(transfer.url ?? '');
  }, [open, transfer.file, transfer.url]);
  if (!/^image\/(png|jpeg|gif|webp)$/.test(transfer.mime) || (!transfer.file && !transfer.url))
    return null;
  return (
    <>
      <button className="text-button" onClick={() => setOpen(true)}>
        <Eye size={14} />
        Preview
      </button>
      {open && (
        <Modal title={transfer.name} close={close}>
          {url && <img className="file-preview-image" src={url} alt={transfer.name} />}
        </Modal>
      )}
    </>
  );
}
