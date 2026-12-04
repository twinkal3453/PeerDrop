import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { IceSettings } from '../features/connection/IceSettings';
import { ConnectionDialog } from '../features/connection/ConnectionDialog';
import {
  DEFAULT_STUN_URL,
  getIceServers,
  resetIceServers,
  setIceServers,
} from '../services/webrtc/ice-configuration.service';
import { DEFAULT_SETTINGS } from '../config/constants';
import { useApp } from '../store/app-store';

beforeEach(() => {
  resetIceServers();
  useApp.setState({
    settings: { ...DEFAULT_SETTINGS, mode: 'internet' },
    connection: 'idle',
    connectionError: '',
    connectionWarning: '',
    localPayload: '',
    localRole: null,
    pairingInvitation: undefined,
  });
});
afterEach(() => {
  resetIceServers();
  useApp.setState({ settings: DEFAULT_SETTINGS, toasts: [] });
});

it('prefills Google STUN and enables Internet pairing without applying settings', () => {
  const settings = render(<IceSettings locked={false} />);
  expect(screen.getByRole('status')).toHaveTextContent('Default Google STUN is ready');
  expect(screen.getByLabelText('Server URLs (one per line)')).toHaveValue(DEFAULT_STUN_URL);
  expect(screen.getByLabelText('TURN username')).toHaveValue('');
  expect(screen.getByLabelText('TURN password')).toHaveValue('');
  settings.unmount();
  render(
    <MemoryRouter>
      <ConnectionDialog />
    </MemoryRouter>,
  );
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Generate connection offer' })).toBeEnabled();
});

it('restores the default from Settings after servers have been explicitly cleared', () => {
  setIceServers('[]');
  render(<IceSettings locked={false} />);
  expect(screen.getByRole('status')).toHaveTextContent('Internet setup required');
  fireEvent.click(screen.getByRole('button', { name: 'Use default Google STUN' }));
  expect(screen.getByRole('status')).toHaveTextContent('Default Google STUN is ready');
  expect(getIceServers()).toEqual([{ urls: [DEFAULT_STUN_URL] }]);
});

it('guides users to Settings and blocks pairing after explicitly clearing Internet servers', () => {
  setIceServers('[]');
  render(
    <MemoryRouter>
      <ConnectionDialog />
    </MemoryRouter>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('Internet setup required');
  expect(screen.getByRole('link', { name: 'Configure Internet connection' })).toHaveAttribute(
    'href',
    '/settings',
  );
  expect(screen.getByRole('button', { name: 'Generate connection offer' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'I’m receiving' }));
  fireEvent.change(screen.getByRole('textbox', { name: 'Paste offer' }), {
    target: { value: 'PD1.payload' },
  });
  expect(screen.getByRole('button', { name: 'Create answer' })).toBeDisabled();
});

it('retains the applied server details when Settings is reopened during the same session', () => {
  const first = render(<IceSettings locked={false} />);
  fireEvent.change(screen.getByLabelText('Server URLs (one per line)'), {
    target: { value: 'turns:example.org:5349?transport=tcp' },
  });
  fireEvent.change(screen.getByLabelText('TURN username'), { target: { value: 'user' } });
  fireEvent.change(screen.getByLabelText('TURN password'), { target: { value: 'password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply for this session' }));
  expect(screen.getByRole('status')).toHaveTextContent('TURN configuration applied');
  first.unmount();
  render(<IceSettings locked={false} />);
  expect(screen.getByLabelText('Server URLs (one per line)')).toHaveValue(
    'turns:example.org:5349?transport=tcp',
  );
  expect(screen.getByLabelText('TURN username')).toHaveValue('user');
  expect(screen.getByLabelText('TURN password')).toHaveValue('password');
  expect(screen.getByLabelText('TURN password')).toHaveAttribute('type', 'password');
});

it('reports incomplete TURN credentials inline without replacing an applied STUN server', () => {
  setIceServers('[{"urls":"stun:example.org:3478"}]');
  render(<IceSettings locked={false} />);
  fireEvent.change(screen.getByLabelText('Server URLs (one per line)'), {
    target: { value: 'turn:example.org:3478' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Apply for this session' }));
  expect(screen.getByRole('alert')).toHaveTextContent('TURN requires the username and password');
  expect(getIceServers()).toEqual([{ urls: ['stun:example.org:3478'] }]);
});

it('locks server edits during an active pairing', () => {
  render(<IceSettings locked />);
  expect(screen.getByLabelText('Server URLs (one per line)')).toBeDisabled();
  expect(screen.getByLabelText('TURN username')).toBeDisabled();
  expect(screen.getByLabelText('TURN password')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Apply for this session' })).toBeDisabled();
});

it('offers Settings directly after Internet pairing fails and closes the pairing dialog', () => {
  useApp.setState({
    pairingOpen: true,
    connection: 'failed',
    connectionError: 'Connection failed. STUN alone cannot connect every pair of networks.',
  });
  render(
    <MemoryRouter>
      <ConnectionDialog />
    </MemoryRouter>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('STUN alone cannot connect');
  const link = screen.getByRole('link', { name: 'Configure Internet connection' });
  expect(link).toHaveAttribute('href', '/settings');
  fireEvent.click(link);
  expect(useApp.getState().pairingOpen).toBe(false);
});

it('does not direct local pairing failures to external Internet servers', () => {
  useApp.setState({
    settings: DEFAULT_SETTINGS,
    connection: 'failed',
    connectionError: 'Connection failed. Check that both devices share a network.',
  });
  render(
    <MemoryRouter>
      <ConnectionDialog />
    </MemoryRouter>,
  );
  expect(screen.getByRole('alert')).toHaveTextContent('both devices share a network');
  expect(screen.queryByRole('link', { name: 'Configure Internet connection' })).toBeNull();
});

it('shows gathering warnings beside a generated answer without reporting a failed connection', () => {
  useApp.setState({
    connection: 'waiting',
    localRole: 'answer',
    localPayload: 'PD1.test-answer',
    connectionWarning:
      'No STUN-discovered address or TURN relay was found. Your network may block STUN.',
  });
  render(
    <MemoryRouter>
      <ConnectionDialog />
    </MemoryRouter>,
  );
  expect(screen.getByRole('status', { name: 'Connection gathering warning' })).toHaveTextContent(
    'No STUN-discovered address or TURN relay',
  );
  expect(screen.getByRole('textbox', { name: 'Connection answer' })).toHaveValue('PD1.test-answer');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('button', { name: 'Start a fresh connection' })).toBeEnabled();
});

it('requires explicit mode selection before accepting an imported Internet invitation', () => {
  useApp.setState({
    settings: DEFAULT_SETTINGS,
    pairingInvitation: {
      input: 'PD1.imported',
      type: 'offer',
      mode: 'internet',
      name: '<img src=x onerror=alert(1)>',
    },
  });
  const { container } = render(
    <MemoryRouter>
      <ConnectionDialog />
    </MemoryRouter>,
  );
  expect(screen.getByRole('status', { name: 'Pairing invitation' })).toHaveTextContent(
    'Internet pairing contacts Google STUN',
  );
  expect(screen.getByRole('textbox', { name: 'Paste offer' })).toHaveValue('PD1.imported');
  expect(screen.getByRole('button', { name: 'Accept offer and create answer' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Use Internet for this invitation' })).toBeEnabled();
  expect(container.querySelector('img[src=x]')).toBeNull();
});
