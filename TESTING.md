# Testing

## Automated commands

```sh
npm run typecheck
npm run lint
npm run test
npm run build
npm run test:e2e
npm audit
```

Vitest verifies payload round trips, malformed/expired data, protocol validation, binary framing, reconstruction, empty files, chunk cancellation, backpressure, filename safety, duplicate names, progress/speed/ETA, IndexedDB transaction persistence and accessible component behavior. The real QR generator is exercised in component tests; the capacity fallback must not create an image.

Playwright uses Google Chrome installed on the host. To use a Playwright-managed Chromium installation, remove `channel: 'chrome'` from the config and install the matching browser. Two **independent browser contexts** exchange actual offer/answer payloads; no WebRTC success or progress is mocked. Generated binary, Unicode text and zero-byte files are downloaded and SHA-256 checked. Tests also cover reverse-direction sharing, history persistence, receiver rejection, cancellation, invalid payload recovery, fingerprint agreement, QR display, mobile overflow, dark-mode persistence and runtime console errors. The test-only browser flag disables mDNS host masking for predictable same-host local candidates; physical devices must also be tested with normal browser policies.

Browser screenshots/traces are generated under ignored `test-results/` and `playwright-report/`. Do not commit SDP or real private files in test artifacts. The production build creates the service worker; dev mode does not enable offline caching.

## Physical-device checklist

These scenarios require devices, permissions and networks beyond same-host automated contexts. Mark each result with browser versions and network conditions.

- [ ] Laptop → laptop on the same Wi-Fi with normal mDNS/privacy policies.
- [ ] Laptop → Android Chrome and laptop → iOS Safari.
- [ ] Mobile → mobile on the same network.
- [ ] Wi-Fi client isolation/firewall failure yields actionable reconnect guidance.
- [ ] Internet mode using reachable user-owned STUN and TURN; verify actual selected Direct/Relayed type.
- [ ] Camera permission granted/denied; rear camera scan of offer and answer; oversized QR fallback.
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
