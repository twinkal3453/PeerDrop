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

Local mode configures no STUN/TURN servers. Internet mode can contact user-configured endpoints. TURN can relay encrypted file traffic and learns connection metadata. STUN can learn public addresses. No such server is enabled by default. Browser/OS network behavior and static-host access logging remain outside application control.

## Local data

IndexedDB stores preferences and transfer metadata, including file names, sizes, dates and peer labels. File contents and SDP are never stored there. TURN credentials exist in memory only. A browser/profile compromise can expose local metadata; clear local application data when appropriate. History can be disabled; disabling does not retroactively erase existing records.

Received Blob URLs are revoked when released/page exits. Incomplete streams are aborted on failure/cancel/disconnect. File System Access API behavior controls incomplete on-disk temporary cleanup. Files already downloaded outside the app remain on disk. Clearing local application data does not erase external downloads or the offline app cache; use browser site-data controls to remove the installed/cached shell.

## Operational controls

Require explicit per-file approval. Keep browser tabs active. Prefer HTTPS static hosting, locally served assets, a restrictive content security policy, `X-Content-Type-Options: nosniff` and a suitable camera permission policy. See deployment examples. Do not add third-party scripts, CDNs or production signaling without an explicit product decision.

No complete SDP or file contents are intentionally logged. Avoid including them in bug reports. Dependency lockfiles are committed; run `npm audit` when upgrading. Build/test tooling does not ship as a runtime server.

## Remaining risks

Browser memory availability is not predictable. The configured budget caps retained file contents, not total tab memory or image decoding overhead. A peer can still force an early disconnect with invalid messages; it cannot bypass approval to allocate an accepted file sink. Browsers, WebRTC stacks, codecs and local file parsers need regular updates. Do not execute received files merely because the transport was encrypted.

Report suspected security defects privately to the project maintainer, describing the affected flow with nonsensitive reproduction data. There is no configured remote reporting endpoint.
