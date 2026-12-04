import http from 'node:http';
import https from 'node:https';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MAX_BODY = 100_000;
const MAX_SESSIONS = 8;
const PREFIX = '/_peerdrop';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

export function isPrivateAddress(address = '') {
  const ip = address.replace(/^::ffff:/, '');
  if (ip === '::1') return true;
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255))
    return false;
  return (
    parts[0] === 127 ||
    parts[0] === 10 ||
    (parts[0] === 192 && parts[1] === 168) ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31)
  );
}
const isLoopback = (ip = '') => /^(?:127\.|::ffff:127\.|::1$)/.test(ip);
const token = () => randomBytes(32).toString('base64url');
function equalToken(actual, expected) {
  return (
    typeof actual === 'string' &&
    /^[\w-]{43}$/.test(actual) &&
    expected?.length === 43 &&
    timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
  );
}
function failure(status, message) {
  return Object.assign(new Error(message), { status });
}
async function jsonBody(request) {
  if (request.headers['content-type'] !== 'application/json')
    throw failure(415, 'Use application/json.');
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > MAX_BODY) throw failure(413, 'Pairing message is too large.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw failure(400, 'Invalid pairing message.');
  }
}
function payload(value) {
  if (typeof value !== 'string' || value.length > 96_000 || !/^PD1Z?\.[\w-]+$/.test(value))
    throw failure(400, 'Invalid pairing payload.');
  return value;
}

