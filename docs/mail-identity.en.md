# Mailbox identity and complete addresses

[简体中文](mail-identity.zh-CN.md)

Home cards/list and the mailbox sidebar default to complete email addresses. The home Mailbox identity selector and mailbox Display settings share one browser preference: address only, name only, or name plus address. This does not change sender headers. Missing names fall back to an available address; name-only cards retain an address hint.

Correspondent lists are independent: incoming rows identify external senders/participants; Sent and Drafts prioritize recipients. Deduplication uses complete addresses, never a shared local part. Long addresses wrap. Search, cross-mailbox search, follow-up and organization results preserve complete addresses without requiring hover or a detail-page visit.

Seven identity tests and typecheck passed locally, along with three modes, cards/list/sidebar, reload persistence and 320px long-address wrapping. Existing preference events are reused; no database, external synchronization or paid service was added. Contacts remain a separate upcoming feature.

Status: live. Fixed source `1512dd4d5bfbfa1b3978562bef9440a1046a1b4a` was deployed on 2026-12-01 at 21:27 Asia/Shanghai, after an independent read-only review of that source. Production browser checks confirmed address-only defaults, all three identity options, card/list switching, sidebar identity and complete Sent recipient addresses. Display settings retained density and reading-pane choices. Existing mailbox configuration was preserved; no real mail was sent or modified. The 320px wrapping and reload-persistence checks were local browser tests, not production phone acceptance.

Local checks also covered outgoing representatives in Waiting and recipient identity on the dashboard. Organization results include recipient/folder/direction, verified with real local SQLite. Empty draft recipients show an explicit empty state rather than the owned sender.
