# PeerDrop transfer protocol v1

Transport: one reliable, ordered RTCDataChannel named `peerdrop-v1`, `binaryType: 'arraybuffer'`. Unreliable channels are rejected. WebRTC DTLS provides encrypted, integrity-protected transport.

## Signaling envelope

Manual payloads start with `PD1.` (base64url JSON) or `PD1Z.` (base64url deflate-compressed JSON). JSON contains:

```json
{
  "v": 1,
  "type": "offer",
  "sdp": "v=0\r\n...",
  "name": "My laptop",
  "session": "12345678-1234-1234-1234-123456789abc",
  "created": 1796212800000,
  "mode": "local"
}
```

`type` is `offer` or `answer`; answers must use the offer session UUID. Device names have 1–60 characters. SDP must include an application media section and SHA-256 fingerprint. Input and decompressed output have a 96,000-byte/character envelope limit, and creation time must be within 30 minutes of the receiver clock. Browser SDP parsing performs the final SDP validation. No candidate trickling or remote lookup exists. QR generation is skipped over 1,800 UTF-8 bytes.

Both devices must select the same connection mode. Strict local always uses an empty ICE server list. Internet mode automatically uses `stun:stun.l.google.com:19302` unless the user replaces or explicitly clears the session configuration. Custom STUN/TURN overrides must be applied before generating fresh payloads; clearing all servers blocks Internet offer/answer creation until configuration is restored. Reload restores Google STUN and discards custom endpoints and credentials. TURN credentials must be supplied locally on each device and are never added to the signaling envelope. STUN alone cannot traverse every NAT/firewall; an authenticated, reachable TURN relay may be needed. An ICE endpoint error is diagnostic until gathering or pairing actually fails, because other endpoints/candidates can still work. These changes do not alter the v1 envelope or file transfer protocol.

Either ICE connection failure or aggregate peer connection failure ends the attempt and clears its payloads. Failure guidance distinguishes Strict local, STUN-only Internet, and configured TURN recovery. Internet failures link to Settings; changing servers requires a fresh offer and answer. No automatic relay service, candidate lookup or protocol fallback is added.

Local ICE gathering waits for completion up to 45 seconds. At the deadline, a nonempty set of browser-generated candidates may be serialized as a fixed partial SDP snapshot with a local warning; zero candidates at the deadline is an error. Browser gathering can continue, but candidates found after the snapshot are not shared or trickled. A completed gather or partial snapshot without `srflx` or `relay` candidates produces an Internet warning rather than implying server reachability. The configured pairing timer begins only after local payload generation. Disconnect/failure explicitly cancels pending gathering and clears listeners/timers without depending on a native close event. These timing/diagnostic changes preserve the v1 envelope; connection success still requires an open DataChannel.

### Pairing link wrapper

Offers may be shared as `<app-url>#/receive?connect=<payload>` and answers as `<app-url>#/send?connect=<payload>`, where `<payload>` is the complete `PD1.`/`PD1Z.` string. The full input is limited to 100,096 characters (the existing 96,000 payload limit plus 4,096 wrapper characters). Links must be HTTP(S), carry exactly one `connect` fragment parameter, contain no embedded URL login, and match the payload type. Parsing never fetches or navigates to the supplied origin. Generated links retain the app path and remove outer hosting/authentication query parameters. The QR uses the full link when it fits the existing 1,800-byte QR cap, otherwise the raw payload; text/file fallback remains.

Invitations are reviewed before native connection setup; Internet mode requires explicit mode selection when different from the current preference. Answers are still sent back manually by QR/link/payload. A same-device, same-origin tab channel can route an answer to its still-open original offer tab, with bounded input, current-session/mode validation and correlated acknowledgements. It stages the answer only: the user must select Connect device. The channel cannot connect remote devices or bypass ICE restrictions. No file bytes, TURN credentials, new signaling-envelope fields or transfer-protocol changes are introduced. Receiver file approval and FILE_ACK remain mandatory.

## JSON controls

