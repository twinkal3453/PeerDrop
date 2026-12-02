import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { Modal } from '../components/ui/Modal';
import { FileIcon } from '../components/common/FileIcon';
import { QrCode } from '../features/connection/QrCode';
import { LIMITS } from '../config/constants';
describe('accessible interface', () => {
  it('names dialogs, focuses them and handles Escape', () => {
    const close = vi.fn();
    render(
      <Modal title="Pair your device" close={close}>
        <button>Copy payload</button>
      </Modal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Pair your device' });
    expect(dialog).toHaveFocus();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
  });
  it('renders file icons safely for untrusted filenames', () => {
    const { container } = render(
      <MemoryRouter>
        <FileIcon name="<script>alert(1)</script>.pdf" />
      </MemoryRouter>,
    );
    expect(container.querySelector('svg')).toBeInTheDocument();
    expect(container.querySelector('script')).not.toBeInTheDocument();
  });
  it('offers text and file alternatives when QR capacity is exceeded', () => {
    render(<QrCode payload={'a'.repeat(LIMITS.qr + 1)} />);
    expect(screen.getByText(/needs a little more room/)).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
  it('generates a real data URI with the requested library', async () => {
    render(<QrCode payload="PeerDrop QR library integration test" />);
    expect(await screen.findByRole('img')).toHaveAttribute(
      'src',
      expect.stringContaining('data:image/svg+xml;base64,'),
    );
  });
});
