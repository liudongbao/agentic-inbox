# Usage, deployment and lessons

[Current requirements, delivery status and product decisions](product-requirements.en.md)


[Address book, history and portability](contacts.en.md)

[简体中文](operations.zh-CN.md) · English

## Scope and status

This guide describes organization release f0cea1194228d5068ea2ae6623a07b06a9bd2048 and its sanitized acceptance records on 2026-11-29. Production accounts, site domains, personal addresses, Access policy values and credentials stay in private configuration. Site A and Site B are aliases. Recheck dependency advisories, current provider limits and costs for each release.

## Available features and remaining integrations

| Area | Operation and status |
| --- | --- |
| Batch 1 support | Current/all-mailbox search, sender, UTC dates and attachment filters, needs-reply/waiting/resolved queues, homepage reply counts and mailbox templates are implemented. |
| Batch 2 sending and delivery | Sender identity, original/replacement status and duplicate protection are implemented. The unified view now supports the original ZIP backend, one additional private-link backend and a tracking-only adapter. Each business still owns its order and refund authority. |
| Batch 3 organization | Mailbox labels, sender-domain and subject rules, default categories, read-only preview, snoozing and .eml export are implemented. |
| Daily tools | Bulk archive, Trash, read/unread, move, attachment download, export, printing and optional move-to-Trash after forwarding. |
| Display | Chinese/English, cards/list, comfortable/compact, right/below/off reader and system/light/dark save independent preferences. |
| Automation | Private Feishu notifications and outside-hours acknowledgements depend on mailbox policies. AI drafting and MCP passed an isolated single-site pilot and remain disabled in production. |
| Collaboration | This edition serves one operator. Multi-user mailbox permissions and assignment are unavailable. |

## Daily use

The home cards and list show unread mailboxes first, followed by mailboxes with conversations that need a reply. A muted amber badge shows the count. Customer follow-up in the mailbox sidebar shows the same total, and the badge is hidden at zero. Use follow-up status to keep track of work after reading a message. Save templates in the current mailbox settings. Review the mailbox identity, recipients, body and attachments before sending an inserted template. After submission, check the external inbox or provider activity for delivery. Print preview renders plain text. Bulk operations use selected conversations on the current page and messages in the relevant folder. Review partial-failure feedback before continuing.

## Labels, rules and reminders

Manage labels under Organize mail and assign several labels to a message. Rules match an exact sender domain and/or subject substring. Both supplied conditions must match. ASCII subject matching ignores case. Rules can add a label and set a business/personal category. The first matching category wins. Save category defaults or restore deployment values. Preview only reads historical matches in the current mailbox. Enabled rules apply to new mail. Snoozed inbox messages return when due, and a new reply releases a pending reminder. Moving its anchor out of Inbox clears the reminder. Older messages without thread IDs are snoozed individually. Reminders appear in the web app.

## Export, attachments and printing

The export ZIP contains reconstructed .eml files with stored bodies and attachments, retaining original dates, Message-IDs and reply links when available. Reconstruction cannot restore original DKIM signatures, the complete receiving chain or original MIME bytes. Each export batch is limited to 32 MiB, including .eml encoding overhead. Compose permits 32 attachments totaling 16 MiB before encoding, with an additional provider limit on the complete message. Attachment-only downloads retain message/file directories. Sanitize archive paths while preserving file bytes. Browser MIME code must import mimetext/browser. The Node entry fails the frontend build.

## Deployment and domain onboarding

Build fixed source and its lockfile using private deployment configuration. One Worker can serve several domains. Comma-separated DOMAINS only configures the domain list. Each domain still needs Email Sending authentication, exact routing, approved addresses and initialized mailboxes. Access validates the audience and designated operator. Check alternate and preview host protection. Inventory members, aliases, submissions, transaction senders and old mail, then snapshot MX and routing. Use approved included resources and check current usage. After candidate upload, compare existing bindings and switches, verify asset fingerprints, activate the reviewed version and read back traffic allocation.

## Automation configuration

Resolve the private Feishu chat using the application's open_id. Store the App Secret and owner identifier as Worker Secrets. Verify personal-only receipt before enabling notices. Default notices omit body, attachments and sender information. Outside-hours behavior follows each mailbox policy, with Monday–Friday 09:00–18:00 Asia/Shanghai as the initial work schedule. Site A uses a fixed acknowledgement once per sender per local day, skipping automated/list messages and referenced threads to reduce loops. The MCP pilot uses separate random client and operator credentials, treats message text as untrusted, exposes only scoped list/read/draft tools and leaves sending to a human.

## Submission and transaction integration

Changing MX or a support route does not update application notification recipients. Audit callers, sender bindings and destinations for submissions, delivery, replacements and operations notices. Site A submission review now goes directly from its business Worker to the support inbox. The operator confirmed a real form submission arrived without a QQ copy. Use a submission-specific setting when an older recipient variable still serves other notices. Order tracking must associate each site's order ID, provider Message-ID, terminal events and replacement records, reusing its duplicate/refund guards. Business account connection values stay outside this public fork.

## Acceptance and regression