// Only temporary offer/answer strings are held in RAM. There is no file transport,
// account, discovery endpoint, CORS access or disk persistence in this helper.
export async function createLocalHelper(options = {}) {
  const root = await realpath(options.root ?? fileURLToPath(new URL('../dist', import.meta.url)));
  await stat(path.join(root, 'index.html'));
  const interfaces = Object.entries(networkInterfaces()).sort(
    ([a], [b]) =>
      Number(/vethernet|docker|vmware|virtual|vpn|tun|tap|wsl/i.test(a)) -
      Number(/vethernet|docker|vmware|virtual|vpn|tun|tap|wsl/i.test(b)),
  );
  const addresses = [
    ...new Set(
      interfaces
        .flatMap(([, items]) => items ?? [])
        .filter(
          (item) => item.family === 'IPv4' && !item.internal && isPrivateAddress(item.address),
        )
        .map((item) => item.address),
    ),
  ];
  if (options.address) {
    if (!addresses.includes(options.address))
      throw new Error('--address must be a private IPv4 address assigned to this computer.');
    addresses.splice(0, addresses.length, options.address);
  }
  const sessions = new Map();
  const scheme = options.cert && options.key ? 'https:' : 'http:';
  let port;
  const origins = () => addresses.map((ip) => `${scheme}//${ip}:${port}`);
  const prune = () => {
    for (const [id, session] of sessions) if (session.expires <= Date.now()) sessions.delete(id);
  };
  const send = (res, status, value) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(value));
  };
  const handle = async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
    );
    try {
      const host = req.headers.host;
      const allowed = new Set([
        `localhost:${port}`,
        `127.0.0.1:${port}`,
        ...addresses.map((ip) => `${ip}:${port}`),
      ]);
      if (!isPrivateAddress(req.socket.remoteAddress) || !allowed.has(host))
        throw failure(403, 'Local network access only.');
      const origin = `${scheme}//${host}`;
      const url = new URL(req.url, origin);
      if (url.origin !== origin || url.search) throw failure(400, 'Invalid local URL.');
      if (url.pathname.startsWith(PREFIX)) {
        // No cross-site API access, including localhost CSRF and DNS rebinding.
        if (
          (req.headers.origin && req.headers.origin !== origin) ||
          req.headers['sec-fetch-site'] === 'cross-site'
        )
          throw failure(403, 'Same-origin pairing only.');
        prune();
        if (url.pathname === `${PREFIX}/config` && req.method === 'GET') {
          send(res, 200, {
            version: 1,
            sender: isLoopback(req.socket.remoteAddress),
            origins: origins(),
            transport: scheme === 'https:' ? 'https' : 'http',
          });
          return;
        }
        if (url.pathname === `${PREFIX}/sessions` && req.method === 'POST') {
          if (!isLoopback(req.socket.remoteAddress))
            throw failure(403, 'Create pairing from the sender’s localhost tab.');
          if (sessions.size >= MAX_SESSIONS)
            throw failure(429, 'Too many pending connections. Cancel one or wait for expiry.');
          const body = await jsonBody(req);
          const offer = payload(body?.offer);
          if (sessions.size >= MAX_SESSIONS)
            throw failure(429, 'Too many pending connections. Cancel one or wait for expiry.');
          const ttl = Number(body?.timeout);
          if (!Number.isInteger(ttl) || ttl < 30 || ttl > 300)
            throw failure(400, 'Invalid pairing timeout.');
          const id = randomUUID();
          const session = {
            offer,
            sender: token(),
            receiver: token(),
            claim: undefined,
            answer: undefined,
            expires: Date.now() + ttl * 1000,
          };
          sessions.set(id, session);
          send(res, 201, {
            id,
            senderToken: session.sender,
            receiverToken: session.receiver,
            expires: session.expires,
            origins: origins(),
          });
          return;
        }
        const match = url.pathname.match(
          /^\/_peerdrop\/sessions\/([a-f0-9-]{36})(?:\/(claim|answer))?$/,
        );
        if (!match) throw failure(404, 'Unknown local pairing endpoint.');
        const session = sessions.get(match[1]);
        if (!session)
          throw failure(410, 'This QR expired or was cancelled. Ask the sender for a fresh QR.');
        const auth = req.headers['x-peerdrop-token'];
        if (match[2] === 'claim' && req.method === 'POST') {
          if (!equalToken(auth, session.receiver)) throw failure(403, 'Invalid pairing token.');
          if (session.claim)
            throw failure(409, 'This QR was already scanned. Ask the sender for a fresh QR.');
          session.claim = token();
          send(res, 200, {
            offer: session.offer,
            claimToken: session.claim,
            expires: session.expires,
          });
        } else if (match[2] === 'answer' && req.method === 'POST') {
          if (!equalToken(auth, session.claim)) throw failure(403, 'Invalid receiver token.');
          if (session.answer) throw failure(409, 'An answer was already submitted.');
          const answer = payload((await jsonBody(req))?.answer);
          if (session.answer) throw failure(409, 'An answer was already submitted.');
          session.answer = answer;
          send(res, 200, { accepted: true });
        } else if (match[2] === 'answer' && req.method === 'GET') {
          if (!equalToken(auth, session.sender) || !isLoopback(req.socket.remoteAddress))
            throw failure(403, 'Invalid sender token.');
          send(res, 200, { answer: session.answer ?? null });
        } else if (!match[2] && req.method === 'DELETE') {
          if (!equalToken(auth, session.sender) || !isLoopback(req.socket.remoteAddress))
            throw failure(403, 'Invalid sender token.');
          sessions.delete(match[1]);
          send(res, 200, { cancelled: true });
        } else throw failure(405, 'Unsupported pairing request.');
        return;
      }
      if (!['GET', 'HEAD'].includes(req.method)) throw failure(405, 'Static files are read-only.');
      const decoded = decodeURIComponent(url.pathname);
      if (
        decoded.includes('\\') ||
        decoded.includes('\0') ||
        decoded.split('/').some((part) => part.startsWith('.'))
      )
        throw failure(404, 'File not found.');
      const relative = decoded === '/' ? 'index.html' : decoded.slice(1);
      const extension = path.extname(relative);
      if (!MIME[extension]) throw failure(404, 'File not found.');
      const file = await realpath(path.resolve(root, relative)).catch(() => {
        throw failure(404, 'File not found.');
      });
      if (!file.startsWith(root + path.sep)) throw failure(404, 'File not found.');
      const bytes = await readFile(file);
      res.writeHead(200, {
        'Content-Type': MIME[extension],
        'Content-Length': bytes.length,
        'Cache-Control': 'no-cache',
      });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    } catch (error) {
      if (!res.headersSent)
        send(res, error.status ?? 500, {
          error: error.status ? error.message : 'Local helper request failed.',
        });
      else res.end();
    }
  };
  const server =
    scheme === 'https:'
      ? https.createServer(
          { cert: await readFile(options.cert), key: await readFile(options.key) },
          handle,
        )
      : http.createServer(handle);
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  server.maxConnections = 64;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 4175, '0.0.0.0', resolve);
  });
  port = server.address().port;
  const cleanup = setInterval(prune, 10_000);
  cleanup.unref();
  return {
    server,
    origin: `${scheme}//127.0.0.1:${port}`,
    origins: origins(),
    async close() {
      clearInterval(cleanup);
      sessions.clear();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const options = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!['--port', '--address', '--cert', '--key'].includes(args[i]) || !args[i + 1])
      throw new Error(
        'Usage: npm run local -- [--port 4175] [--address LAN_IP] [--cert cert.pem --key key.pem]',
      );
    options[args[i].slice(2)] = args[i] === '--port' ? Number(args[i + 1]) : args[i + 1];
  }
  if (
    !!options.cert !== !!options.key ||
    (options.port !== undefined &&
      (!Number.isInteger(options.port) || options.port < 1024 || options.port > 65535))
  )
    throw new Error('Supply a valid port and both --cert and --key for HTTPS.');
  const helper = await createLocalHelper(options);
  console.log(`PeerDrop sender: ${helper.origin}/#/send`);
  console.log(
    `LAN addresses: ${helper.origins.join(', ') || 'No private IPv4 address found. Connect to Wi-Fi/Ethernet first.'}`,
  );
  console.log(
    'Keep this terminal and both browser tabs open. Allow the helper only on your private network. Ctrl+C stops it.',
  );
  if (!options.cert)
    console.log(
      'Local app/pairing use HTTP: use a trusted LAN. File data uses encrypted WebRTC. Trusted HTTPS certificates can be supplied with --cert and --key.',
    );
  process.once('SIGINT', () => void helper.close());
  process.once('SIGTERM', () => void helper.close());
}
