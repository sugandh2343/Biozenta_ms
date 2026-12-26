# Development checkpoint

## 22 December 2026 — next MySQL candidate

The local candidate includes durable contact-triggered workflows, version-pinned execution, delays, retries, independent campaign and asset review, controlled communication queues, regional CRM restrictions, forms, attribution, reporting keys and organization status enforcement.

The live site remains on commit `5d9719abe63cacb087275a88881b8d1b14c0563d`. Only public hosted access was checked. Hosted authenticated acceptance and restart verification require an authorized staging session and release environment. No deployment or push was performed.

See `MYSQL_RELEASE_CANDIDATE.md` for setup and rollback, `RECOVERY_AUDIT.md` for the 26-phase matrix, and `PENDING_INTEGRATIONS.md` for external requirements. Release remains NO-GO pending target acceptance.

## 22 December 2026 — current checkpoint

Live remains on Hostinger commit `5d9719abe63cacb087275a88881b8d1b14c0563d`. The hosted application is the limited MySQL demo. Public desktop and mobile rendering and API readiness were checked. Authenticated hosted verification remains pending an authorized session.

Local next candidate adds a persisted regional dataset and dashboard, email blocks and templates, review snapshots and suppressions, A/B assignments, workflow canvas and simulation history, and CRM scoring and linked follow-ups. See RECOVERY_AUDIT.md for the 26-phase matrix and TEST_REPORT.md for evidence. No push or deployment was made. Do not publish the candidate without a release decision.

Resume with independent approval roles, asset storage, workflow execution and retries, provider integration, regional permissions and remaining requirements listed in PENDING_INTEGRATIONS.md.
Development only. No external messages, DNS changes, credentials requested or deployment. Continuous development authorized. Read PROJECT_ROADMAP.md, TEST_REPORT.md, PENDING_INTEGRATIONS.md and DEPLOYMENT_GUIDE.md.
Phases 1–2 have tested subsets. Phases 3–26 are In Progress. No whole-phase production acceptance. Build, npm test and isolated PostgreSQL 18 checks passed through migration 20. Append new SQL to migrate.ts and check-postgres.ps1. Never edit applied migrations.

Current local capabilities include role and MFA gates, merge and opt-in records, segment rules, block email templates, review, pilot outbox, A/B subjects, reports, conditional follow-ups, CRM pipelines, directory links, enquiry forms, channel requests, AI drafts, aggregate analysis, operator provisioning and product batch import.

Resume with multi-stage approvals, provider failure reconciliation, sender onboarding, stress tests and attribution. Continue workflow branching, hierarchy, calendar, media approvals, form builder and landing pages. Finish channel scheduling, transactional routing, callbacks, device registration, AI review and evaluation, business connectors, BI filters, subscription controls and production operations. See PENDING_INTEGRATIONS.md for release dependencies.
Windows C: temporarily reached zero bytes. Removed only disposable project test artifacts. Check free space before recreating databases. Current restore suite uses a single offline copy. No git commit made.

Migration 19 adds single-territory audience departments and manual expired confirmation retries. Multi-territory CRM access remains open. Login limits are in memory per process.

Migration 20 adds versioned workflow publication, tenant review policy, UTC date filtering and direct PDF download. Chrome PDF tests require host permission to launch sandboxed Chrome. Add renderer watchdog and load tests before production.
# Recovery checkpoint

See RECOVERY_AUDIT.md for the 26-phase verification matrix and accelerated milestones. The repository's previous dist was a static demo. A separate staging-build now contains the application frontend. Local staging uses an isolated database and synthetic contacts. Chrome verified sign-in, module navigation, sidebar collapse and contact persistence after reload. Screenshots are in verification-screenshots.

The live deployment was not changed. The live hosting configuration could not be independently verified. Remaining work includes the campaign wizard, freeform canvas, calendar, distributor and institution records, asset library, provider verification and production acceptance.

# Staging update

The staging application includes the enterprise navigation, dashboard, campaign wizard, visual sequence, CRM card dragging, business accounts and calendar. Synthetic records are persisted in the isolated staging database. Core Chrome workflows and tablet overview checks passed. See RECOVERY_AUDIT.md and TEST_REPORT.md. Full scope remains open and the live website is unchanged.

## Release candidate checkpoint

Migration 24 adds graph definitions. Candidate build, local PostgreSQL 18 checks, regression and Chrome staging tests passed. Release candidate prepared. Production NO-GO pending hosting and external acceptance.

## Mobile acceptance update

Mobile staging build passed 190 page-width checks across 19 modules and 10 viewport widths. Chrome touch workflows and asset approval permissions passed. Release candidate is in release-candidate-mobile. Public deployment remains NO-GO.
# Controlled demonstration release

Local production build, full regression and isolated PostgreSQL demonstration startup checks passed. The target is a static subdomain with active HTTPS and no configured Node.js build or Git deployment. No VPS was listed on the connected account. A dedicated Node.js runtime, PostgreSQL service, target-only backup and routing are required before deployment. The existing site remains unchanged. Deployment recommendation is NO-GO pending infrastructure and hosted verification.

