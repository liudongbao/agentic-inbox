# Batch management of labels, rules and reply templates

[简体中文](definition-bulk.zh-CN.md) · Status: live.

Select individual or all current labels/rules in Organize mail and reply templates in Settings. Rules support batch enable, disable and delete; labels/templates support batch delete. Confirmation names the mailbox and exact selected definitions. Changing mailbox or leaving stops not-yet-submitted operations instead of carrying old selections into a new mailbox.

Rule changes affect future incoming mail only. Deleting rules does not undo historical labels; deleting labels removes assignments, not messages, and referenced labels are protected. Deleting templates does not delete drafts or sent mail. Definition deletion cannot be undone here; check the list before confirmation. It does not delete mailbox accounts or orders.

Each item carries its original snapshot for atomic comparison in its owning mailbox. Changed, missing or referenced items are retained and reported without automatic retries; successful items are not replayed. Refresh failures are reported separately. Failed selections remain reviewable, and editors for deleted definitions are cleared to avoid accidentally recreating old items.

Existing authentication, per-mailbox SQLite and tables are reused, with no schema migration, background job, automatic mail or new paid service. Local SQLite/workerd tests cover stale snapshots, references and identical IDs across separate mailboxes. Browser checks covered canceled label-deletion previews, reversible two-rule disable with 2/2 feedback and a 390px template confirmation. No real definitions were deleted in production; the empty production management view loaded correctly. Generic bulk forwarding is not included.

Review fixes: snapshots use exact BINARY comparisons, tested against the real NOCASE label schema and a case-only rename. Successful operations immediately update cache and clear corresponding editors; confirmation stays open through refresh. Refresh errors must actually throw. Failed refresh locks individual edits while retaining a refresh recovery action. A browser test opened an old rule editor, disabled the rule, then forced a 503 refresh: the editor cleared and locked. Clearing the synthetic fault and refreshing unlocked the empty form without restoring stale content.

Also covers a committed deletion whose response is lost followed by successful read-back: existing label/rule edit IDs are checked against the returned list and cleared if absent, preventing recreation with the deleted ID. Unsaved new definitions are not discarded by this reconciliation.

Released 2026-12-01 23:08 Asia/Shanghai, fixed source `4e0c02a5ca9742cfb09fa7192797b4708d2ca988`, independent same-version review PASS. Production identity modes, reload persistence, translation, display settings and 390px help were read back; 17 mailboxes used five columns at 1528px. Production label/rule lists were empty; no real definitions were created or deleted for acceptance. Deployment identifiers and rollback stay private. DNS, sending providers and orders were not changed.
