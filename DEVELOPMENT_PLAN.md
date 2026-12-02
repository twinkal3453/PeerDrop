# PeerDrop development plan

The workspace was empty at initialization. Build a static React/TypeScript application in `peerdrop/`, with no signaling service, remote storage, analytics, or default ICE servers. QR generation must use `code-generator-library`.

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
- Strict local mode uses `iceServers: []`. Internet mode requires user supplied configuration; TURN credentials stay in memory.
- Receive to a user selected file handle when available, with a bounded Blob fallback.
- Store metadata/settings in IndexedDB; never persist received contents by default.
- No fabricated discovery, transfer history, connection state, statistics or short pairing codes.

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
