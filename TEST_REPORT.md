# Local verification

## 22 December 2026 — next MySQL candidate

- Production TypeScript/Vite build passed. MariaDB 11.4 isolated integration and Chrome tests passed.
- Tested contact enrollment, branching, delayed jobs, pause, restart recovery, pinned versions, injected database failure/retry and exactly-once follow-up creation.
- Tested separate administrator/reviewer access, self-approval denial, campaign supersession, asset review, regional denial and subscription suspension.
- Tested email/SMS/WhatsApp test queues, signed callback deduplication, unsubscribe GET/POST, suppression and consent. HTTP adapter contracts used injected fixtures. No external messages were sent.
- Tested form publishing and submissions, attribution, reporting key revocation and aggregate AI test summaries. Browser checked independent review and mobile canvas controls.
- Authenticated Chrome passed 66 module/viewport overflow checks across 360, 390, 414, 768, 1024 and 1440 px. Full regression `npm test` passed.
- Hosted public rendering was checked at 360, 390, 414, 768, 1024 and 1440 px. Initial browser-check 403 preceded successful application rendering. Readiness returned 204 and private access 401. Hosted authentication and restart were not tested.
- MySQL 8, live provider delivery, production load, external security review and target restore remain unverified.

## 22 December 2026 — next local candidate

- Production TypeScript/Vite build passed. Existing full PGlite regression, pilot, browser and offline restore suites passed.
- Isolated MariaDB and Chrome tests passed for public/private access, persisted dashboard aggregation, date validation, contact import, campaign review and suppression, workflow versions, simulation and pause/resume, CRM and calendar.
- Chrome checked the local dashboard at 360, 390, 414, 768, 1024 and 1440 px. A touch-emulated 390 px session opened the workflow canvas and used zoom. Screenshots are in `verification-screenshots/`.
- Hosted read-only Chrome checks at the same widths rendered the public workspace without page overflow or JavaScript errors. The initial navigation encountered a hosting browser-check 403. A separate HTTP fetch returned 200, readiness returned 204, and private records returned 401 without a session.
- Hosted authenticated workflows, actual provider delivery, load testing and production restore remain unverified. No hosted data was changed.
npm run build and npm test passed using Node 24, Chrome and fresh in-memory PGlite. Schema applied from schema.sql and outbox.sql.
1. Valid and invalid login, reload, logout, expired session, missing origin and unauthenticated access passed. Organization management outstanding.
2. Normalization, contact creation, suppression edit, CSV invalid/duplicate detection, persistent suppression on duplicate import, foreign tenant read exclusion and update rejection passed. Full import validation and consent history outstanding.
3. Draft creation, preview personalization, eligible count and disabled queue 503 passed. No real SMTP tests.
4. Fixture unsubscribe GET leaves eligibility unchanged. POST excludes recipient. No production tests, load tests, restore rehearsal or real delivery reconciliation.
Fixed ambiguous Save selector and premature return preventing draft refresh. Tests use isolated fixtures only. Tested status indicates partial coverage, not acceptance.
Pilot build, Chrome and local SMTP passed. Actual Nodemailer loopback test and personalized dispatch. Verified stale approval rejection, duplicate prevention, pause, injected SMTP 451 retry, restart SQL recovery, suppression. No external provider test.
Chrome team creation, consent history and saved domain segment passed with two suppressed matches and a foreign tenant excluded. API checks passed for viewer write/export denial, editor send denial, disabled login and role revocation, CSV formula escaping and consent snapshots. PostgreSQL 18 isolated cluster ran schema/outbox/pilot/history twice and pilot.test.ts passed before segments. Final npm run build and npm test passed on embedded database. Restart check replays recovery SQL, not an OS crash. No TLS, SMTP provider, backup restore, dispatch browser or Redis tests.
Chrome approval and offline PGlite restore passed. Reviewed segment addresses, stale draft / changed recipient rejection, organization rename, pause/resume, unknown status after interrupted submission. Earlier browser and SMTP suites passed after review implementation.
Latest npm run build and npm test passed. Chrome exercised Excel workbook export and duplicate reimport, template save and load, segment approval, pause/resume and offline restore. Earlier memory failure resolved using lower WebAssembly compilation concurrency. API verified authenticator enrollment, replay rejection, successful next step, one-time recovery and revoked sessions. Scheduled job held until due, cancellation blocked queued dispatch. Signed local feedback rejected bad signature, deduplicated events and suppressed complaint. PostgreSQL 18 check passed after migrations twice with worker one-shot and loopback SMTP. No sustained worker load, external TLS delivery, vendor callback, production restore, MFA browser or provider verification test. npm reported zero known vulnerabilities on final Excel package installation.
Browser MFA enrollment, sign-out, recovery and new-password login passed. Multi-list and tag filters, nested AND/OR, duplicate suppression import and daily test-mail limit passed locally.
Native PostgreSQL 18 ran migrations twice through workflows.sql and passed tag execution, suppression, repeated processing, nested audiences, quotas, SMTP and recovery checks. Temporary cluster then removed to reclaim disk. Initial offline restore ran out of disk. Reduced to one isolated offline copy. Chrome subsequently passed restored DB, activation, pause/resume, assignment and completion. Embedded pilot test passed experiments.sql, two variants and distinct per-variant recipient counts.

