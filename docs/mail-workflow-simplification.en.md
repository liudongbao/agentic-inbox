# Fewer mail-processing steps — 2026-12-01

Runtime source is fixed at `f505e69e7260dd708d4d66d6898fdf561f55b308`. It is deployed to the existing private Worker with unchanged bindings.

- Selecting mailboxes or changing scope loads messages automatically. Continuous changes are debounced for 250ms and obsolete requests are canceled. Refresh is only for manual retries.
- Adding/removing mailboxes preserves the chosen unread/follow-up scope. The top View mail button is an optional navigation shortcut.
- Read, unread, resolved and archive buttons open final review directly. Other actions remain under More actions.
- Confirmation names the action and refuses a changed scope. Inbound revision and partial-failure safeguards remain in place.

Messages are not selected or processed automatically. Bulk mutations retain one confirmation. Existing direct sending/template insertion stays unchanged; print preview, deletion and order replacement retain necessary review.

Seven bulk/ZIP tests, typecheck and the fixed build passed. Desktop and 390×844 mobile fixtures covered auto-loading, retained scope, direct confirmation/cancel, empty state, rapid switching and both languages. Independent read-only review passed. All 80 runtime source files matched and 38 JS/CSS assets were fingerprinted.

The platform confirmed the active production version. The initial browser login had expired. After the operator restored sign-in, production checks passed automatic loading, retained unread scope across mailbox changes, direct follow-up confirmation for 21 messages in two mailboxes, and mobile dialog width. All confirmations were canceled without mutating production mail. No production messages, sending/order/domain settings or billable services were changed or added.
