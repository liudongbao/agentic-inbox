# Pilot notes

The pilot started from Cloudflare Agentic Inbox commit `48039bb`. The work took place in a separate Worker and storage instance. The public fork keeps its example configuration independent of the deployed account.

The pilot was checked with a clean lockfile install, TypeScript, the application build, and 19 automated cases. npm's advisory audit reported zero known vulnerabilities for the unchanged lockfile on 2026-11-28.

## Test progression

1. A local smoke test exercised envelope-recipient routing for direct, blind-copied and forwarded mail, with a synthetic inbound attachment and thread headers. A simulated explicit provider refusal left the message out of Sent.
2. The private deployment used a Worker hostname restricted by Cloudflare Access. An external inbox confirmed real outbound delivery and checked SPF, DKIM and DMARC. The public site stayed on its existing inbound provider.
3. Real downloads exposed an attachment issue that the local mocks missed. TXT, PDF, DOCX and XLSX download bodies contained Base64 characters that decoded to the original files.
4. Supplying bytes to the hosted binding fixed the tested PDF and Office downloads. The TXT file still gained a trailing carriage return, even when it was labeled as an opaque attachment. The next revision uses explicit Base64 MIME parts for messages containing a normal text attachment.
5. The external inbox received the explicit MIME compose sample. TXT, PDF, DOCX and XLSX all matched the originals byte for byte, and SPF, DKIM and DMARC passed. On this revision the provider accepted the manual forward and reply samples and the app filed them in Sent. External receipt for those two samples had not yet been confirmed. On an earlier pilot revision, real forwards preserved the PDF and Office files and added one byte to the TXT file.
6. The Cloudflare Activity log later reported TLS connection failures to the destination server for those two samples. The UI now reports submission for delivery and directs the operator to Email Service Activity for the final result. Messages retain the provider's Message-ID for reply headers.
7. On the updated pilot, QQ received all three messages. TXT, PDF, DOCX and XLSX matched the originals byte for byte in the compose, reply and manual forward samples. QQ grouped the reply with its original, and the reply's In-Reply-To and References matched the original delivered Message-ID. A local Worker run also checked that an incoming reply with a known reference joined the correct SQLite conversation.
8. The pilot keeps public inbound on the existing provider. A public round trip back to the Worker and the automatic inbound copy remain unverified. Upstream already has a related [attachment decoding pull request](https://github.com/cloudflare/agentic-inbox/pull/79).

## Operational limits

- The editor permits up to 32 attachments and 16 MiB of original file bytes. The provider applies its own complete-message limit.
- For a message with text attachments, the raw MIME binding sends separately to each envelope recipient. Bcc recipients do not appear in the MIME headers. The sender should check delivery activity before retrying a partial send.
- Inbound forwarding runs after storage. If the forward call fails, the original remains in the mailbox and the Worker records the failure.
- Older Sent copies may contain locally generated IDs. They are not rewritten automatically. Raw sends to several envelope recipients retain a primary provider ID, so cross-recipient thread matching still needs verification.
