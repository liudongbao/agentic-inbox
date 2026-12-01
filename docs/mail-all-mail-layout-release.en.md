# All mail and bulk-action layout release

Status: deployed and verified read-only in production on 2026-12-01. Fixed runtime source: `99debe93a3d0fcd2afcc26c83c9bdd5e282d5113`.

- All mail includes Inbox, Sent, Drafts, Archive, Trash, Spam and custom folders, with source-folder badges. The existing 200-message batch limit remains; incomplete or oversized previews fail closed rather than silently truncating.
- Advanced actions now use a separate full-width panel, with stacked mobile fields. The shared change covers follow-up, search, labels, reminders and rule previews. Folder-list destination controls and individual label/reminder dialogs also fit narrow screens.
- Generic batch moves enable an optional guard on the existing move API. One conditional database update protects editable drafts. Skipped drafts remain selected and are not counted as successful. Dedicated draft actions retain their existing behavior. Missing messages no longer report successful moves.

Eight bulk/ZIP tests, typecheck and build passed. Real local Workerd/SQLite verified the 100-message search boundary, inbound conflicts, label/rule snapshots, missing moves, draft protection and existing dedicated moves. The browser fixture contained 16 messages across two mailboxes and seven folder types: mark-read completed 16/16; archive completed 14/16 with two editable drafts skipped. Desktop and 390px mobile checks passed. Independent read-only review passed for the fixed candidate.

The first production check remained at Loading, so the stable version was restored. Browser diagnostics also timed out; no root cause was established. The identical candidate was then activated again and passed in a fresh page; reloading the original entry also worked. No speculative source change was introduced. The final deployment uses the new candidate.

Production read-only checks verified automatic loading of existing Inbox and Sent messages, the advanced panel, mobile layout and the draft warning in the archive confirmation. All confirmations were cancelled; no production mail was bulk-modified. Existing bindings were compared for equality. DNS, Access, sending, routing, orders, notifications and billing were unchanged. No schema migration, new indexable page or sitemap change was needed.

Subsequent receipt and guide commits only change documentation. Private runtime identifiers, accounts and production domains are omitted.

A later report identified background checkboxes painting above confirmations. See the separate [stacking fix receipt](mail-modal-stacking-release.en.md). Current runtime source is 910ed62; this page preserves the earlier 99debe9 acceptance record.
