# Testing

## Automated commands

```sh
npm run typecheck
npm run lint
npm run test
npm run test:helper
npm run build
npm run test:e2e
npm audit
```

Vitest verifies payload round trips, malformed/expired data, protocol validation, binary framing, reconstruction, empty files, chunk cancellation, backpressure, filename safety, duplicate names, progress/speed/ETA, IndexedDB transaction persistence and accessible component behavior. The real QR generator is exercised in component tests; the capacity fallback must not create an image.

Playwright uses Google Chrome installed on the host. To use a Playwright-managed Chromium installation, remove `channel: 'chrome'` from the config and install the matching browser. Two **independent browser contexts** exchange actual offer/answer payloads; no WebRTC success or progress is mocked. Generated binary, Unicode text and zero-byte files are downloaded and SHA-256 checked. Tests also cover reverse-direction sharing, history persistence, receiver rejection, cancellation, invalid payload recovery, fingerprint agreement, QR display, mobile overflow, dark-mode persistence and runtime console errors. The test-only browser flag disables mDNS host masking for predictable same-host local candidates; physical devices must also be tested with normal browser policies.

Browser screenshots/traces are generated under ignored `test-results/` and `playwright-report/`. Do not commit SDP or real private files in test artifacts. The production build creates the service worker; dev mode does not enable offline caching.

Service lifecycle tests also verify that reset during helper detection/session creation cannot resurrect a QR, and a cancelled answer continuation cannot delete a newer session. Local-only tests verify empty ICE configuration on both offer/answer creation even with legacy Internet settings, preference normalization, removed Internet controls, rejected Internet links, ICE failure cleanup, 45-second gathering deadlines, nonempty partial snapshots, no-candidate failure, cancellation and stale-generation protection. Manual pairing tests still verify bounded payload/link wrapping, decompression limits, explicit review and same-device BroadcastChannel handoff.

Node helper tests use a temporary app root and real HTTP: private-address filtering, static security headers, Host/Origin checks, sender/receiver token separation, one claim/one answer, unauthorized mutations, deletion/expiry, concurrent session caps, bounded payloads and rejection of file uploads/filesystem access. No external service is contacted.

Chrome local-helper tests run against a production dist build on port 4176. Independent contexts decode the actual generated short QR, navigate the receiver to the computer's private LAN-IP HTTP origin, automatically complete native offer/answer exchange, offer only the selected file IDs, wait for explicit approval, download binary bytes, compare SHA-256 and require acknowledged sender completion. A later selection stays queued. Both peers' native configurations must have empty ICE lists; full certificate fingerprints must match even on insecure-context HTTP. Pairing tokens/SDP must not persist; requests stay on helper origins and fragments stay out of HTTP URLs. Replay and reset invalidate the QR. Native camera capture is not exercised.

The browser suite also retains manual two-way QR-link pairing, file writer/credit/cancellation checks, delayed native gathering, responsive layouts and offline static PWA checks. The mDNS-disabling test flag is for predictable same-host candidates only. LAN-IP access from two contexts on one computer is not evidence of two physical devices or mobile hardware connectivity. Leave physical checks unchecked until performed.

## Physical-device checklist

These scenarios require devices, permissions and networks beyond same-host automated contexts. Mark each result with browser versions and network conditions.

- [ ] Laptop → laptop on the same Wi-Fi with normal mDNS/privacy policies.
- [ ] Laptop → Android Chrome and laptop → iOS Safari.
- [ ] Mobile → mobile on the same network.
- [ ] Wi-Fi client isolation/firewall failure yields actionable reconnect guidance.
- [ ] One-scan local-helper QR on laptop → Android/iOS; correct adapter and private firewall permission.
- [ ] Trusted HTTPS helper certificate on both devices; default HTTP limits are explained.
- [ ] Receiver system camera and HTTPS in-app scanner navigate to the local helper; one claim only.
- [ ] Camera permission granted/denied; rear camera scan of local QR and manual offer/answer; oversized manual QR fallback.
- [ ] Clipboard denied/unavailable; full manual paste and connection file exchange.
- [ ] Installed/cached PWA opens offline; pairing still uses a reachable local network.
- [ ] Multiple files, empty files, duplicate names, uncommon MIME types and directory selection.
- [ ] Large files above Blob budget saved directly to disk; unsupported browsers reject safely.
- [ ] Receiver file limit, low storage, denied file-picker permissions and aborted write.
- [ ] Cancel during active sending/writing; cancel all; retry after reconnection.
- [ ] Disconnect, close tab, network change, background/mobile suspension; incomplete files never show completed.
- [ ] Fingerprints match on a real connection and are compared through a trusted channel.
- [ ] Keyboard-only navigation, screen-reader dialog labels, reduced motion and system theme changes.
- [ ] Upgrade the PWA after finishing transfers; clear app data; verify downloaded external files are preserved.

## Interpretation

A same-host Chrome integration result proves the implementation’s offer/answer flow and real bytes over a browser DataChannel in that environment. It does not certify cross-browser/mobile connectivity, camera hardware, Wi-Fi topology or unlimited file sizes. Record final automated results in DEVELOPMENT_PLAN.md; leave unperformed physical checks unchecked.
