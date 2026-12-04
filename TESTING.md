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

Internet setup regression tests cover the Google STUN default on offer and answer creation, explicitly cleared configuration, URL/credential validation, preserving valid configuration after invalid edits, local-mode isolation, and generic ICE/authentication diagnostics. Component and Chrome tests cover default-filled fields, pairing enabled without manually applying settings, clearing and restoring defaults, the setup link after clearing, route changes, locked edits, masked passwords, mobile overflow, and restoring Google STUN while clearing custom credentials on reload. The Chrome setup test checks that IndexedDB preferences and local storage contain neither custom endpoints nor credentials. It inspects configuration without starting ICE gathering; it does not verify a live Google STUN/TURN connection or connectivity between different networks. Existing local-mode transfer tests still exercise native WebRTC with no external ICE servers.

## Internet setup and troubleshooting

1. On both devices, select Settings → Internet. Google STUN (`stun:stun.l.google.com:19302`) is ready automatically, with no username, password or manual Apply step.
2. To use custom servers, enter endpoint URLs (one per line) and any TURN username/password, then choose **Apply for this session**. Obtain these details from your own server or provider. Use advanced JSON for multiple server entries with different credentials.
3. Keep both tabs open. Generate a new offer, send it to the receiver, create an answer, and return that answer to the sender before the pairing timeout. Increase the timeout in Settings if manual exchange needs more time.
4. If STUN-only pairing fails across mobile data, carrier NAT or restrictive Wi-Fi, configure an authenticated TURN server reachable from both devices. Use the TCP/TLS endpoints supplied by your provider if UDP is blocked. A syntactically valid configuration does not prove server reachability.
5. A full page reload/reopen restores Google STUN and clears custom endpoints and credentials for privacy. Reapply custom details if needed. **Use default Google STUN** also restores the default; **Clear session servers** removes all endpoints until you restore or apply a configuration.
6. After an Internet failure, **Configure Internet connection** should open Settings and close the pairing dialog. Local failures should keep local-network guidance. Unit tests also exercise ICE failure before the aggregate peer connection state changes, teardown, and TURN-specific guidance.
7. If a device shows the older generic network/firewall error, ensure the latest `dist/` has been deployed and accept the PWA update on both devices after transfers finish. Reopen/reload, reapply custom TURN details, and exchange fresh payloads. Updating app code does not remove the need for a working network path.
8. Slow offer/answer gathering may run for up to 45 seconds. At that limit, gathered candidates should remain available in a partial payload with a warning; no candidates should yield an actionable error. An Internet payload with no STUN-discovered address or relay should explain the possible network restriction. A generated payload alone is not evidence of cross-network connectivity.
9. Set pairing timeout to 120 seconds or more on both devices for slow manual exchange. That timer starts after each local payload is ready; it does not change the 45-second gathering limit. Reset must immediately cancel pending gathering, clear warnings/errors, and prevent an earlier operation from changing the next attempt.

Fake-timer service tests cover delayed gathering, partial offer/answer snapshots, late-candidate exclusion, host-only and relay warnings, zero-candidate deadlines, the full post-generation pairing timeout, immediate cancellation without native close events, and failure/new-session races. A Chrome regression deliberately delays the receiver's gathering-complete signal for 20 seconds while keeping native local-mode candidates and the DataChannel. That test covers the former 15-second cutoff; it does not simulate a carrier network or contact STUN/TURN.

Pairing-link unit/component tests cover offer/answer wrapping, subdirectory/hash routing, omitting hosting query parameters, unchanged raw input, size/expiry/type/mode validation, malformed/unsafe links, QR payload fallback, explicit invitation review and mode choice, active-session protection, and same-origin answer handoff without auto-applying SDP. Tab-channel tests cover unavailable APIs, correlation, malformed messages, cancellation, timeout and late-result cleanup.

Chrome pairing-link tests decode an actual generated QR, open its offer link in a separate browser context, check explicit acceptance and mobile overflow, then open the answer link in a new tab in the sender's original context. The original tab must review/apply the answer. A native same-host DataChannel then transfers a binary file after receiver approval and validates SHA-256 and acknowledged completion. Static HTTP requests must not carry the fragment payload; IndexedDB/preferences/localStorage must not contain the imported offer/answer. A separate Internet invitation test verifies that opening the link and explicitly selecting Internet mode do not construct RTCPeerConnection until the user accepts. Physical camera scanning, browser-profile/tab suspension behavior and different-network connectivity still need manual testing.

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
