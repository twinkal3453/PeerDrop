# PeerDrop

Private, frontend-only file sharing between browsers. Files travel over an encrypted, reliable, ordered WebRTC DataChannel after explicit receiver approval. There is no custom backend, database server, signaling server, discovery service, file upload API, or cloud file storage.

## Run locally

Use Node.js 22.12+ (Node.js 24 recommended) and npm. Node is only used for development, testing and building.

```sh
npm install
npm run dev
npm run typecheck
npm run lint
npm run test
npm run build
npm run preview
```

Production output is entirely static in `dist/`. Serve it over HTTPS. Opening `index.html` directly through `file://` is unsupported. To access a development instance from a phone, use a trusted HTTPS development proxy/certificate; an ordinary LAN HTTP address is not a secure context for camera/service-worker APIs.

## Features

- Dashboard, send, receive, transfers, searchable/filterable history, settings and about routes.
- Manual, validated SDP offer/answer exchange; compressed connection payloads with version, session ID, age and mode checks.
- Pairing links and QR codes carry the full offer/answer in the URL fragment, open the appropriate app route, and require explicit review. Same-browser answer links can hand off to the original sender tab without a server.
- QR generation using **[code-generator-library](https://www.npmjs.com/package/code-generator-library)**, camera scanning with `qr-scanner`, text/clipboard pairing, and connection file import/export.
- QR capacity guard: payloads above 1,800 UTF-8 bytes use text/file alternatives; generation failure also falls back safely.
- Drag/drop, multiple files, folder selection where supported, raster image previews and a sequential send queue.
- Explicit accept/decline, cancellation, cancel all, retries with new transfer IDs, and bidirectional sharing.
- Binary chunk framing, byte/index validation, negotiated message limits, backpressure and receiver progress credit.
- Live bytes, progress, current/average speed, elapsed time and ETA; success requires receiver acknowledgment.
- Safe duplicate filenames, bounded browser downloads and optional direct-to-disk streaming.
- Local IndexedDB metadata/settings, CSV export with spreadsheet formula protection, clear history/data controls.
- Light, dark and system themes; responsive layout, keyboard dialogs, reduced motion and notifications.
- Offline PWA shell, install prompt where supported and update notification.
- Connection fingerprint comparison and selected ICE candidate statistics when browser APIs expose them.

## Sender workflow

1. Open PeerDrop on both devices, preferably on the same Wi-Fi network.
2. On the sending device, choose **Send files**, select files, and click **Connect a device**.
3. Choose **I’m sending**, then **Generate connection offer**. Wait for ICE gathering.
4. Share the QR, **Copy pairing link**, full payload text or exported connection file through a channel you trust. Keep the original sender tab open.
5. Return the receiver’s **answer** by QR/link/payload. An answer link opened in another tab in the same browser profile/origin hands it to the original sender tab for review. Select **Connect device** there. Otherwise scan/paste the answer inside the original tab.
6. Compare the connection fingerprints shown on both devices over a trusted channel.
7. Close the dialog and select **Start transfer**. The receiver must approve each file.
8. Check Active transfers. Completed means the receiver validated the byte count and acknowledged it.

## Receiver workflow

1. Choose **Receive files**, then **Pair with sender**.
2. Open the sender’s pairing link or scan its QR with a phone camera to open PeerDrop. Review the invitation; explicitly select its mode if needed, then choose **Accept offer and create answer**. In-app raw QR/payload/file exchange still uses **Create answer**.
3. Share the full generated answer with the sender. Both exchanges are necessary.
4. Once connected, compare fingerprints. Accept or decline each incoming request.
5. **Accept** uses the shared browser-memory budget. **Save directly to disk** asks for a local destination in supported browsers, then streams chunks there.
6. Use **Save file** to download a completed Blob. Release a downloaded file to free the app’s retained memory.

Folder selection flattens files to sanitized base filenames; directory trees are not recreated. Duplicate received names get a numeric suffix. Received contents are opaque downloads; raster previews are limited to PNG, JPEG, GIF and WebP.

Pairing QR/link exchange is two-way: the receiver must return an answer to the sender. It replaces a signaling server, not the network path between devices. The link contains connection details, not file bytes, and does not bypass NAT/firewalls or provide identity verification. Files still require separate per-file receiver approval. Share links privately and compare fingerprints. Opening an offer link does not start ICE or change modes automatically. The app clears the displayed link after importing it; browser history/sync, clipboard and external messaging can retain links. Links expire with the underlying payload/session. If a full link is too large for QR but the raw payload fits, the QR uses the raw payload and must be scanned inside PeerDrop. A closed/reloaded sender tab cannot restore its original connection; start fresh if tab handoff is unavailable.

## Connection modes

**Strict local (default):** `RTCPeerConnection({ iceServers: [] })`. No external signaling, STUN or TURN endpoints are configured. Devices generally need mutually reachable host candidates on the same network. Wi-Fi client isolation, mDNS candidate behavior, firewalls, VPNs, browser privacy rules and network topology can prevent connectivity. The app does not discover devices automatically.

**Internet (optional):** selecting Internet mode uses `stun:stun.l.google.com:19302` automatically. No username, password or manual Apply step is needed for this default. Google receives STUN connectivity requests when pairing in Internet mode; Strict local never uses this endpoint. STUN alone cannot connect every pair of networks, so an authenticated TURN server may still be needed.

To override the default, enter server URLs and optional TURN credentials in Settings and apply them for this session. Advanced JSON supports multiple server entries. For example, replace the domains and credentials with details from a server you operate or are authorized to use:

```json
[
  { "urls": "stun:your-server.example:3478" },
  {
    "urls": "turns:your-relay.example:5349",
    "username": "your-user",
    "credential": "your-password"
  }
]
```

STUN assists connectivity discovery. TURN may relay encrypted transfer traffic and can incur costs under the user’s own service agreement. PeerDrop provides no hosted ICE service. Custom endpoints and credentials remain in memory and are never saved to IndexedDB/localStorage. Reload or **Use default Google STUN** clears custom configuration and restores the default. **Clear session servers** explicitly removes all ICE servers for the current session and blocks Internet pairing until a configuration is restored. Clearing local application data restores Strict local mode and the dormant Internet default. Manual offer/answer signaling is used in both modes. Selected candidate statistics show Direct/Relayed when available; Unknown means the browser has not supplied enough information.

Generating an offer or answer waits up to 45 seconds for ICE gathering. If checks are still pending but candidates exist, the app shares a snapshot of the gathered addresses and shows a warning; addresses gathered later are not added to the shared payload. No candidates at the deadline is an error. Internet payloads without a STUN-discovered address or TURN relay carry a network-access warning, since host candidates may not work between different networks. The configured pairing timeout starts when the local payload is ready, separately from gathering. Choose 120 seconds or more on both devices when gathering/manual exchange is slow. A generated payload is not a successful connection.

## Architecture

React 19, strict TypeScript, Vite, Tailwind CSS, Lucide, Zustand, React Router, IndexedDB, `code-generator-library`, `qr-scanner`, Vite PWA, Vitest, React Testing Library and Playwright. Fonts and icons are bundled locally.

```mermaid
flowchart LR
  UI[React UI and routes] --> State[Zustand session state]
  UI --> Pair[Manual SDP and QR pairing]
  Pair --> RTC[RTCPeerConnection]
  RTC --> Channel[Reliable ordered RTCDataChannel]
  Channel --> Engine[Typed binary transfer engine]
  Engine --> Local[File slices / bounded Blob / file writer]
  State --> DB[(Local IndexedDB metadata)]
  PWA[Static service worker] --> Shell[Offline app assets only]
  Channel <-->|DTLS encrypted| Peer[Other browser]
```

```mermaid
sequenceDiagram
  participant S as Sender browser
  participant U as Trusted manual exchange
  participant R as Receiver browser
  S->>S: Create channel, offer, finish ICE gathering
  S->>U: Full offer payload / QR / file
  U->>R: Offer
  R->>R: Set offer, create answer, finish ICE gathering
  R->>U: Full answer payload / QR / file
  U->>S: Answer
  S->>S: Set remote answer
  S<<->>R: WebRTC DTLS DataChannel
  S->>R: HANDSHAKE, FILE_OFFER
  R->>S: FILE_ACCEPT (explicit approval)
  S->>R: FILE_START, framed binary chunks, FILE_COMPLETE
  R->>R: Validate exact bytes and finalize local sink
  R->>S: FILE_ACK
```

See [ARCHITECTURE.md](ARCHITECTURE.md), [TRANSFER_PROTOCOL.md](TRANSFER_PROTOCOL.md), [SECURITY.md](SECURITY.md), [TESTING.md](TESTING.md), [DEPLOYMENT.md](DEPLOYMENT.md), and [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).

## Security and storage

WebRTC encrypts transport but does not independently establish the identity of the remote person. Protect SDP exchanges and compare the symmetric fingerprint. Connection payloads can disclose network metadata; do not publish them. No file contents or complete SDP payloads are logged by the application. No content is sent through telemetry or third-party APIs.

IndexedDB stores settings and transfer metadata, never received contents by default. Received Blob URLs live only in memory and are revoked when released or on page exit. Clearing application data stops transfers and erases local settings/history; it does not delete files already saved to the filesystem. The service worker caches only application assets.

## Offline and browsers

Load the production app online and allow the service worker to finish caching. Install when prompted, or use your browser’s install menu. On iOS, use Share → Add to Home Screen. Reopen/reload once to let the service worker control the app before testing offline.

Offline app availability is separate from peer connectivity. Both browsers must remain open and active; mobile suspension, tab closure and background throttling can interrupt transfers. Interrupted transfers require a fresh attempt; there is no cross-session partial-file resume.

Modern Chrome/Edge/Firefox/Safari and their mobile equivalents are targeted through feature detection. Direct file writers are primarily available in Chromium-based desktop browsers; Blob download is the fallback. HTTPS/localhost is required for camera, service workers, and clipboard APIs. Camera permission denial leaves text/file pairing available. PWA installation prompts vary by platform.

## Limits and troubleshooting

Default chunk size: 16 KiB; configurable 4–64 KiB and capped by the negotiated message size. Default incoming-file limit: 512 MiB. Default shared Blob memory budget: 128 MiB, configurable 32–256 MiB. Direct-to-disk still depends on local storage and browser support. File sizes are not unlimited.

- **Cannot connect:** exchange both payloads; ensure both devices have the same connection mode, fresh payloads, synchronized clocks and a reachable network. Disable Wi-Fi client isolation if you administer the network, or use authorized custom ICE servers in Internet mode.
- **Internet pairing fails across different networks:** the default Google STUN server cannot bypass every NAT/firewall. Use **Configure Internet connection** in the failure message to open Settings, apply an authenticated TURN endpoint and its credentials on both devices, then exchange a new offer and answer. If your provider offers TCP/TLS TURN, use those endpoints when UDP is blocked. PeerDrop does not supply a TURN service. If the message only says to check the network/firewall, update both devices to the latest deployed build; a cached PWA may still be running an older version. Finish any transfers before accepting the app update, then reapply custom servers because reload clears them.
- **Answer creation is slow or warns that STUN found no address:** keep the tab active while gathering runs (up to 45 seconds). On mobile data, STUN may be blocked or slow. A partial answer can still be exchanged, but cross-network connectivity is not guaranteed; configure a reachable authenticated TURN relay or try another network if pairing fails. Use a fresh offer/answer after changing servers. Increasing the pairing timeout gives more time for manual exchange and does not change the gathering limit.
- **Payload expired:** create a fresh connection; payloads are accepted within 30 minutes of creation. Pairing timeout is separately configurable.
- **QR too large/cannot scan:** copy all text or export/import the connection file. Avoid sending screenshots with dense QR codes.
- **Camera/clipboard unavailable:** use HTTPS/localhost, check permissions, or manually select/copy the text and import a connection file.
- **File exceeds memory budget:** use direct-to-disk in a supported browser, release earlier received files, or select smaller files. Increasing a setting does not create additional physical memory.
- **Unexpected close/storage error:** keep both tabs active, check local disk space, reconnect, and retry the failed outgoing file.
- **History missing:** private browsing, disabled IndexedDB, cleared site data, or disabled history can prevent persistence. The UI reports storage errors and continues for the current session.

## Tests

```sh
npm run test
npm run test:e2e
```

Browser integration tests use installed Google Chrome (`channel: 'chrome'`) and two independent browser contexts. They exchange actual offer/answer payloads and compare SHA-256 hashes of downloaded content, including empty, binary, multiple and reverse-direction files. Browser-specific tests are separate from the physical-device checklist in [TESTING.md](TESTING.md).

## Static deployment

Run `npm run build` and publish **only `dist/`** to GitHub Pages, Vercel, Netlify, Cloudflare Pages, IIS or Nginx. No Node process runs in production. Relative asset URLs and hash routes support subdirectory hosting without an SPA rewrite. HTTPS is recommended on all hosts. See [DEPLOYMENT.md](DEPLOYMENT.md) for headers and provider configuration.
