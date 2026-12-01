<!-- Modified from Cloudflare Agentic Inbox by the liudongbao fork. -->
# Agentic Inbox — private mailbox pilot

[Product requirements and delivery register](docs/product-requirements.en.md)

[Address book and correspondence](docs/contacts.en.md) · [地址簿与往来历史](docs/contacts.zh-CN.md)


[简体中文](README.zh-CN.md) · English

A fork of [Cloudflare Agentic Inbox](https://github.com/cloudflare/agentic-inbox), based on [upstream commit `48039bb`](https://github.com/cloudflare/agentic-inbox/tree/48039bb6785af34e592c2966f87cde2b255c4c80). This edition is a single-operator webmail pilot for approved site mailboxes. It uses Cloudflare Workers, SQLite Durable Objects, R2, Email Routing and Email Sending.

The upstream project and this fork retain the [Apache 2.0 license](LICENSE). This is an independent fork maintained outside Cloudflare.

## What changed

- **Dependencies:** updated and aligned the React Router runtime and build packages, upgraded Tiptap and Zod, and removed unused AI and MCP dependencies from the pilot.
- **Access:** requires a signed Cloudflare Access token for the configured audience and operator. The browser entry point is private, preview URLs are disabled, and AI auto-drafting and MCP are disabled in this edition.
- **Inbound mail:** selects the mailbox using the SMTP envelope recipient. Only approved, provisioned addresses are accepted. An optional verified destination receives a copy after the original and its attachments are stored.
- **Sending:** waits for Cloudflare's send result before filing a Sent copy. The interface reports submission for delivery and surfaces refusals and partial acceptance. It stores Cloudflare's Message-ID for reply headers and uses inbound reference headers to find the existing conversation.
- **Attachments:** supports uploads in new messages and replies, retains original attachments when forwarding, and saves attachments in drafts. Sends files as bytes to the structured binding and explicitly encodes MIME when a message contains an ordinary text attachment.

- **Mailbox views:** cards and list both show unread mailboxes first. Chinese/English, layout, and system/light/dark appearance are independent browser preferences.
- **Display settings:** comfortable and compact rows, plus right, below, or full-width message views. Preferences persist after reload. The full-width reader provides a keyboard-accessible return to the same list.
- **Search:** search the current mailbox or all configured mailboxes. The all-mailbox view shows a bounded preview per mailbox, flags any partial failures, and opens a result in its owning mailbox. Date filters use UTC.
- **Customer follow-up:** per-mailbox queues for conversations that need a reply, are waiting for the customer, or are resolved. New incoming messages reopen tracked conversations. Recipient lists and sending still use the mailbox context. Per-mailbox text templates are inserted into a draft for review.
- **Organization:** mailbox-scoped labels, exact sender-domain and subject rules, read-only rule preview, customer-category defaults, and inbox snoozing. New replies release a pending reminder. Older messages without thread IDs are snoozed individually.
- **Signatures:** optional plain-text signatures can be edited in mailbox settings.
- **Sender identity:** compose forms and saved draft previews show the active mailbox address before submission.
- **Order mail operations:** an optional named service binding exposes redacted delivery history for one explicitly configured active mailbox. The view separates original and replacement attempts, and asks for confirmation before requesting a server-guarded replacement. A deployment without the binding keeps this view disabled.
- **Mailbox tools:** select conversations on the current page to mark them read or unread, archive, move, recoverably delete, or download. Downloads are ZIP files containing selected attachments or reconstructed standard .eml files with embedded attachments, with a 32 MiB batch limit that includes .eml encoding overhead. Print preview uses plain text. Forwarding can optionally move the original to Trash after accepted submission.

The mailbox tools were exercised locally using synthetic messages, including plain-text print preview, folder-scoped bulk actions, binary attachment ZIP comparisons, and accepted and refused forwarding. The display preferences were checked with 16 synthetic mailboxes, including refresh, a direct mailbox URL, and a narrow viewport. These are earlier synthetic checks. The fixed organization release and its production readback are described in the pilot notes.

## Usage and validation

1. Sign in using the Cloudflare Access policy for your Worker.
2. Create a mailbox for an address listed in `EMAIL_ADDRESSES`.
3. Use **Compose**, **Reply**, or **Forward**. Attachments on a forwarded message are prefilled from the original. Check the external inbox to confirm delivery.
4. For an inbox cutover, test public delivery, reply threading, attachment hashes and authentication results with external mailboxes. Verify that the existing mail service and other addresses can be restored if needed.

| Site | Use | Status |
| --- | --- | --- |
| Site A | Production customer-service mailbox | Cloudflare handles production inbound mail. Gmail confirmed public inbound and an original-thread reply. QQ received the pilot compose, reply and manual forward, and all tested attachments matched. |
| Site B | Production customer-service mailbox on the same Worker | Gmail and QQ confirmed delivery, original-thread replies and exact attachment bytes. [Cutover evidence](docs/pilot-notes.md#second-production-domain) |

The [AI draft and mailbox-scoped MCP pilot](docs/pilot-notes.md#ai-draft-and-mailbox-scoped-mcp-pilot) uses an isolated loopback Worker and exposes only list, read and draft tools. Production MCP remains disabled.

The inbox is for one operator across provisioned mailboxes. Check provider activity before retrying a partial delivery. Each additional domain needs real inbound, outbound and reply checks. The first production site keeps the optional automatic forwarding feature off.

## Local development

Use Node.js 22 or later and npm. The sample configuration uses reserved example addresses. Keep the development server on loopback with local bindings and synthetic mail.

```sh
npm ci
npm run typecheck
npm run build
npm run dev
```

To run the automated regression suite with a local stand-in for the Cloudflare message constructor:

```sh
npx --no-install esbuild pilot-regression.test.ts --bundle --platform=node --format=cjs --alias:cloudflare:email=./test-support/cloudflare-email.ts --outfile=.wrangler/pilot-regression.test.cjs
node --test .wrangler/pilot-regression.test.cjs
```

## Deploy a private Worker

1. Replace the example Worker name, storage name and approved domain and addresses in [wrangler.jsonc](wrangler.jsonc). Create the specified private R2 bucket, and keep preview URLs disabled.
2. Deploy initially with `workers_dev: false`, using your own account and configuration. Wrangler creates the SQLite Durable Object class from the migration in the configuration.
3. Create a [Cloudflare Access](https://developers.cloudflare.com/workers/configuration/cloudflare-access/) application for the exact planned Worker hostname and an allow policy for your designated operator. Supply `POLICY_AUD`, `TEAM_DOMAIN` and `ACCESS_OPERATOR_EMAIL` as deployment settings. `TEAM_DOMAIN` accepts the Access team URL or its certificate endpoint. See [.dev.vars.example](.dev.vars.example) for placeholder names. Keep environment-specific values in your own deployment configuration.
4. Enable the Worker hostname after the Access policy is configured. Check that anonymous requests to the homepage, a static asset and the API are redirected to Access. Check that the approved operator can sign in.
5. Use [Email Sending](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/) with your permitted senders and verified test recipients. Verify real external delivery and compare the downloaded files to the originals before onboarding production mail.
6. For inbound mail, add a specific [Email Routing](https://developers.cloudflare.com/email-service/configuration/email-routing-addresses/) rule for each approved mailbox after checking existing mail dependencies. If you enable `INBOUND_FORWARD_TO`, set it to a destination already verified in your Cloudflare account. Test that both the Worker and destination receive the original with its attachments.

Run `npm run build` and `npx wrangler deploy --dry-run` with your chosen release configuration before uploading. Keep the exact Git commit and resulting Cloudflare version ID in your deployment record.

See [the pilot notes](docs/pilot-notes.md) for the verification history and current limits, and [the operations and lessons guide](docs/operations.en.md) for daily use, deployment, acceptance and rollback. Both documents have corresponding Chinese versions.

- [Multi-site integration record](docs/multi-site-integration.en.md)

- [Cross-mailbox bulk processing](docs/mail-bulk.en.md)

[Display, language and contextual help (candidate)](docs/display-help.en.md)
