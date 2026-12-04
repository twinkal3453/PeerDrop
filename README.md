# PeerDrop

Same-network file sharing between browsers. Files use a reliable, ordered, encrypted WebRTC DataChannel with explicit receiver approval and acknowledged completion. Internet mode has been removed: every connection uses `iceServers: []`.

## One-scan sharing

The sender needs a computer with Node.js 22.12+ (Node 24 recommended). The receiver needs a browser; it does not install a helper.

```sh
npm ci
npm run local
```

1. Keep both devices on the same Wi-Fi or LAN. In the sender browser open the localhost URL printed by the helper, normally `http://127.0.0.1:4175/#/send`.
2. Select files and click **Connect to send**. A short pairing-link QR appears automatically. Without a selected file, use **Connect a device → Generate pairing QR**.
3. The receiver scans this QR using a phone camera or PeerDrop's scanner on an HTTPS/localhost app. Open the scanned link. The app is served from the sender's LAN address and pairs automatically; there is no answer QR to send back.
4. The selected files are offered automatically. The receiver chooses **Accept** or **Decline** for each file. Files added after QR creation need a separate explicit send action.
5. Use **Save file** for a completed browser download. Completion on the sender requires validated receiver completion and `FILE_ACK`.

Keep the helper terminal and both tabs open. Only one receiver can claim a QR. Reset, expiry or successful answer exchange invalidates it; create a fresh QR after a reload or failed attempt. The default timeout is 60 seconds, configurable in Settings. If the sender has several adapters, select the address on the receiver's network or restart with `node scripts/local-helper.mjs --address 192.168.1.10` after building.

The helper serves the app and holds only temporary pairing messages in RAM. It never receives file bytes and uses no cloud service, external connection server, discovery lookup, account or telemetry. It binds the local interfaces but rejects public client addresses and unexpected Host/Origin headers. Sender session creation/read/delete are restricted to localhost; LAN receivers need the unguessable QR capability. Allow Node only on your private network if Windows Firewall asks. Do not port-forward this service.

**Use the default HTTP helper only on a trusted LAN.** Local app code and pairing messages use HTTP and can be tampered with by an attacker on that path; WebRTC file encryption alone does not fix that. Trusted HTTPS certificates are supported:

```sh
npm run build
node scripts/local-helper.mjs --cert path/to/trusted-cert.pem --key path/to/private-key.pem
```

The certificate must be trusted by both browsers and cover the sender URL and chosen LAN IP. See [DEPLOYMENT.md](DEPLOYMENT.md). An HTTP LAN origin has no in-app camera, clipboard, service worker or direct-file-picker APIs; scan with the system camera or an already-open HTTPS PeerDrop app instead. Bounded Blob downloads remain available. Mobile-only sender hosting is not provided by this Node helper; manual pairing remains available there.

## Browser-only fallback

A static HTTPS deployment still works without Node. Under **Manual pairing fallback**, the sender generates an offer QR/link/text/file. The receiver accepts it, creates an answer and returns it to the original sender tab. The sender applies it with **Connect device**, then chooses **Start transfer**. This flow needs both directions of signaling. Same-origin answer tabs can hand an answer to the original tab using BroadcastChannel; that is same-device messaging, not a LAN signaling path.

Manual links carry a complete bounded offer/answer in the URL fragment. They are reviewed before starting WebRTC. Local-helper links instead carry an expiring single-receiver capability and automatically exchange local offer/answer messages. Both are private connection data; do not publish them. Both flows reject legacy Internet payloads and cannot replace an active connection. Compare both full certificate fingerprints, sorted identically on both devices, through a trusted channel to verify your peer. Names are labels, not authentication.

## Features and limits

- QR generation uses **[code-generator-library](https://www.npmjs.com/package/code-generator-library)**; scanning uses `qr-scanner`. Manual QR payloads above 1,800 UTF-8 bytes use text/file fallback.
- Multiple files, folder selection where supported, bidirectional sharing, rejection, cancellation, retry with new IDs and progress/history.
- ArrayBuffer chunks from bounded File slices; reliable framing, exact byte/index/offset checks, backpressure and receiver credit. Files are never encoded as media/video.
- Default chunks: 16 KiB, configurable 4–64 KiB and capped by the negotiated channel maximum. Default incoming-file limit: 512 MiB. Shared Blob budget: 128 MiB, configurable 32–256 MiB. Supported secure contexts can stream to a chosen file writer.
- Safe base filenames, duplicate-name suffixes, opaque downloads and raster-only previews. No automatic download or file execution.
- IndexedDB preferences/history contain metadata only. Files, object URLs, SDP and helper credentials are never persisted in application storage. Old Internet preferences are forced to local.
- Responsive hash routes, relative assets, bundled fonts, accessible dialogs, themes and an offline static PWA shell on HTTPS/localhost. The helper is still needed for new automatic pairing even if the shell is cached.

Same-network connectivity can still fail with guest Wi-Fi/client isolation, firewalls, VPNs, mDNS/privacy restrictions or suspended tabs. Keep both browsers active, select the correct LAN adapter and create a fresh connection. Gathering waits up to 45 seconds and can use a nonempty partial snapshot with a warning. The separate pairing timeout starts after local payload generation. This does not guarantee every LAN or browser combination.

## Development and verification

```sh
npm run dev
npm run typecheck
npm run lint
npm test
npm run test:helper
npm run build
npm run test:e2e
```

`npm run local:serve` starts the helper against an existing `dist/`; `npm run local` builds first. The helper uses Node built-ins, with no additional runtime dependency. Browser tests use installed Google Chrome and localhost/LAN access. They validate native WebRTC binary transfer, SHA-256 integrity, approval, completion, helper cancellation and capability reuse. Same-host automation does not certify physical cameras or phone/Wi-Fi behavior.

Static hosting still publishes only `dist/` over HTTPS, including the Cloudflare Workers static-assets deployment. Publishing static files does not launch a helper on anyone's device; the sender runs it locally. No cloud signaling/upload functions are required.

See [ARCHITECTURE.md](ARCHITECTURE.md), [TRANSFER_PROTOCOL.md](TRANSFER_PROTOCOL.md), [SECURITY.md](SECURITY.md), [TESTING.md](TESTING.md), [DEPLOYMENT.md](DEPLOYMENT.md) and [DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md).
