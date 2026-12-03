// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  connectionIceServers,
  DEFAULT_STUN_URL,
  getIceServers,
  hasTurnServer,
  resetIceServers,
  setIceServerFields,
  setIceServers,
  validateIceServers,
  usesDefaultStun,
} from '../services/webrtc/ice-configuration.service';

beforeEach(resetIceServers);
afterEach(resetIceServers);

describe('Internet ICE configuration', () => {
  it('provides the requested Google STUN default only to Internet connections', () => {
    expect(getIceServers()).toEqual([{ urls: [DEFAULT_STUN_URL] }]);
    expect(usesDefaultStun(getIceServers())).toBe(true);
    expect(connectionIceServers('internet', getIceServers())).toEqual([
      { urls: [DEFAULT_STUN_URL] },
    ]);
    expect(connectionIceServers('local', getIceServers())).toEqual([]);
  });

  it('restores Google STUN and removes custom credentials when the session is reset', () => {
    setIceServerFields('turns:example.org:5349', 'private-user', 'private-password');
    expect(usesDefaultStun(getIceServers())).toBe(false);
    resetIceServers();
    expect(getIceServers()).toEqual([{ urls: [DEFAULT_STUN_URL] }]);
    const copy = getIceServers();
    (copy[0].urls as string[]).push('stun:unexpected.example');
    expect(getIceServers()).toEqual([{ urls: [DEFAULT_STUN_URL] }]);
  });

  it('requires configuration after explicitly clearing Internet servers and keeps local mode isolated', () => {
    expect(() => connectionIceServers('internet', [])).toThrow('Internet setup required');
    expect(connectionIceServers('local', [{ urls: 'turn:private.example:3478' }])).toEqual([]);
  });

  it('accepts provider URLs and credentials from the simple form without sharing mutable state', () => {
    setIceServerFields(
      ' stun:example.org:3478\nturns:example.org:5349?transport=tcp ',
      ' device-user ',
      'private-password',
    );
    const servers = getIceServers();
    expect(servers).toEqual([
      {
        urls: ['stun:example.org:3478', 'turns:example.org:5349?transport=tcp'],
        username: 'device-user',
        credential: 'private-password',
      },
    ]);
    expect(hasTurnServer(servers)).toBe(true);
    (servers[0].urls as string[]).push('stun:unexpected.example');
    servers[0].credential = 'changed';
    expect(getIceServers()[0].urls).toHaveLength(2);
    expect(getIceServers()[0].credential).toBe('private-password');
  });

  it('retains the last valid configuration after invalid edits', () => {
    setIceServers('[{"urls":"stun:example.org:3478"}]');
    expect(() => setIceServers('broken json')).toThrow('valid JSON');
    expect(() => setIceServers('[{"urls":"turn:example.org:3478"}]')).toThrow(
      'TURN requires the username and password',
    );
    expect(getIceServers()).toEqual([{ urls: ['stun:example.org:3478'] }]);
    expect(hasTurnServer(getIceServers())).toBe(false);
  });

  it.each([
    null,
    {},
    [null],
    [{ urls: [] }],
    [{ urls: 'https://example.org' }],
    [{ urls: 'stun:' }],
    [{ urls: 'stun:example.org:99999' }],
    [{ urls: 'stun:example.org:0' }],
    [{ urls: 'stun:example.org?transport=tcp' }],
    [{ urls: 'turn:user:password@example.org' }],
    [{ urls: 'turn:example.org:3478', username: 'user' }],
    [{ urls: 'turn:example.org:3478', username: ' ', credential: 'password' }],
    [{ urls: 'turn:example.org:3478', username: 'user', credential: '' }],
    Array.from({ length: 9 }, () => ({ urls: 'stun:example.org' })),
  ])('rejects invalid server configuration %# before contacting endpoints', (value) => {
    expect(() => validateIceServers(value)).toThrow();
  });

  it('accepts IPv6 server addresses and drops unsupported configuration fields', () => {
    expect(
      validateIceServers([{ urls: 'stun:[2001:db8::1]:3478', unexpected: 'ignored' }]),
    ).toEqual([{ urls: ['stun:[2001:db8::1]:3478'] }]);
  });
});
