# Language, display preferences and contextual help

[简体中文](display-help.zh-CN.md) · Status: live, with local and production browser readback.

## Final product decisions

- Mailbox identity defaults to Address only, with Name only and Name and address options. Names come from mailbox Settings; absent names use the full address, while read failures receive a separate warning. This does not change sender identity.
- Home cards favor compact spacing and automatic columns. Full addresses wrap, zero-unread badges do not take a visible row, and unread/pending work stays prominent. Cards/list remain selectable. Arbitrary mailbox counts cannot all fit one mobile screen.
- Identity, appearance, list density and reading pane use existing Kumo controls. Light/Dark/System theme labels follow the UI language; stored enum values are not displayed directly.
- Language buttons show the destination language's own name: **English** in Chinese UI and **简体中文** in English UI. Hover and accessible names explain the switch. Home, mailbox pages, contacts and all-mailbox search share the button.
- Layout, identity, density, pane, language and appearance are independent browser preferences. Cross-device synchronization is not promised.

## Explaining ambiguous controls

Question-mark buttons support hover/focus help and click-to-open explanations on touch screens. Close or Escape returns to the field. Fields reference persistent descriptions through aria-describedby; help buttons sit outside field labels and do not change selections or save data. Localized text explains effects, rather than repeating names.

Coverage includes identity/theme/density/pane, new-mailbox domain, mail scope, batch action/destination, single-mailbox folder moves, follow-up state, reply templates, rule labels/category, and contact scope/view/tags/sort/ownership/import destination. Explanations distinguish read from resolved, preview from historical changes, contact tags from mail labels, and template insertion from sending.

Critical deletion, sending, scope and uncertain-result constraints remain in visible text or final review; they are never hover-only. Help does not send messages, modify rules or create jobs.

## Verification and boundaries

Local Edge covered both language directions and target-language labels, three identity modes, Chinese theme labels, 390px open/close help, and continued filtering plus described-by associations on native contact selects. Desktop cards were measured at five columns. All 34 existing data/isolation/snapshot tests and TypeScript passed. Release receipts describe exact page coverage.

This batch does not change routing, authentication, providers, DNS, orders or paid services. Narrow viewports are not claimed as physical-device or actual 200%/400% zoom verification. See the fixed release source below; older guides retain their dated evidence.

Released 2026-12-01 23:08 Asia/Shanghai, fixed source `4e0c02a5ca9742cfb09fa7192797b4708d2ca988`, independent same-version review PASS. Production identity modes, reload persistence, translation, display settings and 390px help were read back; 17 mailboxes used five columns at 1528px. Production label/rule lists were empty; no real definitions were created or deleted for acceptance. Deployment identifiers and rollback stay private. DNS, sending providers and orders were not changed.
