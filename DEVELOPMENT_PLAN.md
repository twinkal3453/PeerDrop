# PeerDrop development plan

The workspace was empty at initialization. Build a static React/TypeScript application in `peerdrop/`, with no signaling service, remote storage or analytics. Strict local uses no ICE servers; Internet mode now includes the user-requested Google STUN default. QR generation must use `code-generator-library`.

- [x] Phase 1: Vite, strict TypeScript, Tailwind, lint, format and test configuration.
- [x] Phase 2: Responsive application shell, lazy routes, accessible light/dark UI.
- [x] Phase 3: Manual offer/answer exchange, validation, timeouts and fingerprints.
- [x] Phase 4: Required QR generator, camera scanning, clipboard and payload files.
- [x] Phase 5: Versioned protocol, binary framing, bounded sequential transfers and backpressure.
- [x] Phase 6: Approval, progress, cancellation, retries and disconnect recovery.
- [x] Phase 7: IndexedDB settings/history, filtering and CSV export.
- [x] Phase 8: Offline PWA shell, installation and update handling.
- [x] Phase 9: Input/resource limits, lifecycle cleanup and security review.
- [x] Phase 10: Unit/component/browser tests, documentation and verified production build.

## Implementation decisions

- Hash routing and relative build asset paths support static hosting under a subdirectory.
- Reliable, ordered RTCDataChannel; 16 KiB default chunks with explicit framing and acknowledged completion.
- Strict local mode uses `iceServers: []`. Internet mode defaults to `stun:stun.l.google.com:19302`, with optional session-only custom overrides; TURN credentials stay in memory.
- Receive to a user selected file handle when available, with a bounded Blob fallback.
- Store metadata/settings in IndexedDB; never persist received contents by default.
- No fabricated discovery, transfer history, connection state, statistics or short pairing codes.

## Cross-network failure recovery — 2026-12-04

- The reported generic network/firewall message matches the earlier build. The current source already passes Google STUN to Internet pairing and explains STUN-only limitations. STUN cannot guarantee cross-network connectivity; restricted NAT/firewall paths still require a reachable, user-configured authenticated TURN relay.
- Handle native ICE connection failure immediately even before the aggregate peer connection state changes, with the existing mode/server-specific diagnostics and complete session teardown. Individual ICE endpoint errors remain nonfatal while pairing can still succeed.
- Internet failures now link directly to Settings and close the pairing dialog. The pairing notice explains the possible TURN requirement before starting. Strict local failures retain local guidance.
- Documented updating older cached/deployed builds, applying provider-supplied TURN details on both devices, TCP/TLS endpoints when UDP is blocked, and exchanging fresh payloads after configuration changes. No additional default servers, backend, persisted credentials or protocol changes.
- Verified on Windows with installed Google Chrome, 2026-12-04: typecheck, ESLint, all 72 Vitest tests across six files, all seven Playwright tests (1.0 minute), production build, changed-file Prettier and whitespace checks passed. The production shell precaches 32 entries (600.96 KiB). Browser tests exercised actual same-host transfers, writer/credit/cancellation paths, Internet settings and the offline shell. ICE failure and recovery-link regressions use unit/component tests. Physical-device cross-network and live STUN/TURN connectivity were not tested.

## Google STUN default — 2026-12-03

