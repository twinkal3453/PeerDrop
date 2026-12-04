# Architecture

## Boundaries

The static frontend owns WebRTC setup, file protocol, approval, local persistence and file sinks. Static hosting supplies assets only. The user-approved optional sender-run Node helper additionally serves the built app on the LAN and exchanges ephemeral offer/answer messages; it never transports file bytes. All peers use `iceServers: []`. Internet mode is removed.

`LocalPairingService` manages helper detection, session creation, single-receiver claim/answer exchange, cancellation, polling and the selected-file auto-offer scope. Route/dialog components render state and delegate business logic. The original sender uses localhost; QR receivers navigate to the same helper's private LAN origin so signaling is same-origin, without mixed-content/CORS workarounds. HTTP LAN operation uses getRandomValues identifiers and full sorted certificate fingerprints without requiring Web Crypto subtle. Secure-context camera/clipboard/PWA/file-writer features degrade to system-camera navigation and bounded Blob downloads. Trusted TLS certificates are optionally supplied to the helper.

```text
scripts/local-helper.mjs  Optional local app host and expiring signaling relay (Node built-ins)
src/
  components/common/     File icons, previews, transfer rows and incoming requests
  components/layout/     Sidebar, top bar, dialogs and PWA status
  components/ui/         Focus-managed modal
  config/                Central defaults, limits and shared copy
  features/connection/   Pairing UI, QR generation and camera scanning
  hooks/                 Installation/update lifecycle
  pages/                 Lazy dashboard, send, receive, transfers, history, settings, about
  services/webrtc/       SDP validation, compression, ICE gathering, RTC connection
  services/transfer/     Control validation, binary framing, backpressure, transfer engine
  services/storage/      IndexedDB transaction completion/error handling
  services/runtime.ts    Wires peer lifecycle to the reusable transfer engine
  store/                 Zustand app/session state and metadata persistence
  types/                 Shared strict interfaces and feature-detected writer types
  utils/                 Formatting, metrics, safe filenames and downloads
  tests/                 Unit and component verification
e2e/                     Independent-browser real transfer tests
public/                  Locally bundled app icons
```

## Connection lifecycle

`idle → gathering → waiting → connecting → connected`. Failure/timeout transitions to `failed`; lost transport becomes `disconnected`. A fresh offer starts a new session and closes the previous RTCPeerConnection. ICE gathering is non-trickle: wait for completion up to 45 seconds, then permit a nonempty fixed candidate snapshot with a warning. Late candidates are not shared. The configured pairing deadline starts after payload generation. Offer and answer must share a session UUID and mode. Internet payloads are rejected.

Pairing links wrap the unchanged payload in `#/receive?connect=…` for offers and `#/send?connect=…` for answers. The codec validates the wrapper/type and existing bounded envelope without any HTTP lookup. The link importer waits for preference hydration, stages a validated invitation for explicit review, then replaces the displayed route to remove the payload. Manual links require explicit review; opening a helper capability link instead opts into automatic local pairing. Active pairing/transfers cannot be replaced by an incoming offer.

The original offer tab listens on a same-origin BroadcastChannel until connection/disconnect. An answer opened in another tab can request handoff; the owner validates the payload's session/mode and current native signaling state, then stages it for user review and acknowledges a correlated request ID. Handoff never applies SDP automatically. Channels, deadlines, invitations and cancellation state are ephemeral and cleaned up. Unsupported channels, suspended tabs, other browser profiles/origins and reloaded/closed original tabs require manual scan/paste or a fresh session. This is client-side same-device messaging, not remote discovery or a signaling server.

Generation counters prevent a cancelled asynchronous gather from publishing a stale payload. Connection timeout, ICE timeout, data-channel close/error, heartbeat timeout and periodic statistics are cleaned up during disconnection. Channel labels/reliability settings are validated. A single reliable ordered channel carries JSON controls and framed ArrayBuffers.

Both full DTLS SHA-256 certificate fingerprints are sorted and displayed identically on both peers, including HTTP LAN contexts. It is an out-of-band human verification aid, not a replacement for a trusted signaling exchange.

## Transfer lifecycle

Outgoing: `queued → offered → transferring → completed`. Incoming: `offered → transferring → completed`. Error, rejection or cancellation can terminate the applicable states. Retrying creates a new ID and keeps the old history record.

Local QR creation snapshots queued outgoing IDs. After automatic pairing only those IDs are offered; later files wait for explicit sending. One outgoing file runs at a time. The opposite peer can send concurrently. Pending incoming requests are bounded. Files are read using Blob slices, never whole-file base64 or whole-file sender buffers. Receiver approvals allocate a writer or reserve room within the shared Blob budget. Received buffers are processed serially and checked for exact offset/index/size before writing.

Sender buffering is bounded using `bufferedAmountLowThreshold`, the negotiated maximum DataChannel message size and receiver progress credit. At most roughly 2 MiB of unacknowledged file data is allowed ahead of receiver writes. A separate 8 MiB receive-message queue guard disconnects abusive or stalled peers. Progress is emitted at most every 150ms unless a 512 KiB credit threshold or final byte is reached. Completion requires finalized local output and a FILE_ACK.

## Persistence and PWA

IndexedDB has `preferences` and `history` object stores. Writes resolve after transaction completion. Binary contents, object URLs, SDP and TURN credentials are not persisted. The UI retains session files for retry/download and revokes object URLs on dismissal/page exit.

Vite emits lazy route chunks. Workbox precaches static assets including local fonts and the QR scanner worker. No runtime transfer caching exists; helper API paths are excluded from navigation fallback. Hash routing and `base: './'` allow subdirectory deployment. PWA updates are prompted so users can finish transfers first.

## Deliberate limitations

There is no automatic discovery, lookup code, background transfer guarantee, cross-session resume or directory-tree reconstruction. Device names are labels, not authentication. Blob limits bound retained contents but browser decoders/previews and WebRTC add overhead. A memory budget is not a guarantee of allocation success. Physical network behavior needs device testing.
