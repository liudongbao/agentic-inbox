# Multi-site integration record

[简体中文](multi-site-integration.zh-CN.md)

2026-11-30. Shared backend source: [e1f085c](https://github.com/liudongbao/agentic-inbox/commit/e1f085cfda0b92a5f13dcd35bb96a259ef6d56d3). Production domains, personal accounts, Access values and private connection settings are excluded from this public fork.

| Capability | Batch result |
| --- | --- |
| Shared mailbox tools | Search, follow-up, rules, labels, snoozing, exports, languages, cards/list, density and reading-pane choices already serve configured mailboxes through one backend. |
| Original ZIP backend | Its binding remains intact. Broken additional configuration cannot disable its operations or common configuration. |
| Additional private-link backend | Reuses native download authorization, recovery tokens and stored-file integrity. A confirmed bounced, valid order can claim one replacement; blocked and uncertain outcomes preserve the permanent duplicate guard. |
| Tracking-only backend | Reads the existing encrypted mail ledger and exact terminal observations. Resend remains unavailable until live business authorization is connected; no delayed replacement job is created. |
| Notices and automatic acknowledgements | Three existing mailboxes gained personal-only notifications and working-hour policies. Previous policies remain unchanged. AI drafting and MCP remain disabled. |

Local verification covers 29 existing mail regressions, two multi-site API cases, named RPC in real Workerd, local D1/R2, concurrency/refund/file-corruption/unknown cases, Chinese and English, and actual CSS widths of 390 and 1024 pixels. No horizontal overflow was observed. No physical phone was used.

Three owned Gmail probes arrived in their intended production inboxes. Three minimal notices appeared in the existing personal Feishu bot chat without body, attachment or sender information. Manual replies from two support mailboxes arrived in the original Gmail conversations with matching reply headers and passing SPF, DKIM and DMARC. Each decoded TXT attachment matched all 93 source bytes, SHA-256 `f309bfe981efdcd699dc6da167d29e0535ddb7663a22f6701ab168e44d4fcc49`. The administrator mailbox has no order-operation entry. Working-hour probes produced no automatic acknowledgement.

No real order was created or modified. No eligible real paid order was available for a hosted replacement; local synthetic checks and deployment are not that evidence. A subsequent bounded policy accepted only the owned Gmail sender and a fixed test subject for 20 minutes. A temporary UTC schedule produced three acknowledgements in their original Gmail threads, all authenticated and marked Auto-Submitted: auto-replied. Three repeated searches still showed only three replies after a second independent message per mailbox. The final UI check of second-message ingress was interrupted when the user stopped Computer Use, so this is not a complete end-to-end suppression PASS. The finally path restored the normal Monday–Friday 09:00–18:00 Asia/Shanghai policy. Remaining sites require mailbox policy checks and application-specific notification recipient audits; changing a receiving route does not redirect application notifications.

For an engine-hosted site, edit pages and themes through the engine and synchronize its source/live snapshot. Record compatible independent mail-Worker releases against that engine version. Do not publish unrelated unreviewed pages or overwrite the engine site from an old static build during a backend-only release.

Deployment lesson: PowerShell aliases take precedence over same-named functions. Use a unique assertion name and run positive and negative fixtures. Cloudflare service bindings return the default production environment; include it in exact comparisons. Allow only the planned binding/policy differences and preserve data and duplicate guards on rollback.

Time-check lesson: PowerShell ConvertFrom-Json can convert ISO strings into UTC DateTime values. Parsing their timezone-free string representation again can apply an incorrect second conversion. Preserve DateTime.Kind or use DateTimeOffset, and test both input types.

Follow-up (2026-11-30): The interrupted second-ingress check is complete. All three web inboxes contain both independent probes; personal notification timestamps place second ingress before temporary-policy restoration. A fresh Gmail search still shows six sent probes and exactly three automatic acknowledgements. Controlled same-day suppression now passes end to end. Normal Shanghai policy remains restored. This does not establish hosted order-replacement receipt.

A later batch added personal notifications to seven existing inboxes. Six also use the same outside-hours acknowledgement policy; the system-submission inbox only notifies. Coverage is now 16 notification inboxes and 14 acknowledgement inboxes. Seven owned-Gmail probes arrived in the intended web inboxes and personal chat. A bounded six-inbox test used two independent incoming messages each. An all-mail Gmail search contained twelve sent probes and exactly six original-thread acknowledgements, all passing SPF, DKIM and DMARC. One administrator acknowledgement landed in Spam; five landed in Inbox. The normal policy was restored and previous settings/data remain intact.

Acceptance lesson: use `in:anywhere` when investigating missing Gmail receipt. Receipt, Inbox placement, submission and terminal delivery are separate facts. Order replacements also need current payment authority after full file validation; diagnostic cleanup must not increment a revision and consume the only replacement claim. That business-backend fix passed independent review and local/CI tests. Without an eligible hosted order, replacement receipt remains unverified.

Application notices require separate acceptance. One existing site's request notices now go directly to its existing submission web inbox. A real public-form internal test passed marker, sender and recipient checks in that inbox without changing pages or creating a paid order. Personal notification for the same inbox passed Gmail ingress testing; this specific form notice was not independently reread in personal chat. An encrypted environment-only update can still change the platform version etag. Compare actual decoded module bytes through the official version API before claiming code equality; the absence of local source in a command is insufficient. Preserve the prior version and encrypted settings for per-site rollback.


## Production readback · 2026-12-02

The shared inbox ran source [ec46f02](https://github.com/liudongbao/agentic-inbox/commit/ec46f0244e29c0c2fc2b88db123de84d4b0d99ec). Public MX and the routing API agreed across 13 domains. Seventeen enabled exact-address rules led to the shared Worker, and catch-all was disabled for each domain. Sixteen addresses had outbound permission. The existing receive-only alias stayed receive-only, and a separately controlled send from it was explicitly rejected.

Two additional mailbox paths were tested end to end. An owned Gmail sent each a marked TXT fixture. The messages appeared in the intended production inboxes. Batch forwarding from those inboxes returned two individually submitted results, and both messages reached Gmail Inbox under the expected sender identities. The Gmail attachment API returned all 21 bytes of each TXT, including the original CRLF.

All three connected order Workers were confirmed to use Cloudflare. Prior controlled delivery and replacement receipts were reread in Gmail and matched against private download, duplicate-guard and delivered-event evidence where recorded. The original paid/bounced prerequisites in the hosted replacement tests were synthetic. This batch created no real orders or payments and added no paid resources. Third-party platform receipts keep their original provider. Site-specific inventory, versions and acceptance limits are in the private operations receipt. Web AI drafting stayed disabled.
