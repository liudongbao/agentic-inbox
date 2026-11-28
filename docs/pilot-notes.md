# Pilot notes

The pilot started from Cloudflare Agentic Inbox commit `48039bb`. The work took place in a separate Worker and storage instance. The public fork keeps its example configuration independent of the deployed account.

The published snapshot was checked with a clean lockfile install, TypeScript, the application build, and 18 automated cases. npm's advisory audit reported zero known vulnerabilities for that lockfile on 2026-11-28.

## Test progression

1. A local smoke test exercised envelope-recipient routing for direct, blind-copied and forwarded mail, with a synthetic inbound attachment and thread headers. A simulated explicit provider refusal left the message out of Sent.
2. The private deployment used a Worker hostname restricted by Cloudflare Access. An external inbox confirmed real outbound delivery and checked SPF, DKIM and DMARC. The public site stayed on its existing inbound provider.
3. Real downloads exposed an attachment issue that the local mocks missed. TXT, PDF, DOCX and XLSX download bodies contained Base64 characters that decoded to the original files.
4. Supplying bytes to the hosted binding fixed the tested PDF and Office downloads. The TXT file still gained a trailing carriage return, even when it was labeled as an opaque attachment. The next revision uses explicit Base64 MIME parts for messages containing a normal text attachment.
5. The external inbox received the explicit MIME compose sample. TXT, PDF, DOCX and XLSX all matched the originals byte for byte, and SPF, DKIM and DMARC passed. On this revision the provider accepted the manual forward and reply samples and the app filed them in Sent. External receipt for those two samples is pending. On an earlier pilot revision, real forwards preserved the PDF and Office files and added one byte to the TXT file.
6. The pilot keeps public inbound on the existing provider. Full round-trip reply threading and the automatic inbound copy remain unverified. Upstream already has a related [attachment decoding pull request](https://github.com/cloudflare/agentic-inbox/pull/79).

## Operational limits

- The editor permits up to 32 attachments and 16 MiB of original file bytes. The provider applies its own complete-message limit.
- For a message with text attachments, the raw MIME binding sends separately to each envelope recipient. Bcc recipients do not appear in the MIME headers. The sender should check delivery activity before retrying a partial send.
- Inbound forwarding runs after storage. If the forward call fails, the original remains in the mailbox and the Worker records the failure.
- A provider message ID can differ from the ID in the local Sent copy. Verify real In-Reply-To and References headers before assuming an external reply joins the original thread.
