# Cross-mailbox bulk processing

Select mailboxes on the dashboard, choose inbox/unread/follow-up scope, and the message preview loads automatically. Scope changes also load automatically, and adding/removing mailboxes preserves the current scope. Refresh is available for manual retries. Selecting mailboxes alone changes no messages. Select messages, review the named action and confirm it. The maximum is 200 messages per batch. Incomplete or oversized collections fail instead of silently becoming a partial “all messages” batch.

Follow-up queues, mailbox search, all-mailbox search, label results, snoozed mail and rule matches share message checkboxes and a batch toolbar. Select-all covers only displayed messages. All-mailbox search shows up to five matches per mailbox; open the owning mailbox for more results. Changing page or query clears the previous selection.

Actions include read/unread, star/unstar, resolved/needs-reply/waiting, archive, Trash, return to Inbox, snooze/cancel, attachment ZIP and standard .eml export. Single-mailbox selections also allow choosing that mailbox's folder or adding/removing its labels. Custom folder and label IDs are never shared across mailboxes.

Read and resolved are separate states. Ordinary actions affect selected messages; follow-up state affects their conversations. The confirmation also shows latest incoming messages hidden by a search or label. Writes use the inbound revision obtained with the displayed list. A newer arrival rejects the update. Missing revision evidence also fails closed.

Each item gets one attempt. Results show the success count and identify failed items; failed items remain selected where still visible. There is no automatic retry. Identical message IDs in separate mailboxes stay separate. Dashboard results reload after changes. Downloads produce one ZIP with mailbox directories and a shared 32 MiB limit. “Download started” acknowledges the browser request rather than claiming the file was saved.

The folder list uses conversation-aware processing scoped to the current folder. Forwarding selected existing messages uses the confirmation described below.

## Local validation

- `node scripts/test-mail-bulk.mjs`: composite IDs, complete pagination, collection limits, concurrency, partial failure, inbound revisions, ZIP bytes and aggregate size.
- `node scripts/bulk-ui-fixture.mjs`: loopback-only browser fixture with synthetic `.example` mailboxes. Never deploy this middleware. `/fixture/control` simulates rejection/new mail; `/fixture/state` contains synthetic data only.
- `wrangler dev --local --config wrangler.bulk-test.jsonc --port 8793`, then request local `/accept`: real Workerd/SQLite verification for a full 100-result search, stale revisions, labels and rule previews. No remote bindings are used.

The revision lookup uses a JSON ID array rather than one SQL binding per row, respecting the [Cloudflare SQL parameter limit](https://developers.cloudflare.com/durable-objects/platform/limits/#sql-storage-limits). Synthetic and local Workerd results do not claim that customer mail was processed in production.

Mobile checks cover selection, confirmation, cross-mailbox search, archiving, labels and reminder creation/cancellation. Download validation also checks the saved file. No indexable pages or sitemap dates are added.

[Release evidence](mail-bulk-release.en.md)

Common read/unread/resolved/archive buttons open the final review directly. Other actions remain under More actions. Each bulk mutation keeps one informed confirmation. The top View mail button is an optional scroll shortcut, not a required loading step.

“All mail” includes Inbox, Sent, Drafts, Archive, Trash, Spam and custom folders, with source folder badges in the list and confirmation. Drafts support read-state changes and export; generic moves skip drafts to preserve editing, and skipped items are not reported as completed. Advanced actions use a separate full-width panel with stacked mobile fields. Folder-list move controls and individual label/reminder dialogs also fit narrow screens.

[All mail and layout release receipt](mail-all-mail-layout-release.en.md)

## Bulk forwarding

Open **Forward selected mail** under more actions in a folder or the cross-mailbox selection panel. Review the originals and enter one recipient before confirming. Folder selections expand conversations within the current folder. A batch supports up to ten originals and skips unsent drafts. Each original is submitted from its own mailbox, with a plain-text quotation and the original attachments. An unavailable or oversized attachment blocks that message.

The originals are retained by default. Optional Trash moves follow provider acceptance and successful Sent-copy storage. The result shows submitted, rejected and unknown outcomes per message. A repeated bulk submission for the same original and recipient is blocked. Use Email Sending Activity to reconcile an unknown outcome.

On 2026-12-02, production source `207305a` forwarded from two sending identities to a verified, owned Gmail inbox. The extracted 21-byte TXT matched the original content and line endings. A repeated submission produced no second message. A mailbox lacking sending authorization was rejected. The optional Trash and unknown-result paths were checked locally.
