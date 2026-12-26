# Recovery audit

## 22 December 2026 — next MySQL candidate verification

This candidate is local and unreleased. The live Hostinger commit remains `5d9719abe63cacb087275a88881b8d1b14c0563d`. The table records verified subsets, with remaining scope stated explicitly.

| Phase | Classification | Current evidence and remaining scope |
| --- | --- | --- |
| 1 Authentication | Partially implemented | MariaDB admin/reviewer login, session rotation and role denial tested. MySQL MFA and hosted authenticated acceptance pending. |
| 2 Contacts and consent | Partially implemented | CRUD, import, opt-out, form capture and region denial tested. Full consent provenance pending. |
| 3 Campaign dispatch | Blocked by external dependency | Durable test queue and independent approval tested. Provider credentials and live acceptance pending. |
| 4 Reporting and unsubscribe | Partially implemented | Aggregate reports, signed test events and unsubscribe POST tested. Live delivery evidence pending. |
| 5 Enterprise access | Partially implemented | Global roles and regional CRM boundaries tested. Scoped global campaign review remains unavailable. |
| 6 Advanced contacts | Partially implemented | Import, scores, assignment and region checks tested. Broader contact lifecycle pending. |
| 7 Segmentation | Partially implemented | Simple MySQL segments and PostgreSQL nested rules tested. MySQL nested parity pending. |
| 8 Email studio | Partially implemented | Block editor, templates and previews tested in Chrome. Full wizard and asset embedding pending. |
| 9 Scheduling and experiments | Partially implemented | Versioned approvals, planned dates, test queue and A/B assignment tested. Live experiment evaluation pending. |
| 10 Deliverability | Blocked by external dependency | Signed test bounce/complaint handling and suppression implemented. Provider callbacks need onboarding. |
| 11 Analytics | Partially implemented | Persisted dashboard and form attribution tested. Live delivery attribution pending. |
| 12 Automation runtime | Partially implemented | MariaDB enrollment, branching, delays, restart, retries and deduplication tested. External actions and load acceptance pending. |
| 13 Visual workflows | Partially implemented | Canvas, version pinning, pause/resume and manual retry implemented. Advanced triggers and configurable exit rules pending. |
| 14 CRM | Partially implemented | Pipeline, linked follow-ups, scoring and regional access tested. Broader sales lifecycle pending. |
| 15 Business modules | Partially implemented | Product/account links and territories implemented. Launch planning and hierarchy pending. |
| 16 Approvals and materials | Partially implemented | Independent campaign and private asset review tested. Regulatory workflows and malware scanning pending. |
| 17 Forms and landing pages | Partially implemented | Draft/publish, public submission and attribution tested. Advanced form builder pending. |
| 18 SMS | Blocked by external dependency | Consent, approved template and test adapter queue tested. Provider onboarding pending. |
| 19 WhatsApp | Blocked by external dependency | Consent and test template queue tested. Business account and approved templates pending. |
| 20 Transactional and push | Partially implemented | Independent transactional test queue tested. Live routing and device enrollment pending. |
| 21 AI content | Blocked by external dependency | Aggregate test adapter and HTTPS contract tested. Approved model access and evaluation pending. |
| 22 AI intelligence | Blocked by external dependency | Aggregate test summary tested. Model quality and privacy acceptance pending. |
| 23 Enterprise connectors | Partially implemented | Existing offline product import tests pass. Live ERP, HRMS and MD Cell reconciliation pending. |
| 24 Executive BI | Partially implemented | Region, sales and form attribution aggregates tested. Advanced exports and attribution pending. |
| 25 SaaS administration | Partially implemented | Organization status enforcement, reporting keys and revocation tested. Billing integration pending. |
| 26 Production hardening | Partially implemented | Local build, browser and MariaDB restart tests pass. Hosted authentication, load, restore and security acceptance pending. |

See `MYSQL_RELEASE_CANDIDATE.md` for deployment and rollback. Historical matrices below describe earlier checkpoints.

