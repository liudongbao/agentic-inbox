# Language, display preferences and contextual help

[简体中文](display-help.zh-CN.md) · Status: implemented and locally browser-tested; same-version review and production release pending.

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

This batch does not change routing, authentication, providers, DNS, orders or paid services. Narrow viewports are not claimed as physical-device or actual 200%/400% zoom verification. Until released, production can still display the old UI.
