# Security and privacy

PeerDrop has no custom production backend and no analytics, telemetry, cloud file store or remote metadata database. All application assets are local after caching. Static hosting serves code; WebRTC carries file bytes.

## Trust boundaries

- Treat the other device, names, MIME labels, SDP, QR data and protocol messages as untrusted.
- SDP is checked for a bounded/versioned envelope, session/mode/type/age, required application/fingerprint fields, then parsed by the browser WebRTC implementation.
- Deflate decompression is read incrementally and cancelled at the output limit.
- Protocol controls, transfer IDs, metadata sizes, byte counts, indexes and offsets are validated.
- Controls are rate-limited; binary queue, pending requests, file size and Blob memory use have independent bounds.
- Peer-provided filenames are sanitized and flattened. Download names cannot traverse paths. CSV values are quoted and protected against spreadsheet formula prefixes.
- React escapes text. Incoming HTML is never injected or previewed. Only PNG/JPEG/GIF/WebP image previews are available; received files are opaque `application/octet-stream` downloads.

## Encryption and identity

WebRTC DTLS protects content in transit. A malicious signaling exchange can still connect the user to the wrong peer. Protect the offer/answer channel and compare the displayed fingerprint over a trusted channel. The display fingerprint hashes the sorted local/remote DTLS SHA-256 fingerprints, truncating the resulting hash to 96 bits for comparison. Display names do not authenticate identity.

Strict local remains the default mode and configures no STUN/TURN servers. By explicit user request, Internet mode now defaults to `stun:stun.l.google.com:19302`; it can also use user-configured endpoints instead. The default is contacted only when pairing in Internet mode, not when opening the app or viewing Settings. STUN can learn public addresses and connection metadata. TURN can relay encrypted file traffic and learns connection metadata. No default TURN service is provided. Browser/OS network behavior and static-host access logging remain outside application control.

The Google STUN default is ready without manual setup. Offer/answer creation still requires a nonempty, validated session ICE configuration; explicitly clearing session servers blocks Internet pairing until a configuration is restored. The simple server form and advanced JSON use the same service validation; TURN URLs require a username and password. Invalid edits retain the last valid configuration. Custom configuration stays in tab memory across route changes; reload, resetting to the default, or clearing local application data removes it and restores Google STUN. ICE configuration objects and TURN credentials are never copied into pairing payloads or persisted preferences. SDP still contains the browser's candidate addresses and ICE negotiation credentials needed for connectivity. Settings edits are disabled during active pairing/transfers. Endpoint errors are retained only as generic diagnostic messages, without credentials or raw server error text; a single ICE endpoint failure does not terminate an otherwise viable connection.

An ICE connection failure tears down the peer/channel even if the aggregate connection state has not changed yet. Internet failure recovery opens local Settings to let the user configure their own relay; it never contacts or selects an additional service automatically. The failure link does not carry SDP, endpoint URLs or credentials.

ICE gathering is bounded to 45 seconds. A timed-out gather can produce a partial payload only when browser-generated candidates exist, with a visible warning; this does not claim a working peer path. Candidate-type warnings, payloads and partial-gather status stay in session memory. No raw candidate addresses, SDP or credentials are included in warning text or persisted. Reset/failure explicitly cancels gathering and removes listeners/deadlines; stale operations cannot publish into a newer session. The separately configured pairing deadline starts after payload generation. Successful connection clears the warning; reset clears stale diagnostics.

Pairing QR/links intentionally carry complete connection payloads after `#`; fragments are not included in HTTP requests to static hosting. They contain network/ICE negotiation metadata and must be shared privately. Link possession does not authenticate a person. The importer validates size, envelope, expiry, route/type and mode, then removes the displayed payload by replacing the current navigation entry. This does not guarantee erasure from browser history/sync, clipboard or external messaging. App preferences/history never persist these links or invitation objects. Generated links omit outer authentication/tracking query parameters and embedded URL credentials; imported origins are parsed only, never fetched or followed.

Opening a link stages review without changing mode or creating WebRTC/ICE requests. Internet mode selection and answer generation remain explicit actions. Incoming offers cannot interrupt active connections/transfers. Same-origin tab handoff transmits a bounded answer only through BroadcastChannel; the original tab validates its own session, native pending-offer state and mode before staging it. The user still applies the answer and compares fingerprints. Request IDs correlate acknowledgements; they are not identity credentials. Cancel/disconnect closes the tab listener and cancels pending imports. A suspended/closed original tab or unavailable browser API falls back to manual exchange. No signaling service, server lookup, cloud file store, new default ICE endpoint or automatic file download is added.

## Local data

IndexedDB stores preferences and transfer metadata, including file names, sizes, dates and peer labels. File contents and SDP are never stored there. TURN credentials exist in memory only. A browser/profile compromise can expose local metadata; clear local application data when appropriate. History can be disabled; disabling does not retroactively erase existing records.

Received Blob URLs are revoked when released/page exits. Incomplete streams are aborted on failure/cancel/disconnect. File System Access API behavior controls incomplete on-disk temporary cleanup. Files already downloaded outside the app remain on disk. Clearing local application data does not erase external downloads or the offline app cache; use browser site-data controls to remove the installed/cached shell.

## Operational controls

Require explicit per-file approval. Keep browser tabs active. Prefer HTTPS static hosting, locally served assets, a restrictive content security policy, `X-Content-Type-Options: nosniff` and a suitable camera permission policy. See deployment examples. Do not add third-party scripts, CDNs or production signaling without an explicit product decision.

No complete SDP or file contents are intentionally logged. Avoid including them in bug reports. Dependency lockfiles are committed; run `npm audit` when upgrading. Build/test tooling does not ship as a runtime server.

## Remaining risks

Browser memory availability is not predictable. The configured budget caps retained file contents, not total tab memory or image decoding overhead. A peer can still force an early disconnect with invalid messages; it cannot bypass approval to allocate an accepted file sink. Browsers, WebRTC stacks, codecs and local file parsers need regular updates. Do not execute received files merely because the transport was encrypted.

Report suspected security defects privately to the project maintainer, describing the affected flow with nonsensitive reproduction data. There is no configured remote reporting endpoint.