## 22 December 2026 — hosted baseline and next local candidate

Hostinger reports completed deployment `5d9719abe63cacb087275a88881b8d1b14c0563d` on main. This is the limited MySQL demonstration, not the complete PostgreSQL release candidate. Public HTTP fetch returned 200, readiness 204, and unauthenticated private records 401. Chrome rendered the public workspace at 360, 390, 414, 768, 1024 and 1440 px with no page overflow or page errors. Its initial browser-check response was 403 before the application rendered. Hosted authenticated workflows were not tested because an authorized session was unavailable. No hosting settings or deployment were changed.

The next candidate remains local. It adds persisted synthetic regional data, date-filtered dashboard aggregates, template blocks, previews, demo review and recipient snapshots, suppression, A/B assignment, a visual workflow canvas, simulations, version history, pause/resume, CRM scoring and linked follow-ups. It does not dispatch messages or execute workflow actions in MySQL mode.

### Requirement verification matrix

Classifications describe the next local candidate. Verification of a subset does not imply full phase acceptance. The PostgreSQL implementation has separate local regression coverage.

| Phase | Classification | Evidence or remaining work |
| --- | --- | --- |
| 1 Authentication | Partially implemented | Local login and session checks pass; hosted authenticated acceptance pending. |
| 2 Contacts and consent | Partially implemented | CRUD, CSV, opt-out suppression tested; broader consent provenance remains. |
| 3 Campaign dispatch | Blocked by external dependency | Local pilot regression passes; provider onboarding and live verification pending. |
| 4 Reporting and unsubscribe | Partially implemented | Record aggregates and local unsubscribe tests pass; public provider flow pending. |
| 5 Enterprise access | Partially implemented | PostgreSQL role and territory checks pass; MySQL demo has one admin role. |
| 6 Advanced contacts | Partially implemented | Local import and scoring fields available; broader lifecycle pending. |
| 7 Segmentation | Partially implemented | Local nested PostgreSQL and simple MySQL rules tested. |
| 8 Email studio | Partially implemented | MySQL blocks, templates and previews tested; asset storage and full wizard pending. |
| 9 Scheduling and experiments | Partially implemented | Planned dates and deterministic A/B snapshot assignment; no MySQL dispatch scheduler. |
| 10 Deliverability | Blocked by external dependency | Local suppression and pilot feedback tested; vendor callbacks and reputation pending. |
| 11 Analytics | Partially implemented | Persisted record aggregates tested; delivery attribution requires verified events. |
| 12 Automation runtime | Partially implemented | PostgreSQL runtime tests pass; MySQL supports simulation only, no action execution or retries. |
| 13 Visual workflows | Partially implemented | Connected canvas, validation, branching, versions and simulation tested; enrollment and exit rules pending. |
| 14 CRM | Partially implemented | Pipeline, linked follow-ups and conversion aggregates available; broader sales management pending. |
| 15 Business modules | Partially implemented | Product, account and territory records available; launch planning and hierarchy pending. |
| 16 Approvals and materials | Partially implemented | Demo review and snapshots tested; independent reviewers and regulatory material lifecycle pending. |
| 17 Forms and landing pages | Partially implemented | PostgreSQL local enquiry tests pass; MySQL parity and hosted acceptance pending. |
| 18 SMS | Blocked by external dependency | Local gateway contracts tested; provider sandbox acceptance pending. |
| 19 WhatsApp | Blocked by external dependency | Local template contracts tested; provider registration pending. |
| 20 Transactional and push | Partially implemented | Local channel contracts exist; device enrollment and live routing pending. |
| 21 AI content | Blocked by external dependency | Local adapter tests pass; approved provider and evaluation pending. |
| 22 AI intelligence | Blocked by external dependency | Local aggregate contract tested; quality evaluation and provider approval pending. |
| 23 Enterprise connectors | Partially implemented | Offline product import tested; live ERP, HRMS and MD Cell reconciliation pending. |
| 24 Executive BI | Partially implemented | Date, territory and sales aggregates tested; attribution and advanced exports pending. |
| 25 SaaS administration | Partially implemented | Local provisioning tests pass; subscription controls and MySQL administration pending. |
| 26 Production hardening | Partially implemented | Local build, regression and browser tests pass; hosted authenticated, load and restore acceptance pending. |

