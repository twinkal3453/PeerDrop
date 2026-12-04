# Architecture

## Boundaries

The browser owns connection setup, signaling, transfer orchestration, local persistence and file sinks. Static hosting supplies application assets. Hosting is never involved in file signaling or file-content transport. Strict local mode has no external ICE endpoints; Internet mode defaults to Google STUN with optional session-only custom overrides.

```text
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

`idle → gathering → waiting → connecting → connected`. Failure/timeout transitions to `failed`; lost transport becomes `disconnected`. A fresh offer starts a new session and closes the previous RTCPeerConnection. ICE gathering is non-trickle: wait for completion up to 45 seconds, then permit a nonempty fixed candidate snapshot with a warning. Late candidates are not shared. The configured pairing deadline starts after payload generation. Offer and answer must share a session UUID and mode. Cross-mode pairing is rejected.

Pairing links wrap the unchanged payload in `#/receive?connect=…` for offers and `#/send?connect=…` for answers. The codec validates the wrapper/type and existing bounded envelope without any HTTP lookup. The link importer waits for preference hydration, stages a validated invitation for explicit review, then replaces the displayed route to remove the payload. Mode changes require explicit selection; merely opening a link never creates a peer connection. Active pairing/transfers cannot be replaced by an incoming offer.

The original offer tab listens on a same-origin BroadcastChannel until connection/disconnect. An answer opened in another tab can request handoff; the owner validates the payload's session/mode and current native signaling state, then stages it for user review and acknowledges a correlated request ID. Handoff never applies SDP automatically. Channels, deadlines, invitations and cancellation state are ephemeral and cleaned up. Unsupported channels, suspended tabs, other browser profiles/origins and reloaded/closed original tabs require manual scan/paste or a fresh session. This is client-side same-device messaging, not remote discovery or a signaling server.

Generation counters prevent a cancelled asynchronous gather from publishing a stale payload. Connection timeout, ICE timeout, data-channel close/error, heartbeat timeout and periodic statistics are cleaned up during disconnection. Channel labels/reliability settings are validated. A single reliable ordered channel carries JSON controls and framed ArrayBuffers.

The short connection fingerprint is derived from sorted local/remote DTLS SHA-256 fingerprints. Both peers calculate the same 96-bit display string. It is an out-of-band human verification aid, not a replacement for a trusted signaling exchange.

## Transfer lifecycle

Outgoing: `queued → offered → transferring → completed`. Incoming: `offered → transferring → completed`. Error, rejection or cancellation can terminate the applicable states. Retrying creates a new ID and keeps the old history record.

One outgoing file runs at a time. The opposite peer can send concurrently. Pending incoming requests are bounded. Files are read using Blob slices, never whole-file base64 or whole-file sender buffers. Receiver approvals allocate a writer or reserve room within the shared Blob budget. Received buffers are processed serially and checked for exact offset/index/size before writing.

Sender buffering is bounded using `bufferedAmountLowThreshold`, the negotiated maximum DataChannel message size and receiver progress credit. At most roughly 2 MiB of unacknowledged file data is allowed ahead of receiver writes. A separate 8 MiB receive-message queue guard disconnects abusive or stalled peers. Progress is emitted at most every 150ms unless a 512 KiB credit threshold or final byte is reached. Completion requires finalized local output and a FILE_ACK.

## Persistence and PWA

IndexedDB has `preferences` and `history` object stores. Writes resolve after transaction completion. Binary contents, object URLs, SDP and TURN credentials are not persisted. The UI retains session files for retry/download and revokes object URLs on dismissal/page exit.

Vite emits lazy route chunks. Workbox precaches static assets including local fonts and the QR scanner worker. No runtime transfer caching exists. Hash routing and `base: './'` allow subdirectory deployment. PWA updates are prompted so users can finish transfers first.

## Deliberate limitations

There is no automatic discovery, lookup code, background transfer guarantee, cross-session resume or directory-tree reconstruction. Device names are labels, not authentication. Blob limits bound retained contents but browser decoders/previews and WebRTC add overhead. A memory budget is not a guarantee of allocation success. Physical network behavior needs device testing.