- The user explicitly requested `stun:stun.l.google.com:19302` as the Internet default, superseding the earlier no-default-ICE requirement for this endpoint only. Updated AGENTS.md to preserve that decision. Strict local remains the initial mode and always uses an empty ICE server list.
- Internet pairing is ready without entering or applying server details. Settings show the active default and blank TURN credentials; custom STUN/TURN overrides and explicitly clearing session servers remain available.
- Reload, **Use default Google STUN**, and clearing local app data remove custom server credentials and restore the default. The endpoint is contacted only when starting Internet pairing. No TURN credentials or configuration overrides are persisted.
- Updated mode descriptions, README, protocol/security guidance and regression tests for the default, local isolation, custom overrides, reset/reload and cleared-session recovery.
- Verified on Windows with installed Google Chrome, 2026-12-03: typecheck, ESLint, all 67 Vitest tests across six files, all seven Playwright tests (1.0 minute), production build, Prettier and whitespace checks passed. The production shell precaches 32 entries (about 601 KiB). The 390px mobile server form was inspected without horizontal overflow. Chrome confirmed default-filled settings, pairing enabled without Apply, restoring defaults after explicitly clearing servers, and clearing custom credentials on reload. Physical-device connectivity and live Google STUN/TURN reachability were not tested.

## Earlier Internet pairing correction — 2026-12-03

- Confirmed the reported flow selected Internet mode without applying ICE servers; previously this silently attempted host-only pairing and ended in a generic failure.
- The initial correction required explicit session ICE configuration in the service and directed unconfigured users from the pairing dialog to Settings. The requested Google STUN default above now supplies that initial configuration automatically.
- Added simple URL/username/password fields alongside advanced JSON, validation for TURN credentials and server URLs, and truthful applied/configuration-required status. Applied details survive route changes in memory; reload clears them. Active pairing locks server edits.
- Connection failures now explain STUN-only limitations, unreachable ICE endpoints and authentication errors without exposing credentials. Isolated ICE endpoint errors do not abort pairing.
- This earlier correction preserved static architecture with no default external ICE servers, manual signaling, the required QR library and transfer protocol. The subsequent default exception is documented above.
- Verification on Windows with installed Google Chrome, 2026-12-03: typecheck, ESLint, all 61 Vitest tests across six files, all seven Playwright tests (1.1 minutes), production build, Prettier and whitespace checks passed. The production shell precaches 32 entries (about 600 KiB). Desktop and 390px mobile setup screenshots were inspected.
- Chrome verified the configuration-required flow, server form, validation, route changes, password masking, credential-free persisted preferences and clearing session configuration on reload. Existing real same-host WebRTC transfers, QR and offline-shell tests also passed. Actual cross-network STUN/TURN testing still requires user-owned reachable infrastructure and physical devices; it was not performed.

## Verification record

Verified on Windows with Node.js 24 and installed Google Chrome, 2026-12-02:

- TypeScript strict compilation: passed.
- ESLint: passed without warnings.
- Vitest / React Testing Library: 33 tests across three files.
- Playwright: all six tests passed together (52.7 seconds); no retries configured.
- Production build: passed; static output in `dist/`, service worker and manifest generated, 32 precached entries (about 595 KiB).
- Dependency installation audit: zero known vulnerabilities after patched test/build dependencies and locked overrides.
- Prettier formatting: applied and checked.
- Actual offer/answer exchange between independent Chrome contexts; 3.3 MB binary, Unicode text, empty and multiple files verified by SHA-256, plus reverse-direction sharing and IndexedDB persistence.
- Real OPFS writable-file handle used in browser tests to exercise the direct-write path, receiver credit and cancellation during an active 8 MB transfer. Native save-picker permissions remain a manual device check.
- The requested QR library was decoded at multiple densities and with a real generated connection payload. Physical camera focus/permissions remain manual checks.
- Production service worker controlled a page reloaded offline; receive/settings lazy routes opened offline.
- Desktop/mobile screenshots inspected; no mobile horizontal overflow; dark preference survived reload.
- Fixed and regression-tested native WebRTC callback ordering: an early open event must not be overwritten by a pending state, and fingerprint generation is retried after the answer commits.

Physical laptop/mobile combinations, Safari/Firefox/Edge, real camera permissions, custom STUN/TURN connectivity, Wi-Fi isolation, low storage, browser suspension and OS file picker behavior require the checklist in `TESTING.md`. Offline app availability does not guarantee a peer network path. No essential core implementation is simulated.
