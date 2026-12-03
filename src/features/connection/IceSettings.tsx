import { useState } from 'react';
import { useApp } from '../../store/app-store';
import {
  getIceServers,
  hasTurnServer,
  INTERNET_SETUP_HELP,
  resetIceServers,
  setIceServerFields,
  setIceServers,
  usesDefaultStun,
} from '../../services/webrtc/ice-configuration.service';
import { errorMessage } from '../../utils/format';

export function IceSettings({ locked }: { locked: boolean }) {
  const [applied, setApplied] = useState(getIceServers);
  const first = applied[0];
  const [urls, setUrls] = useState(() =>
    (typeof first?.urls === 'string' ? [first.urls] : (first?.urls ?? [])).join('\n'),
  );
  const [username, setUsername] = useState(first?.username ?? '');
  const [credential, setCredential] = useState(first?.credential ?? '');
  const [json, setJson] = useState(() => JSON.stringify(applied, null, 2));
  const [error, setError] = useState('');
  const apply = (action: () => void) => {
    setError('');
    try {
      action();
      const servers = getIceServers();
      setApplied(servers);
      setJson(JSON.stringify(servers, null, 2));
      const server = servers[0];
      setUrls((typeof server?.urls === 'string' ? [server.urls] : (server?.urls ?? [])).join('\n'));
      setUsername(server?.username ?? '');
      setCredential(server?.credential ?? '');
      useApp.getState().toast('ICE configuration applied for this session.');
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  return (
    <div className="ice-settings">
      <p className="small" role="status" aria-label="Internet server configuration">
        {!applied.length
          ? INTERNET_SETUP_HELP
          : usesDefaultStun(applied)
            ? 'Default Google STUN is ready. No username or password is needed. Some networks still need an authenticated TURN relay to connect.'
            : hasTurnServer(applied)
              ? 'TURN configuration applied for this session. Server connectivity will be checked when you pair.'
              : 'STUN configuration applied for this session. Some networks, including mobile data, need an authenticated TURN relay to connect.'}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          apply(() => setIceServerFields(urls, username, credential));
        }}
      >
        <fieldset disabled={locked} className="ice-fields">
          <legend>Server details from your STUN/TURN provider</legend>
          <label className="field">
            Server URLs (one per line)
            <textarea
              rows={3}
              maxLength={16000}
              spellCheck={false}
              required
              value={urls}
              onChange={(event) => setUrls(event.target.value)}
              placeholder="turns:your-server.example:5349?transport=tcp"
            />
          </label>
          <label className="field">
            TURN username
            <input
              autoComplete="off"
              spellCheck={false}
              maxLength={500}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </label>
          <label className="field">
            TURN password
            <input
              type="password"
              autoComplete="off"
              maxLength={1000}
              value={credential}
              onChange={(event) => setCredential(event.target.value)}
            />
          </label>
          <p className="small muted">
            Internet mode starts with Google STUN automatically. To use a different server, enter
            the details from your provider and apply them before pairing. STUN does not need a
            username or password.
          </p>
          <button className="button button-secondary button-sm" type="submit">
            Apply for this session
          </button>
          <details>
            <summary>Advanced: custom ICE servers (JSON)</summary>
            <label className="field">
              Custom ICE servers (JSON)
              <textarea
                rows={6}
                maxLength={16000}
                spellCheck={false}
                value={json}
                onChange={(event) => setJson(event.target.value)}
              />
            </label>
            <button
              className="button button-secondary button-sm"
              type="button"
              onClick={() => apply(() => setIceServers(json))}
            >
              Apply JSON for this session
            </button>
          </details>
          <button
            className="button button-secondary button-sm"
            type="button"
            onClick={() => apply(resetIceServers)}
          >
            Use default Google STUN
          </button>
          {applied.length > 0 && (
            <button
              className="text-button"
              type="button"
              onClick={() => apply(() => setIceServers('[]'))}
            >
              Clear session servers
            </button>
          )}
        </fieldset>
      </form>
      {error && (
        <p className="error-box" role="alert">
          {error}
        </p>
      )}
      {locked && (
        <p className="small muted">Disconnect or reset pairing before changing servers.</p>
      )}
      <p className="small muted">
        TURN relays encrypted traffic when a direct connection is blocked. Servers and credentials
        you enter stay in this tab’s memory. Reload restores Google STUN and clears custom servers
        and TURN credentials. Google STUN is contacted only when pairing in Internet mode.
      </p>
    </div>
  );
}
