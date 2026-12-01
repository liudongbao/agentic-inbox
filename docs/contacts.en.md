# Address book and correspondence

[简体中文](contacts.zh-CN.md) · Status: live. Runtime source `cc9238a7cd650420d040c98fc8eca8166e357375`, released on 2026-12-01 at 22:00 Asia/Shanghai after an independent fixed-version review.

Open Address book from home for all mailboxes, or from a mailbox sidebar for that mailbox. Valid correspondents enter Recent / review automatically; saving moves them into Saved. An address can have separate site records. Editing targets one explicit mailbox; history defaults to the current mailbox and can switch to all mailboxes.

Rows show the complete address, name/company, owning mailbox, tags and last contact. Search, category/tag filters and recent/address/name sorting are available. Names, companies, notes and tags are manual metadata that scanning cannot overwrite. Contact times use message dates; missing dates remain unknown. Outgoing counts mean submitted and stored messages, not delivery confirmation.

Select contacts to save, favorite/unfavorite, add/remove tags, hide/restore or export in batches. Hiding deletes no mail and survives later arrivals. Confirmation identifies target addresses; failures are reported without automatic retries, and revision conflicts reject stale edits. Explicitly link multiple addresses within one mailbox to one person while retaining original profiles. Linking existing groups includes their other aliases; check before confirming.

History matches actual addresses, never merely a shared subject. It includes Sent and Archive, with an explicit Trash/Spam option. Drafts are not prior contact; system auto-responses and list mail do not create customers. Observed contact counts can survive deleted messages, but permanently deleted bodies cannot be reopened. Linking contacts does not create a distribution list.

Compose from a contact only prefills the recipient; sending remains manual. Typing at least two characters suggests visible contacts from the current mailbox and preserves earlier recipients. Suggestions do not silently read other mailboxes.

Automatic collection can be disabled for a selected mailbox while retaining existing contacts and history. Only header addresses are collected, not addresses scraped from message bodies. There is no external Google/Outlook synchronization or new third-party store. Old mail is indexed in bounded batches automatically; incomplete work and failures require a visible retry rather than presenting partial data as complete.

Export selected records as CSV or vCard; without selection, export all current results. Exported files contain contact details and need appropriate handling. CSV import is limited to 1 MiB / 500 rows and requires preview plus an explicit destination mailbox. Headers are `email,name,company,notes,tags`; hand-authored tags may use `|`; exports use JSON arrays to preserve literal separators in tags. Duplicate addresses fill blank fields and combine tags, preserving existing notes, favorites and hidden state. CSV formula prefixes and vCard line breaks/separators are escaped. vCard import is not currently supported.

Implementation reuses each mailbox's Durable Object SQLite with additive migration 13. Existing mail tables, sending and authentication policies stay intact. An indexing failure does not change an accepted/stored send into a failure; a failed live index rewinds the scan cursor so bounded scans can recover even a reused SQLite rowid. Rolling back the runtime retains the contact tables. Contact data, original mail, personal addresses and production configuration must never enter this public repository.

Candidate checks: local SQLite idempotency, system/owned-address exclusion, metadata/hidden-state preservation, collection control, exact history, historical Trash/Spam scope, revision conflicts and import merging; CSV formula/Unicode/quote cases and vCard line breaks; real local workerd migration/RPC; browser editing, tags, hide/restore, cross-mailbox history and 390px compose initiation. Actual production readback is recorded in the following section, separately from local results.

## Production readback and limits

The production browser retained all 17 existing mailbox options. One representative mailbox discovered two owned external correspondents; history showed 22 current-mailbox links by default and 108 across all mailboxes, without loading errors. Details worked at 390px without horizontal overflow. No mail was sent, order changed or real customer profile edited for acceptance. All 28 local regressions and real local workerd checks passed.

A real local CSV import previewed two rows and preserved existing names and notes. The browser download event was not confirmed; internal download-page inspection was blocked by protocol policy and was not bypassed. Export content has roundtrip/injection tests, not a claimed browser-file comparison. Actual 200%/400% zoom could not be confirmed: shortcuts produced no observable change and native window inspection timed out. The 390px check is not a substitute for actual zoom.

Low-frequency limits: a hand-authored CSV tag beginning with `[` but not valid JSON is rejected; literal apostrophe-prefixed formula-shaped values may be ambiguous with safety prefixes and need preview review. There is no vCard import; previewed CSV import plus both export formats covers this release's portability goal.
