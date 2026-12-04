# PeerDrop development plan

Current scope: same-network sharing only, empty ICE servers, static frontend plus the explicitly user-approved sender-run local helper for automatic one-scan pairing. No cloud signaling, discovery, telemetry or file uploads. QR generation continues to use `code-generator-library`. Earlier Internet-mode decisions below are historical and superseded.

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
- Every peer uses `iceServers: []`. Internet controls/configuration are removed; old settings and payloads cannot re-enable them.
- Receive to a user selected file handle when available, with a bounded Blob fallback.
- Store metadata/settings in IndexedDB; never persist received contents by default.
- No fabricated discovery, transfer history, connection state, statistics or short pairing codes.

## Same-network one-scan local helper — 2026-12-04

- User requested removal of Internet functionality and approved a sender-run local helper as an explicit exception to the static-only signaling restriction. AGENTS.md now records that exception; the static app and manual fallback remain available.
- The Node built-in helper serves dist and temporary offer/answer messages on the LAN. Sender localhost access, private-IP/Host/Origin restrictions, separate random capabilities, one receiver claim/answer, 30–300 second expiry, cancellation and bounded concurrent messages/sessions are implemented. No file transport, telemetry, discovery or disk persistence is added to the helper.
- A selected-file Connect to send action creates a short local QR. Opening/scanning it loads the helper-served app, automatically returns the receiver answer and applies it on the original sender. Only queued IDs captured at QR creation are automatically offered; file approval, bounded ArrayBuffers, receiver validation and FILE_ACK are preserved.
- HTTP LAN operation uses cryptographic getRandomValues IDs and both full sorted DTLS certificate fingerprints. Default HTTP requires a trusted LAN; optional trusted TLS certificates are supported. Secure-context camera/PWA/clipboard/file-picker limitations and a computer-based sender requirement are documented. The in-app HTTPS scanner can navigate to a validated local helper QR; it does not fetch arbitrary origins.
- Internet settings, credentials UI, external ICE configuration and default Google STUN are removed. Legacy Internet preferences normalize to local; Internet invitations are rejected before peer creation. Protocol/security/architecture/deployment/testing docs match the local-only behavior.
- Verified on Windows with installed Chrome, 2026-12-04: typecheck, ESLint, all 96 Vitest tests across ten files, all eight real-HTTP helper tests, production build, Prettier and whitespace checks passed. All 12 distinct Chrome browser checks passed on this build across the full-suite run and the affected two-test rerun after correcting the mobile test navigation. The helper tests decoded the actual generated QR, loaded the receiver on a private LAN-IP HTTP origin in a separate browser context, completed native pairing without an answer QR, waited for file approval, transferred 1,050,000 binary bytes with matching SHA-256 and acknowledged sender completion, kept a later selection queued, compared both full certificate fingerprints, and verified empty ICE configuration, no token/SDP persistence, private-only requests, replay rejection and reset invalidation. Existing manual pairing, delayed gathering, bidirectional/empty/multiple-file transfers, writer/credit/cancellation, QR and offline-shell tests also passed. Stale detection/session/answer continuation regressions passed. Desktop QR and 390px receiver approval screenshots were inspected without horizontal overflow. The static shell precaches 32 entries (611.29 KiB). These are same-computer browser contexts, including LAN-IP access; physical phones, cameras, Wi-Fi topology and trusted TLS provisioning remain untested.

## Historical implementation records (superseded where they describe Internet mode)

## Backend-free pairing QR links — 2026-12-04

- The user requested real-time WebRTC file sharing and clarified that QR exchange should avoid a signaling backend. The existing RTCDataChannel stream and receiver approval remain; a new link transport makes manual offer/answer exchange open the app directly. No backend exception, cloud upload, new default ICE service or video/camera media track is introduced.
- Full offers/answers can be shared as bounded hash-fragment links. QR generation still uses code-generator-library; full links are used when they fit, with raw-payload QR and text/file fallback retained. Links preserve relative/subdirectory routing and omit outer hosting authentication parameters. The v1 SDP envelope remains unchanged.
- Landing links wait for preference hydration, validate and stage an invitation, then replace the displayed URL. Opening a link does not contact ICE servers, change modes, accept files or overwrite an active connection. Internet invitations require explicit mode selection and offer acceptance.
- Answers opened in another same-origin browser tab can be handed to their original pending-offer tab through ephemeral BroadcastChannel messages. Session, mode, native signaling state and correlated request IDs are checked. The original tab still requires Connect device; closed/reloaded/unreachable original tabs fall back to manual scan/paste or a fresh session. Browser/clipboard/external messaging may retain deliberately shared links.
- Two-way offer/answer exchange remains necessary; QR links do not create a network route or bypass NAT/firewalls. Same-network Strict local stays empty-ICE; Internet still uses approved Google STUN/custom session overrides. Files remain bounded ArrayBuffer chunks and success requires receiver completion and FILE_ACK.
- Verified on Windows with installed Google Chrome, 2026-12-04: typecheck, ESLint, all 118 Vitest tests across nine files, all ten Playwright tests (1.8 minutes), production build, changed-file Prettier and whitespace checks passed. Chrome decoded a generated offer-link QR, reviewed it on a 390px receiver layout without overflow, handed the answer from a new sender tab to its original tab, compared fingerprints, transferred a 1,050,000-byte binary file after approval, checked SHA-256 and sender completion, and confirmed no pairing payloads in HTTP requests or persisted preferences/history/localStorage. Opening an Internet link and selecting its mode did not create a native peer until acceptance. Existing native transfer/writer/cancellation, QR, Internet-settings and offline-shell tests also passed. Desktop/mobile screenshots were inspected. The production shell precaches 32 entries (609.92 KiB). Physical camera/mobile-data and live STUN/TURN connectivity were not tested.

## Mobile answer ICE gathering timeout — 2026-12-04

- User reported ICE gathering timeout when creating the answer using default Google STUN over mobile data. The service had an independent hardcoded 15-second gather cutoff that discarded even candidates already found; the configured pairing timeout also ran during gathering. The report alone does not establish whether carrier filtering, reachability or slow gathering caused the delay.
- Wait up to 45 seconds for full gathering. If still incomplete with candidates available, generate a fixed partial offer/answer snapshot and show a warning. No candidates at the deadline remains an error. Late candidates are not silently added to the published payload; retry uses a fresh manual exchange.
- Internet payloads without STUN-discovered or relay candidates explain the possible network restriction and authenticated TURN/TCP/TLS recovery. Warnings remain in tab memory and clear on connection/reset. Strict local retains empty ICE configuration and no STUN-specific warning.
- Start the configured pairing timeout after local payload generation. Add Settings guidance for 120 seconds or more during slower manual exchange. Explicit cancellation releases gather listeners/deadlines immediately even when native close emits no event, retains actual failure reasons, and prevents stale generation writes. Reset clears stale errors.
- Verified on Windows with installed Google Chrome, 2026-12-04: typecheck, ESLint, all 86 Vitest tests across seven files, all eight Playwright tests (1.4 minutes), production build, changed-file Prettier and whitespace checks passed. The new Chrome test delayed answer gathering completion for 20 seconds and then established a native same-host DataChannel; partial snapshots and cancellation/deadline cases use service tests. Existing native transfers, file writer, credit/cancellation, Internet settings, QR and offline-shell checks also passed. The production shell precaches 32 entries (602.81 KiB). Physical mobile-data connectivity and live STUN/TURN access remain unverified.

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