1. Locally test direct mail, Bcc, forwarding, attachments and envelope routing, including explicit rejection, partial acceptance and uncertain results.
2. Confirm each compose, original-thread reply and forward in owned external inboxes. Download TXT, PDF, DOCX and XLSX and compare bytes or SHA-256 hashes.
3. Inspect SPF, DKIM, DMARC, the actual sender and In-Reply-To/References. Check for cross-mailbox delivery.
4. Verify the private Feishu recipient, outside-hours replies and daily deduplication. Isolate data for real-model and MCP tests.
5. Exercise compose, reading, return, search, organization, reminders, export and failure recovery on desktop and narrow screens. Record viewport simulation separately from real devices.
6. Read back the deployed version, authenticated/anonymous access and core actions. Record missing browser-download evidence explicitly and document programmatic ZIP parsing separately.

## Observed issues and lessons

| Issue | Action and evidence |
| --- | --- |
| Attachments downloaded as Base64 text | Pass bytes to structured sending and explicit MIME for ordinary text attachments. Compare real downloads for each file type. |
| Provider accepted but QQ did not receive | Inspect terminal activity. Destination TLS failures were observed. Report submission separately from delivery. |
| Reply failed to join the original thread | Retain the provider Message-ID, match inbound references and verify the external conversation. |
| Unknown result could trigger a duplicate | Preserve uncertainty for manual provider-log review. Avoid automatic provider fallback for that operation. |
| Incomplete Chinese hints and empty states | Audit toolbars, pagination, hidden labels and refusals. Preserve message content, custom names and search operators. |
| Reminder hid new customer activity | Release on new replies, clear moved anchors and state single-message behavior for legacy mail. |
| Documentation drift | Associate shipped, candidate, isolated and pending work with fixed source. Update old export descriptions. |
| Windows line endings broke static assertions | Verify original Git LF bytes in an isolated checkout instead of changing business pages. |
| Network failure during post-upload readback | Read active and candidate versions, compare bindings and reuse the existing candidate where appropriate. |

## Rollback, recovery and public maintenance

For a site failure, restore its previous route or MX, verify two-way receipt at the prior mailbox and watch both inboxes during convergence. Check other sites before rolling back a shared Worker. Preserve additive migrations and duplicate guards, including submitted and uncertain operations during sender rollback. Retain compatible old-provider configurations and historical mail. Disable only isolated site settings when necessary. Recovery needs SQLite and matching R2 objects. Local recovery success does not establish production disaster-recovery readiness. Public commits retain attribution, licensing, generic source, synthetic examples and sanitized evidence, with checks for domain, identity and credential leaks. Submit verified fixes upstream. Maintain both languages and record the source and actual test scope.

[README](../README.md) · [Pilot notes](pilot-notes.md)

## Additional order-mail services

The existing `ORDER_MAIL_OPERATIONS` / `ORDER_MAIL_MAILBOX` connection remains valid. Additional independently deployed adapters can be configured with `ORDER_MAIL_SITES` as `[{"mailbox":"delivery@site-b.example","binding":"ORDER_MAIL_SITE_1"}]`, plus a service binding of that name to the site's named `OrderMailOperations` entrypoint. Each binding belongs to exactly one mailbox. Invalid or ambiguous additional mappings are ignored without disabling the existing site or the common configuration endpoint.

The API projects an explicit state-only response. Switching mailboxes resets the order lookup and confirmation. ZIP delivery and private-link delivery have different confirmation text. Some adapters support tracking only: the page explains this and never offers resend. Do not infer the current payment state from an old mail event. A confirmed bounce, current download authorization and a permanent per-order claim are required before exposing a replacement action. Closing the action must preserve terminal-event recording for messages already submitted.

This extension was deployed on 2026-11-30 from e1f085cfda0b92a5f13dcd35bb96a259ef6d56d3. Local scope, redaction, mobile and bilingual tests passed. Two sites received owned Gmail probes and sent replies back into their original Gmail threads; SPF, DKIM and DMARC passed, and both decoded TXT attachments matched all 93 original bytes. This is support-mail evidence, not a hosted eligible paid-order replacement. See [the integration record](multi-site-integration.en.md).

## 2026-12-01: Chinese guidance on the hosted Access login page

The Cloudflare-hosted sign-in page is separate from webmail. The webmail language switch does not translate Access controls. Bilingual heading/instructions and Chinese equivalents for Email, Send login code, Code, Verify and Resend were saved through the existing basic branding editor and read back after reopening. Runtime mailbox code did not change.

This is bilingual guidance, not translated native controls or a language selector. The generic copy is shared by the organization's Access login presentation. Organization name, logo, colors, policies, sessions and plan are unchanged. The instructions explicitly apply to email-code sign-in rather than assuming every identity provider uses a code.

[Basic login branding](https://developers.cloudflare.com/cloudflare-one/reusable-components/custom-pages/access-login-page/) supports headings and instructions. [HTML/Liquid templates](https://developers.cloudflare.com/cloudflare-one/reusable-components/custom-pages/access-custom-pages/) require a separately paid Zero Trust plan and keep Cloudflare-owned authentication controls. No plan upgrade was made. The existing authenticated mailbox session remained usable; the operator was not logged out merely to test a new OTP page.

[Display, language and contextual help](display-help.en.md)
