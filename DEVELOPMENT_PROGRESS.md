# Development progress

## Next MySQL candidate

Implemented durable workflow processing, independent campaign versions and reviews, controlled communications, regional CRM permissions, enterprise assets and forms, reporting keys, organization status and aggregate assistant contracts. See TEST_REPORT.md for local evidence and MYSQL_RELEASE_CANDIDATE.md for migration and rollback.
1. Initialized NestJS with Express routes, React and embedded Postgres. Browser sign-in checks passed.
2. Added tenant-filtered contacts, CSV and permanent suppression. Browser import and isolation checks passed.
3. Built draft studio, previews and pilot outbox. SMTP path unverified.
4. Implemented unsubscribe and status aggregation. Local eligibility tests passed. Release gates open.
Pilot dispatch regression passed. Continuing enterprise roles and contact history.
P5–7: viewer/editor/admin permissions, team access changes with session revocation, audit feed, CSV export, consent snapshots and dynamic list + domain segments. Native pg adapter and isolated PostgreSQL checks passed before segments. Segment preview only.
Verified segment approval and recovery. Next account security and Excel.
Added encrypted authenticator enrollment, one-time recovery, XLSX round trip, reusable template versions, schedules and cancellation. Moving to normalized provider events and counts. Lowered test WebAssembly compilation memory after one failed run.
Verified final browser suite and isolated PostgreSQL integration after adding migration ledger and independent PostgreSQL worker. Native test cluster stopped. No production rollout.
Implemented visual contact-created workflows with optional segment filter, delayed execution, tag or follow-up actions, pause/resume and run history. Added follow-up ownership board. Added pilot subject experiments and aggregate reports. PostgreSQL checks passed through workflows.sql. Temporary database removed after low disk condition.

Implemented tenant-specific product/territory directory, module restrictions for departments, revision-bound content decisions and local enquiry forms. Recreated isolated PostgreSQL test cluster after disk space recovered. Embedded Chrome and native runner passed. Phase 18+ untouched. Read CURRENT_STATE.md for next steps.
Added independent reviewer and MFA policy, address merge provenance, opt-in confirmation, email blocks and delayed conditional actions. Working on sales pipelines.

Through migration 18, verified CRM stage changes and channel consent, review and revocation in Chrome. Added loopback HTTP tests for gateway responses and AI output persistence, aggregate reporting, tenant creation, product batch import and database readiness. Local and native suites passed. Remaining work is tracked in CURRENT_STATE.md.

Migration 19 passed local and native regression checks. An initial regional login failed because all accounts shared ten attempts. Split the budget by account and IP. Tested immediate access revocation after unlinking.

Migration 20 applied in isolated PostgreSQL 18. Tested publish conflicts and old versus new enrollments. Fixed the missing revision in the browser submission and verified publish and version selection in Chrome. Organization policy changes are audited and cannot override server enforcement.
# Recovery milestone

Audited the static demo and application entry points. Added collapsible application navigation, responsive layout and a dashboard chart using actual contact counts. Built staging-build and added isolated staging startup and Chrome verification. See RECOVERY_AUDIT.md.

# Staging verification

Added campaign wizard, live preview, grouped navigation, visual workflow sequence, draggable CRM cards, business accounts, calendar and persisted demonstration seed data. Chrome exercised the core workflow and tablet overview. See RECOVERY_AUDIT.md.

## Release candidate checkpoint

Added visual graph editor, cycle validation, branch and delay execution, integration status view and release packaging. Chrome verified graph publication, branch execution and pause/resume.

## Mobile acceptance update

Added responsive navigation drawer, profile menu, touch canvas controls, CRM list view, calendar month/week/agenda, mobile cards and lazy-loaded modules. Added independent asset link approval and migration 25.
# 22 December 2026 — local development

Added a versioned synthetic regional seed, date-filtered dashboard, email block templates and previews, review snapshots and suppression, deterministic A/B assignment, visual workflow editing and simulation history, and CRM scoring and linked follow-ups. Local build and regression evidence is in TEST_REPORT.md. Live deployment was left unchanged.

