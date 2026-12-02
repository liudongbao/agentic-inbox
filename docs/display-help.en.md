# Display preferences and direct control hints

[简体中文](display-help.zh-CN.md) · 2026-12-02 · First batch live, fixed runtime `71a55bec8c9293bb9401b3b1e87375ec8a1adcc5`.

Mailbox identity defaults to the complete address, with name/both alternatives, address fallback and explicit read-failure warnings. Home keeps compact cards/list and unread-first ordering; identity/theme move into Display settings. Language, contacts and search remain direct. Independent preferences are browser-local and do not change sender identity or promise cross-device sync.

Language buttons show the target language, English/简体中文. Theme labels are localized. Hints appear on the original controls, without adjacent question marks or intercepted clicks. Kumo Button title becomes its Tooltip; native selects use title and Kumo selects inherit title from the field group. Accessible descriptions remain.

Mobile does not rely on hover: labels, sender identity, scope and confirmation text stay visible. Below 48rem, messages read full-page with a direct Reply action. More actions contains reply-all, forward, star/read, move, print, source and permanent deletion. Its portal unmounts on desktop, retaining desktop reading preferences. Attachments and follow-up remain in their own content areas.

Individual permanent deletion differs from recoverable batch Trash, and ordinary-list batch moves execute directly. Hints match existing handlers rather than promising nonexistent confirmations or recovery. Sending, orders and backend deletion behavior are unchanged.

Local checks covered desktop/390px settings, keyboard selection, Escape focus return, reload persistence, full reading, attachments and menu transitions across 390/1100/390. Production readback covered settings, an existing owned test message, responsive menu cleanup and return to list. No production messages were sent/deleted. All 34 regressions, types, build and same-version review passed. Full cross-page visual redesign and dynamic/disabled hints remain follow-up work; viewport checks do not represent all physical devices.

This decision supersedes the adjacent question-mark/click-help design from 2026-12-01. Older dated receipts remain historical evidence.

The second batch is live from `1a1aba3e80b7ab305170fb03c07d395f67b47d35`. Production verified the sign-out entry, same-origin official link, session-scope disclosure and cancel path. An authenticated logout was not triggered. Both languages successfully submitted search at 320px. Reader moves require explicit submission and collapsed batch actions preserve the selection count.
