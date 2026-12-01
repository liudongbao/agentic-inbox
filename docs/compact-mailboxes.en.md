# Compact home cards and working mailbox names

[简体中文](compact-mailboxes.zh-CN.md) · Status: live.

The user reported identical-looking identity choices and oversized address cards. Production listing returned R2 keys as names. Earlier local fixtures supplied separate names without exercising that real projection. The preference control worked, but that was insufficient evidence for complete name rendering.

Listing now reads each mailbox's persisted `fromName`, returning only address and name, not forwarding, prompts or other settings. R2 pagination is complete and name reads use at most four parallel requests. Missing names explicitly fall back to complete addresses; names can be set in mailbox Settings. This release does not change persisted names, actual sender headers or existing settings.

Cards use adaptive columns beyond the previous four-column limit, more available width, less top whitespace, padding and spacing. Complete addresses remain readable and wrap rather than becoming ambiguous local parts. Zero-unread cards omit a redundant visible badge while retaining the accessible count. Unread and follow-up indicators, unread-first sorting and color remain. Identity/layout choices persist and the sidebar stays consistent.

The local browser fixture now runs the real listing helper over synthetic R2, with pagination, saved-name and minimal-projection tests. Browser checks covered three distinct modes, reload persistence and sidebar consistency. At 1528px the fixture used five columns and about 230px for 16 cards; 390px had no horizontal overflow. These measured dimensions depend on content and viewport; they do not promise a scroll-free view for unlimited mailboxes or replace actual 200%/400% browser zoom tests.

Follow-up style review: identity, theme, density and reading-pane controls use existing Kumo components with consistent heights/corners and localized labels instead of mixed native menus. A failed individual name read retains the address and explicit warning; other mailboxes remain usable. It is not presented as an unset name. This degraded path was exercised in the browser fixture.

Released 2026-12-01 23:08 Asia/Shanghai, fixed source `4e0c02a5ca9742cfb09fa7192797b4708d2ca988`, independent same-version review PASS. Production identity modes, reload persistence, translation, display settings and 390px help were read back; 17 mailboxes used five columns at 1528px. Production label/rule lists were empty; no real definitions were created or deleted for acceptance. Deployment identifiers and rollback stay private. DNS, sending providers and orders were not changed.
