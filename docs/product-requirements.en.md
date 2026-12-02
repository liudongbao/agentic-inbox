# Agentic Inbox fork: product requirements and delivery register

[简体中文](product-requirements.zh-CN.md) · English

Updated 2026-12-02, Asia/Shanghai. This is the shared requirements and product-decision entry point. Release receipts remain the evidence for each delivery. Production domains, accounts, entry points, DNS, orders and deployment identifiers stay in the private operations repository.

## 1. Purpose and decisions

Help one operator manage customer service, submissions, order delivery and operational mail across multiple sites. The operator must see work needing attention, identify the correct site and customer, find the complete conversation history, and reply or replace a delivery without duplicate work.

The user's latest direction is outcome-based: choose suitable implementation details instead of copying every verbal suggestion. Learn from established mail products without cloning their full scope. Ship bounded batches, preserve mobile usability and existing cost/security limits, verify results, and keep code and bilingual documentation on GitHub.

Status meanings: **Live** has implementation and release evidence; **Partial** has remaining integration or real-world acceptance gaps; **Isolated** is not production-enabled; **Planned** is not yet usable; **Out of scope** names an explicit tradeoff. Reused functionality is listed as existing work, not a new delivery.

Current runtime source is `ec46f0244e29c0c2fc2b88db123de84d4b0d99ec`. Documentation-only commits preserve that runtime. Older guides describe dated snapshots.

## 2. Requirements and current status