The repository's `dist/index.html` was built from `demo/index.html`, a standalone static presentation. It cannot authenticate or call the application API. The full application uses root `index.html`, `ui.tsx`, `workspace.tsx`, `server.ts`, SQL migrations and a persistent database. The live URL could not be independently retrieved by the web tool. The actual hosting configuration remains unverified.

The separate `staging-build` output is built from the application entry point. Keep the existing live deployment untouched. A static upload cannot run the backend.

## Phase verification

Status reflects local source inspection and existing test evidence. Full acceptance is outstanding.

| Phase | Evidence and remaining work |
| --- | --- |
| 1 Authentication | Login, recovery and MFA implemented. Hosting verification pending. |
| 2 Contacts and consent | CRUD, import, export and opt-in implemented. |
| 3 Dispatch | Outbox and pilot transport implemented. Live provider verification pending. |
| 4 Reporting and unsubscribe | Reports and unsubscribe implemented. Public delivery verification pending. |
| 5 Enterprise access | Roles and single-territory audience scope implemented. Broader record permissions pending. |
| 6 Advanced contacts | Lists, tags and merge provenance implemented. |
| 7 Segmentation | Nested rules and directory links implemented. |
| 8 Email studio | Block editor and preview implemented. Full campaign wizard pending. |
| 9 Scheduling and experiments | Scheduled pilot and subject variants implemented. |
| 10 Deliverability | Feedback processing and budgets implemented. Provider onboarding pending. |
| 11 Analytics | Recorded outcomes and exports implemented. Attribution pending. |
| 12 Automation runtime | Durable conditional runs implemented. |
| 13 Visual workflows | Step editor and versions implemented. Freeform canvas pending. |
| 14 CRM | Pipeline and opportunity stages implemented. Full sales Kanban experience pending. |
| 15 Business modules | Product and territory directory implemented. Distributor and institution records pending. |
| 16 Approvals and materials | Campaign review stages implemented. Asset library pending. |
| 17 Forms and landing pages | Block content and questions in source. Full staging verification pending. |
| 18 SMS | Consent and gateway contracts implemented. Provider verification pending. |
| 19 WhatsApp | Template requests implemented. Provider verification pending. |
| 20 Transactional and push | Request foundation implemented. Device enrollment and routing pending. |
| 21 AI content | Configurable draft generation implemented. Evaluation pending. |
| 22 AI intelligence | Aggregate analysis contract implemented. Quality evaluation pending. |
| 23 Enterprise integrations | Offline product import implemented. HRMS and MD Cell contracts pending. |
| 24 Executive BI | Recorded pipeline and channel aggregates implemented. Advanced filters pending. |
| 25 SaaS administration | Operator provisioning implemented. Subscription management pending. |
| 26 Production hardening | Local migration, restore and readiness checks exist. Hosting, load and operational acceptance pending. |

## Accelerated milestones

1. Separate application staging from the static demo and verify startup.
2. Refine navigation, responsive layout and dashboard hierarchy.
3. Verify contact CRUD, import, export and segment workflows.
4. Complete campaign wizard and visual editing.
5. Complete canvas interactions and workflow diagnostics.
6. Complete CRM board and sales lifecycle.
7. Add distributor and institution management.
8. Complete calendar, notifications, approvals and BI filters.
9. Validate communication, AI and enterprise connectors with approved sandboxes.
10. Run browser, persistence, access and deployment acceptance checks.

The original 26 phases remain in scope. These milestones organize delivery and do not establish completion.
# Staging verification update

