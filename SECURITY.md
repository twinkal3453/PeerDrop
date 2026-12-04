# Security and privacy

PeerDrop supports same-network transfers only. Every RTCPeerConnection uses an empty ICE server list. Internet mode and external STUN/TURN configuration have been removed; old Internet preferences are normalized to local and Internet payloads are rejected before creating a peer.

The static frontend has no telemetry, accounts, remote metadata database or cloud uploads. The explicitly user-approved local-helper exception serves the built app and holds short-lived offer/answer messages in the sender computer's RAM. File bytes never pass through the helper. Stopping it clears all sessions; expiry, cancellation and completed answer exchange also remove sessions.

## Local helper trust boundary

- The helper listens on local interfaces, accepts only private IPv4/loopback client addresses, and verifies Host against its local interface addresses/localhost and configured port to mitigate DNS rebinding. It does not perform discovery or make outbound requests.
- Only loopback clients can create sessions, read answers or delete sessions. Cross-origin requests and cross-site API requests are rejected, with no CORS permission. A local process/browser compromise remains outside this boundary.
- Each QR contains a session UUID and a cryptographically random 256-bit receiver capability in the URL fragment. A separate sender capability never leaves the sender tab. One atomic claim issues a separate receiver answer token; the QR cannot claim another receiver. Only the sender can read the answer; only the claimed receiver can submit it once.
- Messages are bounded to 100,000 request/response bytes with 96,000-character pairing payload limits, at most eight pending sessions, at most 64 connections and request/header timeouts. Sessions expire after 30–300 seconds. Concurrent creation/answer submissions recheck limits after awaiting request bodies.
- APIs use no-store. App responses set no-referrer, frame denial, nosniff and a restrictive CSP. There is no request/SDP/credential logging, file upload route, arbitrary filesystem endpoint or remote session listing. Static paths and symlinks must resolve under dist; hidden paths and unsupported extensions are denied.
- Helper QR links contain only private literal IPv4/localhost targets, a fixed root receive route and a bounded capability. The in-app scanner navigates to a validated local link rather than fetching arbitrary QR origins or making public-HTTPS to LAN-HTTP API calls. The local app performs same-origin signaling.

The default helper uses **HTTP**. LAN attackers may read/tamper with app code, capabilities and SDP, steal a QR claim or substitute a peer. DTLS does not authenticate an HTTP-delivered app or its signaling. Use only a trusted LAN, never port-forward the helper, and use trusted HTTPS certificates for authenticated app/signaling transport. Certificates must cover localhost/127.0.0.1 and the selected LAN IP and be trusted on both devices. No bypass of browser certificate protections is implemented. Camera, clipboard, file-picker, PWA and other secure-context APIs are unavailable on ordinary LAN HTTP. The system camera or existing HTTPS scanner can open a local QR.

## Peer identity and protocol validation

Treat names, MIME labels, SDP, QR data and messages as untrusted. Full local/remote certificate SHA-256 fingerprints are sorted and displayed identically on both peers. Compare both through a trusted channel; display names and possession of a QR do not authenticate a person. This representation works without Web Crypto subtle on HTTP LAN origins. Identifiers use getRandomValues, never Math.random.

Manual offer/answer links deliberately carry complete connection data in fragments. They are validated and reviewed without navigating/fetching the embedded origin. Same-origin BroadcastChannel handoff stages the matching answer for explicit review; it is not cross-device discovery. Local-helper invitations are an explicit automatic pairing path: opening/scanning one claims it and creates a local peer, but never approves a file. Invitations cannot replace active pairing or transfers. Import replaces the displayed fragment after processing, without guaranteeing erasure from browser history/sync, clipboard or external messaging. Share QR links privately.

SDP envelopes validate version, local mode, session, role, age, required application/fingerprint fields and size before native browser SDP parsing. Deflate output is read incrementally with an output limit. Gathering is bounded to 45 seconds, cancellation removes listeners/timers, and generation checks prevent stale operations from replacing a new session. A partial snapshot requires gathered candidates and displays a warning. Pairing success requires an open reliable ordered DataChannel. ICE/peer failure tears down transport and cancels helper signaling.

Every file requires explicit receiver approval before sink allocation and bytes. Auto-offering after local pairing is limited to the sender's queued file IDs at QR creation; later selections need an explicit action. Sender success requires exact validated receiver completion and FILE_ACK. Protocol controls, UUIDs, metadata sizes, indexes, offsets, byte counts and negotiated message sizes are validated. Control rates, pending requests, queues, incoming file sizes and retained Blob bytes have independent limits. Sender reads bounded File slices as ArrayBuffers; backpressure and receiver credit bound in-flight data.

Peer filenames are sanitized/flattened with duplicate-name handling. React escapes labels; no incoming HTML is injected or rendered. Only PNG/JPEG/GIF/WebP raster previews are supported. Received downloads are opaque application/octet-stream files and never auto-downloaded or executed. CSV values are quoted and protected against spreadsheet formulas.

## Local data and remaining risks

IndexedDB stores preferences and transfer metadata, including names, sizes, dates and peer labels. Files, SDP, object URLs, helper capabilities and credentials are never intentionally persisted in IndexedDB/localStorage/cache. History can be disabled; disabling does not erase existing records. Static Workbox precaching excludes helper API navigation and never caches signaling or file bytes. Browser/platform access logging and history are outside application control.

Received Blob URLs are revoked on release/page exit. Interrupted writers are aborted and incomplete transfers never become completed. Clearing application data disconnects peers, cancels helper sessions and clears local settings/history; files already saved to the filesystem are not deleted. A reloaded sender cannot restore selected File objects or the original connection.

The configured content budget is not a guarantee of browser memory or disk availability. Browsers, WebRTC stacks and file parsers need updates. Invalid peer traffic can force a disconnect; shared Wi-Fi does not imply a reachable or trusted peer. Do not execute received files simply because transport was encrypted. No complete SDP or file contents should be included in bug reports. Report suspected security defects privately to the maintainer with nonsensitive reproduction data.
