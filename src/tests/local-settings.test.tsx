import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import Settings from '../pages/Settings';
import { ConnectionDialog } from '../features/connection/ConnectionDialog';
import { DEFAULT_SETTINGS } from '../config/constants';
import { useApp } from '../store/app-store';
import { storage } from '../services/storage/indexed-db.service';
import { EMPTY_LOCAL_PAIRING } from '../services/webrtc/local-pairing.service';

beforeEach(() =>
  useApp.setState({
    settings: DEFAULT_SETTINGS,
    localPairing: EMPTY_LOCAL_PAIRING,
    connection: 'idle',
    connectionError: '',
    connectionWarning: '',
    localPayload: '',
    localRole: null,
    pairingInvitation: undefined,
  }),
);
afterEach(() => useApp.setState({ settings: DEFAULT_SETTINGS, toasts: [] }));

it('removes Internet and ICE credential controls from Settings', () => {
  render(
    <MemoryRouter>
      <Settings />
    </MemoryRouter>,
  );
  expect(screen.getByText(/Same-network sharing only/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Internet/ })).toBeNull();
  expect(screen.queryByLabelText('TURN password')).toBeNull();
  expect(screen.queryByLabelText('Server URLs (one per line)')).toBeNull();
});
it('normalizes old Internet preferences to local and cannot re-enable them with a stale patch', async () => {
  const legacy = {
    ...DEFAULT_SETTINGS,
    deviceName: 'Previous device',
    mode: 'internet',
  } as unknown as typeof DEFAULT_SETTINGS;
  await storage.saveSettings(legacy);
  await useApp.getState().hydrate();
  expect(useApp.getState().settings).toMatchObject({
    deviceName: 'Previous device',
    mode: 'local',
  });
  useApp
    .getState()
    .updateSettings({ mode: 'internet' } as unknown as Partial<typeof DEFAULT_SETTINGS>);
  expect(useApp.getState().settings.mode).toBe('local');
});
it('explains the helper and keeps manual local pairing available', async () => {
  render(
    <MemoryRouter>
      <ConnectionDialog />
    </MemoryRouter>,
  );
  expect(screen.getByRole('region', { name: 'One-scan local pairing' })).toHaveTextContent(
    'Pair with one scan',
  );
  expect(await screen.findByRole('link', { name: 'Open local sender' })).toHaveAttribute(
    'href',
    'http://127.0.0.1:4175/#/send',
  );
  expect(screen.getByRole('button', { name: 'Generate connection offer' })).toBeEnabled();
});
it('keeps peer labels as text in the manual invitation', () => {
  useApp.setState({
    pairingInvitation: {
      input: 'PD1.imported',
      type: 'offer',
      mode: 'local',
      name: '<img src=x onerror=alert(1)>',
    },
  });
  const { container } = render(
    <MemoryRouter>
      <ConnectionDialog />
    </MemoryRouter>,
  );
  expect(screen.getByRole('status', { name: 'Pairing invitation' })).toHaveTextContent(
    '<img src=x',
  );
  expect(container.querySelector('img[src=x]')).toBeNull();
});
