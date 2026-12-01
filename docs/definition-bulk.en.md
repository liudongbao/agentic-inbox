# Batch management of labels, rules and reply templates

[简体中文](definition-bulk.zh-CN.md) · Status: verified candidate, not released.

Select individual or all current labels/rules in Organize mail and reply templates in Settings. Rules support batch enable, disable and delete; labels/templates support batch delete. Confirmation names the mailbox and exact selected definitions. Changing mailbox or leaving stops not-yet-submitted operations instead of carrying old selections into a new mailbox.

Rule changes affect future incoming mail only. Deleting rules does not undo historical labels; deleting labels removes assignments, not messages, and referenced labels are protected. Deleting templates does not delete drafts or sent mail. Definition deletion cannot be undone here; check the list before confirmation. It does not delete mailbox accounts or orders.

Each item carries its original snapshot for atomic comparison in its owning mailbox. Changed, missing or referenced items are retained and reported without automatic retries; successful items are not replayed. Refresh failures are reported separately. Failed selections remain reviewable, and editors for deleted definitions are cleared to avoid accidentally recreating old items.

Existing authentication, per-mailbox SQLite and tables are reused, with no schema migration, background job, automatic mail or new paid service. Local SQLite/workerd tests cover stale snapshots, references and identical IDs across separate mailboxes. Browser checks covered canceled label-deletion previews, reversible two-rule disable with 2/2 feedback and a 390px template confirmation. No real definitions were deleted in production; release/readback will be recorded separately. Generic bulk forwarding is not included.