| ID | Outcome / requirement | Status and boundary | Evidence / entry |
| --- | --- | --- | --- |
| INF-01 | One independent dashboard for multiple site mailboxes | Live; one Worker can host multiple approved mailboxes | [README](../README.md), [operations](operations.en.md) |
| INF-02 | Private entry and designated operator only | Live; Access plus server-side identity validation; previews disabled; actual identities remain private | README and authentication implementation |
| INF-03 | Email migration does not require moving websites to a new engine | Constraint; sites already hosted by an engine publish page changes through that engine | [multi-site integration](multi-site-integration.en.md) |
| INF-04 | Inventory members, aliases, all owned addresses and sender dependencies; migrate and roll back per site | Current inventory read back on 2026-12-02: 13 domains and 17 exact routes, including the receive-only alias; site-specific transmission and legacy dependencies recorded separately | Private inventory; [lessons](hosted-replacement-lessons.en.md) |
| INF-05 | No added charges or unrelated account/credential/billing changes | Ongoing constraint; existing resources and allowances only | Operations |
| INF-06 | Resolve vulnerable dependencies and React Router conflicts; fix accepted version | Historical fixes implemented and locked; an earlier clean audit is not a perpetual security guarantee | README, [pilot](pilot-notes.md) |
| MAIL-01 | Receive, compose, reply, Bcc and forward | Live; submission acceptance differs from final delivery | Pilot, Worker routes |
| MAIL-02 | Refusal is not Sent; partial or uncertain outcomes must not trigger blind retries | Live handling; final activity/events must be checked; uncertain outcomes need human review | Pilot, lessons |
| MAIL-03 | Original-thread replies and correct provider Message-ID/reference handling | Live with external receipt evidence; older headers are not fabricated | Pilot |
| MAIL-04 | Upload attachments in compose/reply, preserve forwarded and draft attachments | Live | README, pilot |
| MAIL-05 | TXT/PDF/Word/Excel downloaded bytes match originals | Fixed and externally checked; simulated, downloaded and byte-comparison evidence stay distinct | Pilot |
| MAIL-06 | Visible sender identity, signatures and reusable text templates | Live; inserted drafts are reviewed by a person before sending | Operations, settings |
| MAIL-07 | Inbox, Sent, Drafts, Archive, Trash and custom folders | Existing; a Spam folder is not a complete spam or malware scanner | Sidebar and folder lists |
| AUTO-01 | Notify only the operator's private Feishu chat | Configured and tested across mailboxes; default alerts exclude body/attachments | Integration, pilot |
| AUTO-02 | Off-hours acknowledgement; Mon–Fri 09:00–18:00 Asia/Shanghai; once per sender/day | Live per-mailbox policies, with automatic-message/loop protections; not enabled for every system mailbox | Integration, operations |
| AUTO-03 | Forward everything to the operator's personal mailbox | Later removed as a prerequisite; first site keeps forwarding off; web inbox is primary | Pilot, latest user decision |
| AUTO-04 | Put submission review and program notifications in the web inbox | Existing integrations; each caller needs configuration independent of MX | Integration, operations |
| AI-01 | AI drafts within the original thread, with human sending approval | Enablement candidate with on-demand drafting and a shared daily limit. Production activation pending. | AI/MCP pilot section |
| AI-02 | MCP inbox reading and original-thread draft storage for configured mailboxes, with human sending | In production. Verified an operator-authorized live inbox read and original-thread draft, plus mailbox switching and rejection of the previous code. | Pilot and scoped MCP tests |
| UI-01 | Unread-first colored mailbox overview | Live responsive cards/list with all mailbox entries; large sets and phones may scroll vertically | README, home |
| UI-02 | Selectable Chinese/English including hidden labels and empty states | Live and repeatedly completed; original mail, custom names and search syntax are preserved | [locale receipt](locale-completion-2026-11-30.en.md) |
| UI-03 | Chinese Access login guidance | Live bilingual free-plan guidance, not a full translation of native OTP controls | Operations, Access section |
| UI-04 | Card/list, comfortable/compact, right/below/off reader, appearance switches | Live persistent independent preferences; no claim of cross-device synchronization | README, operations |
| UI-05 | Usable mobile reading, writing, search, follow-up and confirmation | Narrow-browser task checks completed; not physical-device coverage for all phones | Release receipts |
| UI-06 | Automatic loading and fewer unnecessary steps | Live; selection/scope loads automatically, common actions open final review directly | [workflow](mail-workflow-simplification.en.md) |
| UI-07 | Expanded advanced controls do not distort the main toolbar | Live separate full-width panel, stacked mobile fields, shared across relevant views | [all-mail receipt](mail-all-mail-layout-release.en.md) |
| UI-08 | Background checkboxes never cover a dialog | Fixed using page stacking isolation; production 132-message confirmation opened and cancelled | [modal receipt](mail-modal-stacking-release.en.md) |
| UI-09 | Choose address/name/both; default to the complete address | Live; home cards/list and sidebar share a browser preference; missing names fall back to complete addresses | [Guide and acceptance](mail-identity.en.md) |
| UI-10 | Identify correspondents by complete addresses throughout mail lists | Live; incoming senders and outgoing/draft recipients, including search, follow-up, organization and batch previews | [Guide and acceptance](mail-identity.en.md) |
| UI-11 | Explain ambiguous dropdowns and controls | Live; direct control hints without extra help buttons; visible mobile labels and critical constraints | [Final interaction decisions](display-help.en.md) |
| UI-12 | Target-language switch labels, localized themes and consistent controls | Live; both language directions and desktop/narrow production readback passed | [Final interaction decisions](display-help.en.md) |
| FIND-01 | Current/all-mailbox search, sender/date/attachment filters | Live; cross-mailbox results use bounded previews with full-result links and explicit failures | Search views |
| FOLLOW-01 | Needs reply / waiting / resolved with overview counts | Home cards and list use a muted amber count and rank pending-only mailboxes behind unread. The mailbox sidebar shows the same pending total and hides it at zero; reading does not resolve follow-up. | Support view, operations |
| ORG-01 | Mailbox-scoped labels, sender-domain/subject rules and business/personal classification | Live; custom labels and rules do not cross mailbox boundaries | Organization, pilot |
| ORG-02 | Read-only historical rule previews | Live; enabled rules apply to future arrivals, preview does not edit history | Organization |
| ORG-03 | Snooze, cancel snooze and release on new inbound | Live, with clear single-message fallback and timezone | Operations |
| BULK-01 | Read/unread, archive, Trash, move, star and follow-up in bulk | Live; folder views operate on scoped conversations, generic views on exact messages; no permanent account deletion or automatic sending | [bulk guide](mail-bulk.en.md) |
| BULK-02 | Multiple mailboxes plus support/search/label/reminder/rule-result batches | Live; compound identifiers, scope resets, retained failures, no implicit retries | Bulk guide |
| BULK-03 | All mail covers every folder type | Live; 200-message bound and complete-load guard; generic moves skip editable drafts | All-mail receipt |
| BULK-04 | Attachment ZIP and standard .eml export | Live; mailbox/message directories and 32 MiB bound; reconstructed MIME is not an original signed raw message | Bulk guide, pilot |
| BULK-05 | Print preview, single and bulk forwarding with optional removal | Live. Review up to ten messages across mailboxes, including attachments. Originals can move to Trash after the Sent copy is recorded. | [Bulk guide](mail-bulk.en.md) |
| BULK-06 | Batch management wherever multiple items share an action | Main mail results and contact lists covered; bulk rule/label definitions and templates are live; future management lists are not implicitly covered | Code audit / future batches |
| ORDER-01 | Replace old-provider delivery, download links, ZIP replacement and operational notifications | Three connected order Workers confirmed on Cloudflare; the private inventory records site-specific coverage, platform-issued receipts and retained rollback settings | Integration, lessons |
| ORDER-02 | Distinguish submitted/delivered/bounced/unknown and show replacement history | Unified projection is live. The private receipts distinguish mapped status, genuine delivered events, Gmail receipt and controlled tests with synthetic payment prerequisites | Order view, integration |
| ORDER-03 | Duplicate guards, preserved uncertainty and current order/file authorization checks | Backend safeguards implemented. Hosted no-charge tests confirmed replacement receipt and duplicate rejection for two adapters; further acceptance is per business application | Lessons, business receipts |
| CONTACT-01 | Save correspondents, tags, first/last contact and complete history | Live; mailbox-scoped profiles and exact-address history, with all-mailbox viewing; download/actual-zoom limits are recorded | [Address book](contacts.en.md) |
| OPEN-01 | Public fork, provenance, fixes and bilingual usage/deployment lessons | Established; production domains/accounts/secrets excluded; old immutable links cannot be guaranteed erased | README, operations |
| OPEN-02 | Contribute reliable upstream patches without directly editing upstream | [PR #93](https://github.com/cloudflare/agentic-inbox/pull/93) already open, checked 2026-12-01; future patches need overlap checks and independent validation | Section 7 |
| DOC-01 | One comprehensive requirements/status/product document, maintained on GitHub | This document and its Chinese version fill that gap; linked from README and guides | This document |

Status reflects current code and archived evidence. This audit did not repeat every site's external sending or valid-order replacement acceptance, so those results remain partial rather than invented.

## 3. Later decisions supersede early execution limits

Early holds on production mail/MX were staged acceptance limits. Later authorization covers per-site migration of used domain addresses and transactional mail, with dependency checks, rollback and no added charges; this does not enable arbitrary catch-all addresses. Personal-mail forwarding became optional/off in favor of the web inbox. A specifically authorized temporary test subdomain does not authorize routine new addresses; cleanup status stays in private receipts. Controlled no-charge test orders are allowed, but absent real delivery evidence remains absent. Legacy account-wide settings, shared credentials and billing must not be casually disabled. Existing direct-execution authority does not bypass actual platform authentication, CAPTCHA, payment or access boundaries.

## 4. Original three delivery batches

1. Customer-service efficiency: search, follow-up, templates, sender identity and overview counts map to FIND-01, FOLLOW-01, MAIL-06 and UI-01. Available.
2. Sending and delivery: signatures, attachments, submission state and replacement tracking map to MAIL-02..06 and ORDER-01..03. Webmail is available; business integration and real replacements remain site-specific.
3. Organization and portability: snooze, labels/rules, read-only previews and .eml map to ORG-01..03 and BULK-04. Available. A new address book is separate from the existing message-label page.

## 5. Live: understandable identities

Default to complete email addresses. Offer address only, name only or name plus address. Keep language/layout independent. Owned mailbox identity and external correspondent identity have different roles and may be configured independently, so compacting home cards need not hide customer addresses.

Use configured mailbox names with an address fallback, without changing actual outgoing headers. Sent/Drafts prioritize recipients and incoming lists senders. Deduplicate by complete address, never by a shared local part such as contact. Do not invent names. Reuse the presentation across search, follow-up and organization results. Correspondent lists show complete addresses by default and wrap long addresses on narrow screens; do not reduce them to a local part or require opening details to identify the person. The owned-mailbox name-only preference does not change this default. Any optional correspondent display preference must be separate and explicit. Accessible labels/details also retain complete addresses; mobile must not depend on hover.

Acceptance targets and scope: same-name cross-domain addresses, multiple recipients, old mail, preference persistence, both languages, 320/390px, keyboard access, modal stacking and retained selection. **Live.** See the [identity guide and acceptance](mail-identity.en.md) for actual local and production checks; the target list does not imply every item was checked in production.

## 6. Address book: live capabilities and product decisions

The objective is customer context and retrieval, using a lightweight contact layer over existing stored mail. No new paid service, external synchronization or separate CRM is required.

| Official reference | Product decision | Boundary |
| --- | --- | --- |
| [Google interaction-based contacts](https://support.google.com/contacts/answer/7345608) separates manually saved contacts and automatically saved Other contacts, with suggestion controls | Collect recent correspondents into a reviewable list; allow confirm, favorite and hide; collection can be disabled | An unsolicited sender is not automatically a verified customer; no Google account contact import |
| [Google contact groups/labels](https://support.google.com/contacts/answer/30970) organizes contacts | Contact labels, notes, favorites and site filters, separate from message labels | Internal groups do not create subscriptions or distribution lists |
| [Outlook People](https://support.microsoft.com/en-us/outlook/using-contacts-people-in-outlook-on-the-web) manages contacts, categories and lists | Address cards open history or compose; address-book search and bulk organization | No claim to reproduce all Outlook features or enterprise directory access |
| [Gmail search operators](https://support.google.com/mail/answer/7190) include from/to | One action finds both incoming and outgoing history, with site/date/attachment filters | Not subject-only grouping or an incorrect AND between from and to |

These are references. The following rules are our design choices, not claims that Google or Microsoft use the same implementation.

| ID | Proposed behavior | Minimum acceptance |
| --- | --- | --- |
| C-01 | Learn from valid inbound and submitted outgoing mail; incrementally backfill history and update idempotently | Old mail discoverable; reprocessing does not duplicate contacts/counts; drafts and clear refusals are not completed interactions; uncertainty separate |
| C-02 | Normalize complete addresses; optionally confirm multiple addresses as one customer | Same-name/different-domain contacts stay separate; do not strip dots/plus suffixes or merge all company staff |
| C-03 | First/last interaction, latest inbound/outbound, counts and associated sites | Preserve source timestamps versus import time; unknown stays unknown; submission is not delivery |
| C-04 | Complete contact timeline, current mailbox by default with explicit all-site view | No unrelated same-subject mail; include Sent/Archive; explicit Trash/Spam scope; open original messages |
| C-05 | Editable name/company/notes/favorites/tags and optional existing domain-rule suggestions | Preserve manual notes; domain classification is not verified identity; contact tags do not relabel old messages |
| C-06 | Bulk tagging, favorite, hide/restore and export; query/sort/filter | Selected records only; partial failures visible; deleting a contact does not delete mail; backfill does not instantly resurrect hidden contacts |
| C-07 | Recipient autocomplete and compose from the contact card | Full address visible before confirmation; keep the chosen sender mailbox, disambiguate multiple sites; no automatic/group sending |
| C-08 | Collection switch, system/bounce/spam exclusions, manual entry and portable data | Do not scrape arbitrary addresses from bodies or collect owned addresses as customers; no external contact sync; existing authentication applies |
| C-09 | CSV/vCard export, followed by previewed imports and duplicate resolution | CSV preview import and CSV/vCard export are live; vCard import is not provided, with export/roundtrip limits in the guide |

Implementation sequence used: C-01..05 for customer records/history; C-06..08 for efficient organization and compose; C-09 for portability. Incremental loading avoids manual collection per mailbox. Global views only aggregate approved mailboxes; original site context remains attached and writes execute in the owning mailbox. Contact data/history must never enter public GitHub.

**Core address-book capabilities are live.** Migration 13 adds per-mailbox tables and retains runtime rollback. Actual checks and unverified boundaries are in the address-book guide; reused search/labels are not new work.

## 7. Upstream contribution route

Maintain existing [PR #93](https://github.com/cloudflare/agentic-inbox/pull/93) for provider submission state and threading after checking its exact branch. Do not submit the entire customized main branch. Attachment decoding already has another contributor's [PR #79](https://github.com/cloudflare/agentic-inbox/pull/79); envelope routing, reference matching and dependency updates also have related proposals, so check overlap first.

Prioritize independent compose/reply attachment uploads and forward preservation, missing-message move false-success fixes, and mobile/modal defects reproducible in upstream. Extract each against current upstream main, preserve upstream AI/MCP, reproduce failure, verify the fix/build and submit a small PR with sanitized evidence. Large localization, cross-mailbox batching or contacts features should first discuss scope in an Issue. Private Feishu/operator/order configuration remains in the customized fork. A PR is a proposal; only upstream maintainers decide whether to merge it.

## 8. Delivery and documentation acceptance

Update the affected IDs, fixed source and receipt links after each batch; maintain both languages. Distinguish automated tests, visual browser checks, production readback, external receipt and order outcomes. Preserve cost/authentication/shared-credential boundaries. Use same-version independent review and retain bindings/data/rollback points.

The initial register documented the product scope. Later identity, contact and MCP releases are reflected in the current status table. Remaining bulk-management and site-specific evidence gaps stay explicit.

Address-book implementation status: C-01..08 core capabilities and C-09 CSV preview import / CSV-vCard export are live. Exact-domain suggested contact tags are not automatically added; existing mail classification and manual contact tags remain available. vCard import is not provided; CSV covers import for this release. See the [address-book guide](contacts.en.md) for actual checks and limits.

## Latest confirmed implementation archive (2026-12-01)

See [compact cards and real names](compact-mailboxes.en.md), [definition batch management and concurrency guards](definition-bulk.en.md), and [language, defaults, contextual help and mobile behavior](display-help.en.md). These record implementation decisions; release receipts determine live status. Each subsequent batch must update this register, relevant bilingual guides and its code/acceptance version. Public records are redacted; deployment configuration stays private. BULK-06 definition-management work is now released.

Released 2026-12-01 23:08 Asia/Shanghai from fixed source `4e0c02a5ca9742cfb09fa7192797b4708d2ca988`, with independent review PASS, 34 regressions and build passing. Production readback covered 17 mailboxes, identity modes, translations, display settings and 390px help. Production label/rule lists were empty; none were created/deleted for acceptance. Mutation fault paths were tested with synthetic data.

## 2026-12-02: revised contextual help and interface direction

The user replaces adjacent help buttons with direct control hints, and requests independent, verified design judgment informed by established email products. See [design and acceptance](interface-redesign.en.md). This supersedes the future direction of UI-11/12; that statement describes the initial phase; the current release result follows below.

The first redesign batch went live on 2026-12-02 with direct hints and mobile reader fixes. A later release aligned headings and primary touch controls across the management pages. See [current display/help](display-help.en.md) and [design/phased acceptance](interface-redesign.en.md).

The second batch is live from `1a1aba3e80b7ab305170fb03c07d395f67b47d35`. Production verified the sign-out entry, same-origin official link, session-scope disclosure and cancel path. An authenticated logout was not triggered. Both languages successfully submitted search at 320px. Reader moves require explicit submission and collapsed batch actions preserve the selection count.
