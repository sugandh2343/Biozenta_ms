# Recovery audit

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
