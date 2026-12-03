import type { ConnectionMode } from '../../types';

export const DEFAULT_STUN_URL = 'stun:stun.l.google.com:19302';
// Session overrides and TURN credentials live only in this tab's memory.
let iceServers: RTCIceServer[] = [{ urls: DEFAULT_STUN_URL }];
export const INTERNET_SETUP_HELP =
  'Internet setup required. Restore the default Google STUN server or apply your own STUN/TURN server in Settings. TURN is needed when the networks block a direct connection.';

export function resetIceServers() {
  iceServers = [{ urls: DEFAULT_STUN_URL }];
}

export function usesDefaultStun(servers: RTCIceServer[]) {
  const server = servers[0];
  const urls = typeof server?.urls === 'string' ? [server.urls] : (server?.urls ?? []);
  return (
    servers.length === 1 &&
    urls.length === 1 &&
    urls[0] === DEFAULT_STUN_URL &&
    server.username === undefined &&
    server.credential === undefined
  );
}

export function validateIceServers(value: unknown): RTCIceServer[] {
  if (!Array.isArray(value) || value.length > 8)
    throw new Error('Configure at most eight ICE servers.');
  return value.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new Error('Invalid ICE server.');
    const server = item as Record<string, unknown>;
    const urls = typeof server.urls === 'string' ? [server.urls] : server.urls;
    if (!Array.isArray(urls) || !urls.length || urls.length > 8)
      throw new Error('Each ICE server needs between one and eight URLs.');
    for (const url of urls) {
      const match =
        typeof url === 'string' && url.length <= 2048
          ? /^(stun|stuns|turn|turns):(?:\[[a-f0-9:.]+\]|[a-z0-9._-]+)(?::(\d{1,5}))?(?:\?transport=(udp|tcp))?$/i.exec(
              url,
            )
          : null;
      if (
        !match ||
        (match[2] !== undefined && (Number(match[2]) < 1 || Number(match[2]) > 65535)) ||
        (match[3] && !/^turns?$/i.test(match[1]))
      )
        throw new Error(
          'Enter an ICE URL such as stun:your-server.example:3478 or turns:your-server.example:5349?transport=tcp. Do not use https:// or include credentials in the URL.',
        );
    }
    if (
      (server.username !== undefined &&
        (typeof server.username !== 'string' || server.username.length > 500)) ||
      (server.credential !== undefined &&
        (typeof server.credential !== 'string' || server.credential.length > 1000))
    )
      throw new Error('Invalid ICE credentials.');
    if (
      urls.some((url: string) => /^turns?:/i.test(url)) &&
      (!(typeof server.username === 'string' && server.username.trim()) ||
        !(typeof server.credential === 'string' && server.credential.length))
    )
      throw new Error('TURN requires the username and password supplied by your server provider.');
    return {
      urls: [...urls] as string[],
      ...(typeof server.username === 'string' ? { username: server.username } : {}),
      ...(typeof server.credential === 'string' ? { credential: server.credential } : {}),
    };
  });
}

export const getIceServers = () => validateIceServers(iceServers);

export function setIceServers(input: string) {
  if (input.length > 16000) throw new Error('ICE configuration is too large.');
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch {
    throw new Error('Enter valid JSON: an array of ICE server objects.');
  }
  // A failed update must not replace the last valid session configuration.
  iceServers = validateIceServers(value);
}

export function setIceServerFields(urls: string, username: string, credential: string) {
  setIceServers(
    JSON.stringify([
      {
        urls: urls
          .trim()
          .split(/[\s,]+/)
          .filter(Boolean),
        ...(username.trim() ? { username: username.trim() } : {}),
        ...(credential ? { credential } : {}),
      },
    ]),
  );
}

export function connectionIceServers(mode: ConnectionMode, servers: RTCIceServer[]) {
  if (mode === 'local') return [];
  const validated = validateIceServers(servers);
  if (!validated.length) throw new Error(INTERNET_SETUP_HELP);
  return validated;
}

export function hasTurnServer(servers: RTCIceServer[]) {
  return servers.some((server) =>
    (typeof server.urls === 'string' ? [server.urls] : server.urls).some((url) =>
      /^turns?:/i.test(url),
    ),
  );
}
