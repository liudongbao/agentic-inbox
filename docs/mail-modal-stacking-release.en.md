# Dialog stacking fix receipt

[简体中文](mail-modal-stacking-release.zh-CN.md)

2026-12-01. Deployed and verified read-only in production. Runtime source: `910ed62122f47ad38e36b3c54bd2afb0812808a9`.

Selected background mailbox checkboxes painted over the bulk confirmation text. The preceding layout checks did not cover every background mailbox being selected and overlapping the dialog. This batch adds that case rather than treating the earlier PASS as evidence against the reported defect.

Absolute checkbox labels had z-index 10; the existing Kumo portal dialog/backdrop did not establish a higher priority. Without a page stacking context, those controls escaped above the overlay. Adding CSS isolation to the existing home/mailbox root elements confines cards, headers, sidebars and reader menus to their page. Dialogs stay portaled outside, with existing focus and action behavior. No escalating global z-index, dependency or mail API change was introduced.

Local cards/list, 16 selected synthetic mailboxes, desktop and 390px confirmation cancellation, compose opening/closing and the individual label/reminder dialog passed. Background controls are now subdued behind the backdrop and dialog text stays clear. Cancellation retains selection. Typecheck and same-source independent review passed.

Production selected all existing mailboxes and All mail, then opened the 132-message Mark unread confirmation. The screenshot showed no checkbox bleed; DOM inspection confirmed page isolation and an external portal. The confirmation was cancelled; no production bulk mutation was executed. The temporary acceptance tab was closed. Bindings/data, authentication, DNS, sending, orders, notifications and billing were preserved.