Every message has numeric `v: 1` and a whitelisted `type`. Controls are limited to 8 KiB; invalid versions, malformed JSON, invalid IDs, unsafe numeric values and unrecognized types cause safe connection teardown. Controls are also rate-limited.

| Type          | Additional fields           | Meaning                                                 |
| ------------- | --------------------------- | ------------------------------------------------------- |
| HANDSHAKE     | `name`                      | Idempotent versioned introduction and response          |
| FILE_OFFER    | `file: {id,name,size,mime}` | Request explicit approval; no binary data yet           |
| FILE_ACCEPT   | `id`                        | Receiver created a suitable local sink                  |
| FILE_REJECT   | `id`                        | Receiver declines or receiver limit exceeded            |
| FILE_START    | `id`                        | Start approved file, offset/index zero                  |
| FILE_PROGRESS | `id,bytes`                  | Receiver bytes written/retained; sender credit and UI   |
| FILE_COMPLETE | `id`                        | Sender sent all chunks; receiver must validate/finalize |
| FILE_ACK      | `id`                        | Receiver validated exact length and finalized output    |
| FILE_CANCEL   | `id`                        | Stop and release incomplete transfer                    |
| FILE_ERROR    | `id,message`                | Bounded user-readable failure, at most 300 characters   |
| PING / PONG   | —                           | Idle heartbeat                                          |
| DISCONNECT    | —                           | Explicit peer shutdown                                  |

File IDs are UUID strings. Names have 1–255 characters before sanitization; MIME labels are at most 200 characters. Sizes and progress offsets must be nonnegative safe integers. The receiver sanitizes path separators, control characters, unsafe filename characters and traversal dot sequences. Duplicate names gain suffixes. MIME metadata never causes HTML execution.

`FILE_CHUNK` is a binary frame, not a JSON/base64 control. There is no content checksum at the application protocol layer: reliable ordered SCTP/DTLS supplies transport integrity, while the engine verifies ordering and byte count. Automated integration tests independently compare SHA-256 hashes of originals and downloads.

## Binary frame

All numeric fields use network byte order (big endian).

| Offset | Bytes    | Value                                                      |
| ------ | -------- | ---------------------------------------------------------- |
| 0      | 4        | uint32 magic/version `0x50443101`                          |
| 4      | 36       | ASCII transfer UUID                                        |
| 40     | 4        | uint32 chunk index, starting at 0                          |
| 44     | 8        | float64 byte offset, validated as nonnegative safe integer |
| 52     | 1–65,536 | Raw file bytes                                             |

Default chunk body is 16 KiB; user selection is 4–64 KiB. The sender reduces it to `negotiatedMaxMessageSize - 52`. An absent/unlimited reported maximum gets a conservative 65,536-byte total-message cap. Zero-byte files send FILE_START then FILE_COMPLETE without a binary frame.

## Flow and failure handling

1. Sender waits up to 120 seconds for acceptance.
2. Receiver reserves bounded Blob space or opens a file writer before FILE_ACCEPT.
3. Sender waits when the local buffer reaches 1 MiB until it drains below 256 KiB. Buffer-drain timeout: 30 seconds.
4. Receiver sends progress at 150ms intervals, every additional 512 KiB, or at final byte. Sender stays within a 2 MiB receiver credit window; stalled credit times out after 30 seconds.
5. Receiver verifies transfer ID, exact next index/offset and no bytes beyond advertised size. Binary/JSON handling is serialized.
6. On FILE_COMPLETE, receiver requires `receivedBytes === advertisedSize`, closes the writer or creates an opaque Blob URL, and sends FILE_ACK. Sender waits up to 60 seconds for ACK.
7. Only then is the sender marked completed. Duplicate terminal completion cannot create another saved file/history event.
8. Cancellation/disconnection aborts pending waits and writers, releases chunk arrays and marks incomplete active transfers unsuccessful. Completed download URLs remain available until released. Retry uses a fresh ID; no partial resume.

Heartbeat runs every 15 seconds and times out after 90 seconds without peer messages. Incoming metadata requests, control rates, queued messages, file sizes and Blob retention are bounded. Receiver limits are enforced independently of the sender’s settings.
