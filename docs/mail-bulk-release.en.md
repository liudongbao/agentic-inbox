# Bulk processing release — 2026-12-01

**Released.** Runtime source is fixed at `4f301ef52d44dbcdf37565cbb0ffd08efc8363da`; later documentation commits do not change it. An independent read-only review of that source passed before deployment.

This adds dashboard mailbox selection/message preview and shared message batches in follow-up queues, single/all-mailbox search, label, reminder and rule-match results. Existing folder/conversation batches remain available. See the [usage guide](mail-bulk.en.md).

## Observed results

- The existing 29 mail regressions and six bulk/ZIP tests passed. Typecheck and production build exited with code 0.
- Local real Workerd passed a full 100-result search, stale inbound revision rejection and historical/label/rule snapshots.
- Browser fixtures passed cross-mailbox ID isolation, 4/4 success, 2/4 partial failure and 0/1 stale-conversation rejection, without automatic retries. Dashboard scope reloaded after moving mail.
- Desktop and 390×844 mobile checks covered confirmation, search, keyboard selection, archive, labels, reminders and cancellation. A browser-saved attachment ZIP was extracted and its 13 bytes matched the source.
- Production read-only checks found all 16 mailbox selectors, a two-site preview of 21 messages and a follow-up status preview of 14 messages. Confirmations were canceled; production messages were not batch-modified. The mobile confirmation stayed within the viewport. Refreshing a browser with old cached assets loaded the new fingerprinted resources.
- All 80 runtime source files matched the build checkout. All 38 built JS/CSS assets had content fingerprints. Existing bindings matched before and after release.

No mailbox addresses, DNS records, sending services or billable resources were added. Order workflows, AI/MCP and notification recipients were unchanged. No permanent deletion or bulk sending was performed. Actual 200%/400% browser zoom was not tested and is not reported as passing.

Review findings about inbound races, SQL limits, stale previews, nested checkboxes, cross-mailbox targets and mobile dialog width were fixed before release. Public records use synthetic addresses. Private entry points and site details stay in the operations repository.
