# Remaining mail features implementation plan

Goal: finish the user-approved product register without claiming planned features are live.
Architecture: reuse mailbox-scoped Durable Objects, existing UI preferences, compose/reply services and operation guards. Keep mail state and contact metadata separate. No new providers or paid resources.
Tech stack: TypeScript, React Router, Kumo, SQLite Durable Objects, Cloudflare Workers.

- [ ] UI-09/10: add mailbox identity preference to mail-display; home/header control, shared mailbox identity, full correspondent addresses across mail lists. Correct Sent/Draft recipient selection. Tests cover quoted names, full-address dedup and same-prefix domains. Browser cards/list/sidebar and long-address wrapping on 320/390px.
- [ ] CONTACT-01/C-01..09: mailbox-scoped contacts and metadata, idempotent historical discovery, incoming/outgoing history, contact tags/notes/favorites/hide, query/filter/bulk/export/import preview and recipient autocomplete; reuse existing mail reading and compose. Exclude drafts/refusals/body scraping/owned/system/spam addresses. Verify real SQLite and browser with synthetic data before production.
- [ ] BULK-05/06: previewed bulk forwards with per-item result and no unsafe retry; bulk management for labels/rules/templates using existing per-mailbox API constraints and scoped selection. No bulk send without informed human confirmation.
- [ ] INF/ORDER partials: audit current private per-site records and actual adapters, complete controlled no-charge external acceptance where evidence is missing; preserve real order authority and rollback.
- [ ] OPEN-02: maintain existing upstream PR93; verify fresh upstream and overlapping proposals; extract at least independent reliable fixes into small upstream-based PRs with exact tests. Never submit private configuration or the entire custom branch.
- [ ] Each release: same-source typecheck/build/browser/review, exact deployment/binding guard, production readback, bilingual guides/register/receipt, GitHub sync. AI/MCP production remains disabled unless separately permitted by applicable access rules.

User approved the product document and direct execution, so no extra design approval is needed. Original frontend design skills were removed by the installed plugin update; preserve Kumo identity and perform targeted browser checks instead of claiming those missing skills executed.

Identity local evidence: four pure identity tests pass (the feature module initially absent); typecheck0. Cards/list address/name/both and reload persistence checked; sidebar follows choice through Display settings. Sent recipient shown as complete long address, wraps at320px. Existing modal stacking isolation retained. No sends or routing changes.

2026-12-01 updated user rules: actual site-editor and website-audit skills were read and applied to the in-flight identity batch; prior missing-skill note describes earlier state only. Targeted pre/post audit: identity must be readable before opening a message, long addresses wrap at320/390px, owned mailbox naming stays separate from correspondents, labeled native selectors and existing focus/stacking remain. No SEO/sitemap/Analytics configuration changes apply to the private app. Independent review found missing outgoing identity in support/organization and dashboard preview; corrected projections/shared helper and empty draft recipient state, with real local SQLite coverage. Six identity tests now cover moved sent and mailbox-name fallback.
