# Local development only
Use Node 24, npm ci, npm run build, npm test (Chrome required, port 3189). Supply ADMIN_EMAIL and ADMIN_PASSWORD (minimum 14 characters) via process environment before npm start. Open http://127.0.0.1:3100. Bootstrap only occurs on empty database. Keep .data private and run a single instance. Do not expose publicly.
Production remains gated on separate staging, verified backups and restore, TLS, secure cookie and origin configuration, PostgreSQL migrations, worker supervision, sender verification, queue controls, monitoring and approval. Preserve essivery.com and its DNS. On failure stop dispatch, reconcile outstanding attempts and restore the previous isolated release before resuming.
BMC_DATABASE_URL optionally selects a dedicated postgresql:// database via pg. Without it the app uses PGlite. Never point to a shared application database. Start one web process to apply checksum-tracked SQL migrations. Append new files to migrate.ts. Embedded mode reconciles interrupted rows at startup. With native PostgreSQL run npm run worker separately only for authorized delivery after configuration. It uses a single advisory lock and moves uncertain submissions to review on startup. Stop workers before restoring a backup. check-postgres.ps1 uses a dedicated ignored PostgreSQL 18 cluster on 127.0.0.1:55439 and creates a fresh test database per invocation. Keep .env.pgcheck private. npm test also uses ports 3191 and 3193 and ephemeral loopback SMTP. No public release until provider and recovery gates pass.
Set BMC_MFA_KEY to a stable 64-character random hexadecimal secret to allow authenticator setup. Escrow separately from backups. Losing it can lock out enrolled users. Store single-use recovery codes offline. Recovery revokes all sessions and removes the old authenticator. Enrollment remains optional.
Private adapter contract: POST /hooks/delivery with raw JSON fields event (unique provider event ID), delivery (UUID from X-BMC-Delivery) and kind. Kinds are delivered, hard_bounce, soft_bounce, complaint, unsubscribed, opened, clicked. Provide x-event-time in epoch milliseconds within five minutes and x-event-signature as hex HMAC-SHA256 of timestamp, period, then original body bytes with BMC_FEEDBACK_KEY (32+ random characters). Keep this key server-side. Require authenticated TLS and provider-specific verification upstream. No public routing configured.

BMC_DAILY_LIMIT caps reserved attempts per sender per UTC day (default 100, including retries and test sends). Use the same value for worker and API. Budget exhaustion defers queued sends by five minutes. Workflow actions are internal only and run every five seconds inside the web server, up to 50 per tick. Pausing prevents new enrollment and defers pending runs. Suppressed contacts are skipped at execution. Follow-ups do not grant permission to contact recipients.
For contact imports, lists and tags accept vertical-bar-separated values. The list column remains the primary list. A true blocked flag suppresses an existing matching address even when the import reports a duplicate. A/B subject tests split the eligible allowlisted pilot snapshot into two groups of approximately equal size. Results are descriptive only.

Standard department access follows the assigned role. Reports scope exposes only overview and aggregate reports plus account functions. Audience scope restricts members to contact, segment and directory operations plus account functions. Audience departments can optionally restrict contact access to one territory. Editors submit drafts to an admin. Direct admin approval is limited to configurations without mandatory review. Do not enable live regulated marketing without a signed-off policy.
Local enquiry forms are reachable without login by direct /forms/<id> URL on loopback. Pausing disables GET and POST. One submission per address per form. Existing contacts are not resubscribed. A checkbox request alone does not grant email eligibility. Before public access require HTTPS, spam protection, audited opt-in confirmation and a privacy review.

## Development operations through migration 18
Run npm run build and start the application to migrate first. GET /ready returns 204 on a successful organization table query and 503 on a database error. This does not check worker health.

Set BMC_REQUIRE_MFA=true and BMC_REQUIRE_REVIEW=true to enforce both controls locally. PILOT_SEND=enabled or BMC_CHANNEL_ENABLE=true forces both. Securely retain the 64 hexadecimal character BMC_MFA_KEY across restarts and restores. Enroll an independent reviewer. Leave outbound switches unset during development.

