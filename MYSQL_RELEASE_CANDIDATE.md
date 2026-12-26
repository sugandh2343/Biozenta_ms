# MySQL release candidate

**Status**  Local candidate only. Deployment requires an explicit release decision. The hosted site remains unchanged.

## Build and startup

Use Node.js 24, npm, MySQL 8 or MariaDB 11.4, and a dedicated database. MariaDB 11.4 was tested locally. MySQL 8 still requires target-environment acceptance.

1. Extract the source package into a new release directory.
2. Run `npm ci` and `npm run build` on the target operating system.
3. Set environment variables in the hosting secret manager, then run `npm start`. Use `server-entry.js` as the Node entry file. The application binds to loopback on `PORT` and needs an HTTPS reverse proxy.
4. Check `/ready`, sign in with the administrator and a separately provisioned reviewer, and verify a synthetic workflow and campaign review in staging.

## Configuration

| Variable | Purpose |
| --- | --- |
| `BMC_DB_DRIVER=mysql` | Select MySQL mode |
| `BMC_MYSQL_URL` or `DATABASE_URL` | Private MySQL connection URL, URL-encode credentials |
| `BMC_DEMO_DATABASE_CONFIRM=isolated` | Require a dedicated demonstration database |
| `BMC_ORIGIN` | Exact HTTPS origin without a trailing slash |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Administrator, password at least 14 characters |
| `REVIEWER_EMAIL`, `REVIEWER_PASSWORD` | Distinct reviewer identity and password, at least 14 characters |
| `ADMIN_TERRITORIES`, `REVIEWER_TERRITORIES` | Optional comma-separated exact territory names. Empty means global access |
| `BMC_WORKFLOW_WORKER` | Set to `false` to stop internal workflow processing |
| `BMC_COMM_MODE` | Omit to disable processing. `test` enables the local test adapter only |
| `BMC_COMM_VERIFIED_SENDERS` | Operator-verified identities, comma-separated `channel:identity` |
| `BMC_COMM_APPROVED_TEMPLATES` | Approved SMS/WhatsApp template identifiers as `channel:template` |
| `BMC_COMM_EVENT_KEY` | Optional test callback HMAC key, at least 32 characters |
| `BMC_AI_TEST=true` | Enable the aggregate-only test assistant |
| `BMC_PUBLIC_DEMO=false` | Disable public synthetic access when required |

Never commit secrets. Reviewer credentials are required for independent approvals. Regional accounts are limited to territory-scoped CRM records and reports. Global modules require a global account.

## Migration and backup

Startup runs additive, idempotent schema initialization and versioned synthetic seeds in `initDemoRoles`, `initMarketing`, `initWorkflows`, `initCommunications` and `initEnterprise`. DDL implicitly commits in MySQL. Back up before starting the new version. Never run migrations against a shared production database.

Use the hosting backup facility or a private client option file with `mariadb-dump --single-transaction --routines --triggers --databases DATABASE_NAME > backup.sql`. Keep the option file and dump outside the repository and web root. Restore the backup into an isolated database and verify row counts and login before switching traffic. Test the chosen dump tool against the actual server version.

## Rollback

1. Stop the candidate process and its background workers.
2. Restore the pre-upgrade backup into a fresh isolated database.
3. Start the previous application against the restored database with its previous environment configuration.
4. Verify readiness, login and record counts, then restore routing after approval.

The previous release may reject the new reviewer account or schema. Do not point it at the upgraded database without compatibility testing. Reconcile any post-backup changes before rollback.

## Operational boundaries

The MySQL demo never invokes external communication or AI providers. Test receipts and events are labeled `test`. SMTP and HTTPS gateway adapter factories are available for separate production integration and acceptance. Internal workflows create follow-ups or assign owners/territories. They do not send messages.

Run a continuously supervised Node process for background work. Hosting that suspends idle applications cannot guarantee timely execution. Monitor queue age, failed jobs, disk use, backups and process health. Production still requires independent security testing, provider onboarding and a reviewed release decision.
