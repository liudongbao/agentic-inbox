# Inbox interface redesign: decisions and acceptance

[简体中文](interface-redesign.zh-CN.md) · 2026-12-02 · Status: first batch live; full-interface refinement continues.

The goal is efficient, understandable multi-site email work on desktop and mobile, preserving existing functions and preferences. The latest decision supersedes adjacent question-mark buttons and click-help popovers: explanations belong on the controls themselves.

References: [Apple Mail](https://support.apple.com/en-ke/guide/mail/mlhle2e8ce37/16.0/mac/26), [Gmail quick settings](https://support.google.com/mail/answer/9259769), and [Outlook's simplified ribbon](https://support.microsoft.com/en-us/outlook/use-the-simplified-ribbon). These inform navigation, grouped preferences and frequently used actions, rather than dictate a clone. Avoid unexplained icon-only actions, hiding sender/scope/failure states, shrinking text to fit, and replacing our multi-site overview with a single-account inbox.

Decisions:

- Keep compact cards/list and unread-first sorting. Search and contacts stay directly accessible; identity and theme move into one labeled Display settings dialog. Language switching remains visible.
- Preserve navigation, message list and reader hierarchy with selectable right/below/off reading panes. Prefer common actions, group secondary commands, and show batch commands in context.
- Provide localized native title hints directly on controls and persistent aria-describedby field explanations. No extra question-mark buttons or click interception. Mobile retains clear labels and visible critical confirmation text; native title delay is browser-controlled and touch display is not guaranteed.
- Preserve sending identity, selected scope and confirmations. Submission is not delivery, and unknown is not failure. No provider, DNS, order, authentication or billing changes.
- Keep the existing Kumo design system; avoid new frameworks and external assets.

Implemented candidate: shared SelectHelp loses its adjacent button/popover, original selects receive descriptions, home preferences are grouped, and cards/list receive purpose hints. Additional controls in compose, attachments, CC/BCC, reply/forward, print/export, moves, follow-up, rules/labels, contacts, order lookup and batch confirmation have localized hints without handler changes.

This is not a completed full-interface redesign. Dynamic buttons, editor controls, disabled states and cross-page visual hierarchy still need task-based review. Adding title attributes alone does not establish usability.

All 34 existing regressions and TypeScript passed. Two browser-connection attempts timed out, leaving real hover, menus, keyboard and mobile visuals unverified. Production remains on its previous release; do not upload this candidate before browser acceptance. Build and independent-review results are recorded separately. Narrow viewports do not replace real 200%/400% zoom. Acceptance must verify direct hover targets, no extra help icons, unchanged clicks, preference persistence, list/reader navigation, batch cancellation and failure recovery.

Build passed. Existing Kumo Select does not forward arbitrary Root title props to its trigger, so the field group also provides an inherited native title and accessible description; native selects retain a direct title. Apple guide retrieval returned HTTP 429; only the readable search excerpt informed this draft, not a full Apple interface review.

Behavior review found that existing individual message deletion in the ordinary list/reader permanently removes mail and attachments after confirmation; it is different from recoverable batch Trash actions. Candidate hints explicitly say irreversible. Ordinary-list batch moves execute directly, while the mobile search button expands the input. Hints now match those handlers; this draft does not change their behavior.

## Continued acceptance on 2026-12-02

Browser connection recovered. Local checks covered inherited direct hints, no extra help buttons, keyboard identity selection, Escape returning focus, reload persistence and a 390px settings dialog without horizontal overflow. A real defect was found: Bottom preference still split the mobile list and reader. Narrow screens now read full-page without overwriting desktop preferences. Mobile reading uses labeled Reply and More actions, with explicit secondary actions. Attachments, follow-up, move, print, source and permanent-delete entries remain; no delete/send was performed. Final return-to-list readback is still required; production is unchanged.

Final local checks: return to the visible list works; opening More and switching to 1100px unmounts its portal without hidden focus; switching back to 390px preserves a usable return action. Shared responsive detection uses the same 48rem boundary as Tailwind md. Corrected the misleading ordinary-list batch-move preview hint. Narrow full-reader screenshot and labeled menu passed; production data was not modified. Earlier connection failures describe the previous phase, now resolved. Fixed-source review/build are still required before release.

Latest result: the first batch shipped 2026-12-02 14:03 Asia/Shanghai from `71a55bec8c9293bb9401b3b1e87375ec8a1adcc5`. Production settings, full-page reading of an existing owned test message, More actions, responsive cleanup and return passed. Earlier pending statements are dated phase history; this latest result takes precedence. Remaining full-interface refinement is not claimed complete.

Desktop and mobile share a labeled reading toolbar with direct Reply and Forward, or Send and Edit for drafts. More contains star, read, print, source, filing and permanent deletion. Crossing the breakpoint closes the menu. Regular list batches keep read, unread and archive direct while collapsing secondary actions. Local Edge verified desktop, 390px, keyboard expansion, responsive transitions and deselection.

Home, mail, contacts and cross-mailbox search provide Sign out. The confirmation delegates to the official Cloudflare Access endpoint and explains its team-wide session scope. The mail header disables sign-out while composing. The reader folder selector only chooses a destination; Move submits it.

The second batch is live from `1a1aba3e80b7ab305170fb03c07d395f67b47d35`. Production verified the sign-out entry, same-origin official link, session-scope disclosure and cancel path. An authenticated logout was not triggered. Both languages successfully submitted search at 320px. Reader moves require explicit submission and collapsed batch actions preserve the selection count.
## Management pages

Follow-up, organization, settings, order email, contacts and both search views share a common heading layout. Primary actions have text labels and wrap on narrow screens. Existing lookup and resend confirmation behavior is retained.

Synthetic data in Edge covered desktop keyboard switching for follow-up, the reminders view at 390 px, and contact form return, cross-mailbox search, order bounce lookup, resend cancellation and MCP settings at 320 px. The representative flows showed no horizontal overflow. Actual 200% and 400% browser zoom were excluded by the operator.

Production runs source `ec46f02`. Readback confirmed one heading and three 44-pixel status actions in follow-up, the 390 px order lookup layout and MCP settings. Production checks were read-only. Resend cancellation used the local synthetic order fixture.
