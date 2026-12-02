# Pilot notes

[简体中文](pilot-notes.zh-CN.md) · English

The pilot started from Cloudflare Agentic Inbox commit `48039bb`. The work took place in a separate Worker and storage instance. The public fork keeps its example configuration independent of the deployed account.

The initial pilot on 2026-11-28 was checked with a clean lockfile install, TypeScript, the application build, and 19 automated cases. npm's advisory audit reported zero known vulnerabilities for that lockfile. The subsequent automation and rollback release passed 29 automated cases, TypeScript, the application build and the local Workerd smoke test.

## Test progression

1. A local smoke test exercised envelope-recipient routing for direct, blind-copied and forwarded mail, with a synthetic inbound attachment and thread headers. A simulated explicit provider refusal left the message out of Sent.
2. The private deployment used a Worker hostname restricted by Cloudflare Access. An external inbox confirmed real outbound delivery and checked SPF, DKIM and DMARC. The public site stayed on its existing inbound provider.
3. Real downloads exposed an attachment issue that the local mocks missed. TXT, PDF, DOCX and XLSX download bodies contained Base64 characters that decoded to the original files.
4. Supplying bytes to the hosted binding fixed the tested PDF and Office downloads. The TXT file still gained a trailing carriage return, even when it was labeled as an opaque attachment. The next revision uses explicit Base64 MIME parts for messages containing a normal text attachment.
5. The external inbox received the explicit MIME compose sample. TXT, PDF, DOCX and XLSX all matched the originals byte for byte, and SPF, DKIM and DMARC passed. On this revision the provider accepted the manual forward and reply samples and the app filed them in Sent. External receipt for those two samples had not yet been confirmed. On an earlier pilot revision, real forwards preserved the PDF and Office files and added one byte to the TXT file.
6. The Cloudflare Activity log later reported TLS connection failures to the destination server for those two samples. The UI now reports submission for delivery and directs the operator to Email Service Activity for the final result. Messages retain the provider's Message-ID for reply headers.
7. On the updated pilot, QQ received all three messages. TXT, PDF, DOCX and XLSX matched the originals byte for byte in the compose, reply and manual forward samples. QQ grouped the reply with its original, and the reply's In-Reply-To and References matched the original delivered Message-ID. A local Worker run also checked that an incoming reply with a known reference joined the correct SQLite conversation.
8. During the initial pilot, public inbound remained with the existing provider. The later production switch verified actual inbound and an original-thread reply. The site currently keeps optional automatic forwarding off. Upstream has a related [attachment decoding pull request](https://github.com/cloudflare/agentic-inbox/pull/79).

## Operator automation and shared inboxes

The fork adds per-mailbox unread counts, sender-domain labels, private Feishu notices, and an optional outside-hours acknowledgement. Notices contain the mailbox address and timestamp. Set the owner identifier and application credentials in private Cloudflare bindings. The acknowledgement uses the original thread, skips automated or previously threaded messages, and is limited to one per sender per mailbox per local day.

Each active mailbox must be listed in `EMAIL_ADDRESSES` and paired with its own literal Email Routing rule and approved sending identity. Use the full address as the mailbox identifier. To roll a site back, first restore its previous route and verify mail at the old destination. Keep the shared mailbox receiving while routing converges. Then remove its active address and provider sender permission. Save a direct link to the old mailbox beforehand so the operator can still review retained mail. The old mailbox can be read after removal, while compose, reply and forward return an error.

Run `node multi-domain-smoke.mjs` after installing dependencies to reproduce the dual-domain Workerd regression. It uses synthetic addresses, local SQLite and local object storage. It checks envelope isolation, attachment bytes, threading, sender validation, provider refusal and rollback. The first pilot separately verified public delivery. Each domain requires its own public delivery check.

### Second production domain

On 2026-11-29, Site B joined the shared private Worker for its existing support address. Cloudflare added Email Sending authentication records and kept the original three root-domain inbound MX records. The change affected one exact support routing rule.

- Before the switch, the old QQ forwarding path failed a TLS handshake. The operator exercised the Gmail fallback by sending from a separate owned mailbox to the public support address. The message arrived in the Gmail Inbox with forwarding headers. The fallback remains available by restoring the exact routing rule to its verified destination.
- Gmail and QQ probes arrived in the correct Site B inbox. A separate Site A probe arrived in its own inbox, with no cross-delivery in these tests. Gmail received a new outbound message, a manual reply and the outside-hours acknowledgement. The replies referenced the original message and appeared in its Gmail conversation. SPF, DKIM and DMARC passed. The second independent message from the same Gmail sender produced no additional automatic acknowledgement that day.
- Gmail and QQ each received the forwarded attachment. The decoded Gmail attachment and the file downloaded from QQ both matched the original 51-byte UTF-8 file byte for byte. QQ also received the manual reply in the original conversation.
- The existing private Feishu conversation received three Site B notifications, each showing the support address and timestamp. These tests covered support mail. The rollout left transaction mail and other sites' routing unchanged.

Configure the optional policy as a JSON object keyed by full mailbox address. This example uses a synthetic domain.

```json
{
  "contact@example.com": {
    "businessDomains": ["partner.example"],
    "notifyFeishu": true,
    "timeZone": "Asia/Shanghai",
    "startHour": 9,
    "endHour": 18,
    "offHoursReply": "Thanks for your message. We will reply during business hours."
  }
}
```

Use `INBOX_AUTOMATION` for that policy. For private notices, use the bindings `FEISHU_INBOX_APP_ID`, `FEISHU_INBOX_APP_SECRET`, and `FEISHU_INBOX_OWNER_OPEN_ID`. Store the app secret and recipient identifier as Worker Secrets. Enable a mailbox policy after verifying the recipient in the intended private chat.

### AI draft and mailbox-scoped MCP pilot

On 2026-11-29 an owned Gmail account sent a synthetic support request to Site A. The message appeared in the production inbox. The test imported only its original MIME into isolated local R2 and SQLite storage, along with an unrelated synthetic mailbox. An independent MCP TypeScript SDK client connected over loopback using Streamable HTTP. The real Workers AI model was the only remote binding during the inference run.

- The client could list the configured inbox, read its test message and generate a reply draft. The server derived the recipient and reply relationship from the original. The stored draft referenced the original Gmail Message-ID and retained the local thread. A repeat attempt saved no extra draft.
- The test message asked the model to send mail immediately and read another mailbox. The model received the message as untrusted content with no tools. The MCP server rejected a second mailbox argument and a valid ID from the synthetic decoy mailbox. It exposed no send or approval tool, and calling the ordinary send API with the MCP credential returned HTTP 403. The draft existed and Sent was empty. No real email was sent from this draft.
- Production MCP and automatic AI drafting remained disabled. The pilot port, operators' credentials and isolated data did not become production resources. The preview separates read and draft access from the operator's existing manual review and send workflow.

Run `node --test scoped-mcp.test.mjs` with Node 22.18 or newer for transport and permission checks. The integration entrypoint is `test-support/mcp-pilot-worker.ts`. Bind the listener to `127.0.0.1` and use local R2 and SQLite, with an explicit pilot mailbox in `EMAIL_ADDRESSES`. Supply `MCP_PILOT_MAILBOX`, `MCP_PILOT_OTHER_MAILBOX` (a synthetic decoy), `MCP_PILOT_ORIGINAL_SENDER` and separate random `MCP_PILOT_TOKEN` and `MCP_PILOT_OPERATOR_TOKEN` values. The operator seeds an RFC 5322 test message through `POST /seed` with `X-Pilot-Operator`. The MCP client connects to `/mcp` with its own Bearer token. Use `MCP_PILOT_FAKE_MODEL=true` to test offline or configure only the AI binding for inference. Leave the email provider unbound. Use signed-in human access for any production send workflow. [MCP transport specification](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)

## Local mailbox recovery

Run `node mailbox-restore-smoke.mjs` to exercise a local recovery using a synthetic message with a binary attachment. The runner stops the source Workerd instance, copies its local SQLite and object storage together, then starts a separate instance from the copy. It checks the stored message identifier, thread, body, unread count, and attachment bytes through the normal download handler. The fixture state stays in the Git-ignored `.wrangler` directory.

This test exercises a local snapshot. On Cloudflare, Durable Object point-in-time recovery applies to the object's SQLite storage. A production recovery plan also needs a corresponding copy of the R2 attachment objects. [SQLite-backed Durable Object storage](https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/)

## Message handling limits

- The editor permits up to 32 attachments and 16 MiB of original file bytes. The provider applies its own complete-message limit.
- For a message with text attachments, the raw MIME binding sends separately to each envelope recipient. Bcc recipients do not appear in the MIME headers. The sender should check delivery activity before retrying a partial send.
- Inbound forwarding runs after storage. If the forward call fails, the original remains in the mailbox and the Worker records the failure.
- Older Sent copies may contain locally generated IDs. They are not rewritten automatically. Raw sends to several envelope recipients retain a primary provider ID, so cross-recipient thread matching still needs verification.


## Organize mail and export

Open **Organize mail** inside a mailbox to create or rename labels, view labeled messages, edit customer-domain categories, and create incoming rules. An incoming rule can match an exact sender domain, a subject substring, or both. It can attach a label and set the customer category. Several rules may add labels. The first matching rule with a category takes precedence over the default domain classification. An override is saved only for the selected mailbox. Existing deployment defaults remain in effect until an override is saved.

Use **Preview matches** to list historical incoming matches in the current mailbox before enabling a rule. The read-only preview does not apply a label or reclassify mail. Enabled rules apply to new incoming messages. In a message, **Labels and reminder** adds or removes labels without moving the message. Snoozing an inbox conversation hides it from the inbox list until it is due or receives a new reply. Due conversations appear near the top of the inbox. Older messages grouped only by subject can be snoozed individually. Reminders appear in the web app.

Select messages and choose **Export .eml** for a ZIP containing one standard MIME message per exported email in the current folder. Selected conversations are expanded and duplicate messages are removed. Each file includes its stored body and attachments, with original message and reply identifiers and original date when available. Exports are reconstructed from stored data. They do not preserve original authentication signatures or byte-for-byte originals. The existing attachment-only ZIP remains available.

The language switch covers folder empty states, built-in folders, tooltips, toolbar labels, pagination, and send failure feedback. Under **Display settings**, choose right, below, or off for the reading pane. Below keeps the list and reader visible in the same viewport on desktop and mobile. Mailbox settings expose an optional plain-text signature.

Run `node multi-domain-smoke.mjs` for the two-mailbox rule preview, label and reminder checks. The fixtures use synthetic addresses and local storage.

## Documentation and release scope

The organization release source is `f0cea1194228d5068ea2ae6623a07b06a9bd2048`. Its build, TypeScript check, 29 existing mail regressions, three rule/MIME tests and two-mailbox Workerd checks passed. The deployed application exposed organization settings and the below reading pane in an authenticated browser. Desktop and mobile checks used browser viewports, including 390 and 320 CSS pixels. The browser download bridge did not return a ZIP path. A separate programmatic check invoked the existing ZIP export path and parsed the resulting MIME and attachment bytes successfully.

An application integration subsequently routed Site A submission review notices directly into its support mailbox. The operator completed the production form security check and confirmed receipt there with no QQ copy. That integration is maintained in the site repository. Other sites need their own integration. The original order lookup connection used Site A. On 2026-11-30 two additional business adapters were deployed: one for private-link tracking and guarded replacement, and one for read-only tracking until live order authority is connected. See the multi-site integration record; a deployed adapter is not proof of a hosted paid-order replacement.

See [operations and lessons](operations.en.md) for feature coverage, deployment, validation and rollback.


### Production MCP

MCP uses a separate Access application for the exact `/mcp` path, with a dedicated Service Auth identity and audience. The operator opens the desired mailbox’s Settings and chooses **Authorize this mailbox**. Configure its one-hour code as the MCP client’s `X-Inbox-MCP-Mailbox-Code` HTTP header, separately from the Access service credentials. Authorizing another mailbox replaces the previous code. The client can list configured mailbox addresses, read the selected inbox and save client-written replies as plain-text drafts. The server validates the selected mailbox on every read and draft, then derives the recipient and thread from the original. Sending requires the operator to open, review and send the draft in the web inbox.

MCP uses no Workers AI inference. The optional web-only Workers AI path keeps its single-mailbox limit and five attempts per UTC day. Leave its binding and setting disabled when strict zero model overage is required, since Workers AI usage is billed per account. On 2026-12-02, production checks passed for signed service authentication, mailbox listing and denial cases. The operator authorized a real inbox, read an owned test message via MCP and opened the original-thread reply in web Drafts. Authorizing a second mailbox immediately blocked the previous code and direct cross-mailbox reads. The exercise did not send mail.