The application staging build now includes grouped icon navigation, a collapsible sidebar, dashboard activity and eligibility chart, a three-step campaign wizard with live preview, a visual workflow sequence, draggable CRM cards, business account records and a calendar. Migration 23 adds business accounts and calendar events.

Chrome verified contact creation and import, segment creation, campaign preview and review submission, workflow creation, opportunity creation and stage movement. Desktop screenshots and a tablet overview are saved in verification-screenshots. The staging dataset contains synthetic records and no provider results. The workflow sequence remains a sequential editor with conditional branches, and the full freeform canvas remains outstanding.

The application regression suite passed against staging assets before the final visual changes. The final build passed TypeScript, Vite and the isolated staging browser checks. Full production acceptance, provider verification, freeform workflow design, advanced reporting, asset library and subscription management remain open.

## Current verification classification

| Phase | Classification | Evidence and remaining work |
| --- | --- | --- |
| 1 Authentication | Implemented and verified | Local login, MFA, recovery and role tests. |
| 2 Contacts and consent | Implemented and verified | Local CRUD, import, export and confirmation tests. |
| 3 Campaign dispatch | Blocked by external dependency | Outbox and loopback transport tested; live provider acceptance pending. |
| 4 Reporting and unsubscribe | Partially implemented | Local exports and unsubscribe tested; public callbacks pending. |
| 5 Enterprise access | Partially implemented | Role and single-territory access tested; broader regional access pending. |
| 6 Advanced contacts | Implemented and verified | Merge, lists, tags and provenance tested locally. |
| 7 Segmentation | Implemented and verified | Nested rules and dynamic counts tested. |
| 8 Email studio | Implemented and verified | Wizard, block editing and preview tested locally. |
| 9 Scheduling and experiments | Implemented and verified | Pilot scheduling and subject split tests. |
| 10 Deliverability | Blocked by external dependency | Local feedback handling tested; sender and provider verification pending. |
| 11 Analytics | Partially implemented | Recorded outcomes and export tested; attribution pending. |
| 12 Automation runtime | Implemented and verified | Durable conditional runs tested locally. |
| 13 Visual workflows | Implemented but unverified | Canvas publication, branching and pause/resume tested locally; drag interaction and delay load testing pending. |
| 14 CRM | Implemented and verified | Opportunity creation and stage changes tested in Chrome; drag gesture remains untested. |
| 15 Business management | Partially implemented | Business account creation and directory records exist; full regional hierarchy pending. |
| 16 Approvals and materials | Partially implemented | Campaign reviews tested; asset library pending. |
| 17 Forms and landing pages | Implemented and verified | Local form submission and consent tests. |
| 18 SMS | Blocked by external dependency | Gateway contract tested locally; provider sandbox pending. |
| 19 WhatsApp | Blocked by external dependency | Template gateway contract tested locally; provider sandbox pending. |
| 20 Transactional and push | Partially implemented | Request gateway tested; device enrollment and routing pending. |
| 21 AI content | Blocked by external dependency | Local HTTP contract tested; model quality and provider validation pending. |
| 22 AI intelligence | Blocked by external dependency | Aggregate contract tested; external evaluation pending. |
| 23 Enterprise integrations | Partially implemented | Offline product import tested; HRMS and MD Cell contracts pending. |
| 24 Executive BI | Partially implemented | Recorded aggregates and exports tested; advanced attribution and filters pending. |
| 25 SaaS administration | Partially implemented | Tenant provisioning tested; subscription management pending. |
| 26 Production hardening | Partially implemented | Local PostgreSQL, browser and restore tests pass; hosting and load acceptance pending. |

Verification refers to local scope described in TEST_REPORT.md. External acceptance remains open.

## Mobile acceptance

Chrome passed 190 page-width combinations and touch workflows. Asset link review is implemented and locally verified. Phase 16 remains partially implemented because file storage and broader material lifecycle are pending. Production deployment remains NO-GO.
