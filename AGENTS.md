# Working on PeerDrop

- Preserve the static frontend and manual pairing fallback. A user-approved, sender-run local helper may serve the app and exchange short-lived pairing messages on the LAN. No cloud signaling, discovery lookup, telemetry or cloud file uploads.
- Support same-network sharing only. Every peer connection must use an empty ICE server list. Do not add Internet mode or external STUN/TURN configuration.
- QR generation must continue using `code-generator-library` unless the user changes this requirement.
- Keep protocol/security limits and business logic in services rather than route components.
- Transfer bytes must remain ArrayBuffers; use bounded slices and receiver approval. Success requires validated receiver completion and FILE_ACK.
- Never persist received file contents, complete SDP, object URLs or TURN credentials in local storage. Keep metadata/preferences in IndexedDB.
- Sanitize peer filenames and labels; do not inject untrusted HTML or automatically execute downloads.
- Preserve hash routes, relative asset paths, local fonts and the offline static shell.
- Run typecheck, lint, meaningful affected tests and production build after relevant edits. Browser e2e tests require installed Chrome and localhost access. Do not describe physical-device behavior as tested without evidence.
- Keep DEVELOPMENT_PLAN.md and protocol/security documentation aligned with changes.