Only after provider validation, configure BMC_CHANNEL_ENDPOINT for HTTPS POST, BMC_CHANNEL_TOKEN of at least 32 characters, comma-separated BMC_CHANNEL_ALLOWLIST destinations and BMC_CHANNEL_TEMPLATES entries such as sms:code. The gateway must deduplicate Idempotency-Key and return accepted=true and a string id. Reconcile unknown submissions manually before any resend.

AI requires BMC_AI_ENABLE=true, HTTPS BMC_AI_ENDPOINT for chat completions, BMC_AI_TOKEN and BMC_AI_MODEL. BMC_AI_DAILY_LIMIT defaults to 20 attempts per tenant per UTC day. Do not submit personal or confidential information. The input filter is incomplete. Review all output before use.

Operator commands require a migrated PostgreSQL database via BMC_DATABASE_URL. Restrict database access to trusted operators. Inject BMC_NEW_ADMIN_PASSWORD from a secret manager for npm exec -- tsx operator.ts create "Organization name" "admin email" and remove it afterwards. Record the returned tenant UUID. Use npm exec -- tsx operator.ts products TENANT_UUID FILE for a UTF-8 JSON array of 1–1000 objects with uppercase code, label and positive integer revision. Verify the tenant before import. Existing manual codes, older revisions and conflicting replays reject the entire batch. Identical replays leave products unchanged. Review operator_events for counts.

## Migration 19
Create a territory in Directory and link its contacts. In Team open Department permissions, choose Audience only and select the territory before creating the department. Assign viewers or editors to it. Members see linked contacts and consent history. Editors can change those contacts. Imports, exports and other business modules are denied. Unlinking removes access on the next request.

Forms lists retry actions for eligible allowlisted contacts with an active form and missing or expired confirmation. Retry issues a fresh 24-hour token. A quota or transport failure after token creation may defer another attempt for 24 hours. Login allows ten attempts per account and sixty per IP per process per minute including successes.

## Migration 20
Migrate before restarting workers. Prior workflows and enrollments start at version 1. Publishing changes only future enrollments. The current pause switch covers every version. Live segment membership and suppression are evaluated on execution. In Automation open Version history and use a previous version to populate the editor. Publish to create a new revision. In Team enable independent review to require a second reviewer for unqueued campaigns. Server requirements take priority.

Direct PDF export requires Chrome on the server with sandbox support. One render per process and up to 2,000 result rows per file are supported. Reports use inclusive UTC approval dates and query current results again for PDF generation.
# Local recovery staging

Build with `npx.cmd tsc` followed by `npm.cmd exec -- vite build --outDir staging-build`.

Set `STAGING_ADMIN_PASSWORD` in the process environment to a unique password of at least 14 characters, then run `node --import tsx staging.ts`. Open http://127.0.0.1:3197 and sign in as demo@example.invalid. The first startup initializes the isolated .data-staging database. Changing the environment password later does not reset that account.

Run `node staging-check.mjs` for an isolated in-memory Chrome check. It saves screenshots under verification-screenshots. The staging runner disables outbound integrations. This local runner is not a production deployment configuration.


## Release candidate checkpoint

See RELEASE_NOTES.md for environment configuration, hosting requirements, backup and rollback. The release-candidate directory contains the application build and migration sources. Public deployment remains NO-GO.

## Mobile acceptance update

The current candidate is release-candidate-mobile. Run node responsive-check.mjs in the development repository after building staging-build. The script uses isolated in-memory data and local Chrome. Use check-postgres.ps1 -Port with an available local port for native checks.
# Unreleased MySQL candidate

Do not deploy without an approved release decision. The candidate creates additive demo tables and versioned synthetic seeds at startup. Before any future release, back up the isolated database, test migration and restore in staging, and verify the previous application against the upgraded schema. Rollback should restore the previous application and, if necessary, the database backup. Do not remove private records or reuse the public demo database for production.

The MySQL candidate does not send messages or execute workflow actions. Provider setup and independent approval require separate acceptance.

# Next MySQL candidate

Use `MYSQL_RELEASE_CANDIDATE.md` for the candidate's environment configuration, additive migrations, backup and rollback. The hosted deployment has not been changed.