## Latest verification through forms.sql
npm run build and npm test passed. check-postgres.ps1 applied all 11 scripts twice, ran pilot.test.ts on a fresh PostgreSQL 18 database with loopback SMTP and stopped the cluster.
- Chrome on embedded DB: restored closed snapshot, nested filters, campaign review and pause, MFA enrollment and recovery, contact-triggered task creation, pause/resume, ownership, completion, reports filter, Excel download and PDF rendering, product link/unlink and dynamic counts, anonymous local form, escaped introduction, withheld marketing eligibility, paused form 404.
- API on both engines: department viewer denied contacts and deliveries while allowed reports, role revocation, stale review rejection after content edits, editor approval denial, A/B recipient balance and stable review, daily test-send budget, tag assignment, repeated execution, suppression, email feedback and unsubscribe regression.
- Gaps: department and content decision UI not independently exercised, territory variant not separately tested, no provider sends, volume testing, sustained worker failover, public form deployment or compliance sign-off. Print rendering is browser PDF output. No automated winner selection.
Independent reviewer Chrome flow, mandatory MFA access denial, loopback opt-in confirmation, merge without consent transfer, block editor reorder and HTML delivery, conditional tag and task sequences passed. Native PG18 integration and embedded suites passed through sequence.sql.

## Checkpoint at migration 18
npm run build and npm test passed. PostgreSQL 18 check-postgres.ps1 passed with repeated SQL application and the API suite. Local tests cover confirmation replay, merge suppression, unsafe template links, conditional steps, peer approval, channel consent and duplicate prevention, HTTP gateway response handling, AI history, readiness success, duplicate administrator rejection, product replay, stale batch rollback and cross-tenant isolation. Chrome passed editor, MFA, review, pipeline, channel revocation, forms, reporting, follow-up and offline restore checks.

Gateway responses were local fixtures. No real AI evaluation, public delivery, provider callbacks or production load tests. Operator functions were exercised directly, not the CLI entry point. No full acceptance for any phase.

## Migration 19
npm run build, npm test and PostgreSQL 18 check-postgres.ps1 passed. Chrome created a department restricted to one territory. API tests verified invalid territory rejection, scoped lists and edits, hidden history, blocked imports, exports and directory changes, and revocation after unlink. Loopback SMTP tested expired confirmation replacement, old token invalidation and duplicate retry refusal. Retry UI and live mail remain unverified.

## Migration 20
Production build and PostgreSQL 18 migration replay and API checks passed. The complete npm test suite passed under host permissions. Verified stale workflow revision conflict, preserved old enrollment actions, new enrollment behavior, publishing and loading prior versions in Chrome, tenant review gates and environment override prevention. Browser checks included date filtering, direct PDF download and signature, Excel, print and offline restore. Fixed the first failed workflow publish test by sending revision fields with the form. PDF download timed out inside the restricted workspace. Sandbox-enabled Chrome worked under host permissions. Large PDF pagination and concurrent load remain untested.
# Recovery verification

TypeScript and Vite staging build passed. Chrome verified isolated sign-in, nine module views, sidebar collapse and contact creation with persistence after reload. Screenshots are in verification-screenshots. The first persistence assertion matched a hidden option; the corrected API assertion passed. Full regression and production hosting acceptance remain pending for these changes.

# Staging workflow verification

TypeScript and Vite passed. The full regression suite passed against staging assets before the final visual changes. The final Chrome staging run passed sign-in, contact creation and import, segment creation, campaign preview and submission, workflow creation, CRM stage movement and tablet overflow checks. Screenshots are in verification-screenshots. Browser selectors were corrected during testing. Native PostgreSQL verification of migration 23 and production hosting acceptance remain pending.

## Release candidate checkpoint

TypeScript, Vite, npm test, PostgreSQL 18 migration replay and local API checks passed. Chrome staging verified graph publication, invalid graph rejection, branch execution, pause/resume and core workflows. Provider contracts used local fixtures. Drag gestures, long delays, load and external provider acceptance remain unverified.

## Mobile acceptance update

Responsive validation covered 320, 360, 375, 390, 414, 768, 1024, 1280, 1440 and 1920 pixels across 19 pages. All 190 checks passed without document overflow. Chrome touch tests covered contact creation, campaign wizard, CRM list, calendar views, graph dragging and zoom. Asset self-review was denied and independent review passed. Screenshots at 390, 768 and 1440 are in responsive-screenshots. Full regression passed before the final CSS and business card adjustment. PostgreSQL 18 migration replay passed on port 55440 after the default port was occupied. Real iOS Safari, Android Chrome, screen readers and device performance remain unverified.
# Controlled demonstration release check

Production TypeScript and Vite build passed. The complete regression suite passed with host Chrome permissions, including browser downloads and offline restore. The restricted run timed out on Chrome downloads. The isolated PostgreSQL demo-host test passed migrations, synthetic seeding, readiness and login. The hosted URL has not been deployed or tested as an application.

