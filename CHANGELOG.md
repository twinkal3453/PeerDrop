# Changelog

## Same-network one-scan pairing — 2026-12-04

- Remove Internet mode and external ICE server configuration; enforce local-only connections and reject old Internet invitations.
- Add the user-approved sender-run local helper: one receiver QR automatically exchanges offer/answer, then offers the selected files for approval. No cloud signaling or file uploads.
- Add expiring single-receiver capabilities, local endpoint protections, HTTP LAN compatibility and optional trusted HTTPS. Preserve browser-only manual pairing and the acknowledged binary file protocol.

## 1.0.0 — 2026-12-02

- Initial static React/TypeScript PeerDrop implementation.
- Manual local/optional custom-ICE WebRTC pairing with QR/text/file exchange.
- QR generation with the requested `code-generator-library` package.
- Reliable chunked file transfer, approval, cancellation, retries, receiver credit and acknowledged completion.
- Local history/preferences, responsive themes, PWA shell and deployment documentation.
- Unit/component and independent-browser verification harnesses.
