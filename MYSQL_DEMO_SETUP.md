# Hostinger MySQL demonstration

The unreleased next candidate adds independent reviewer roles, durable internal workflow execution and controlled communication queues. See `MYSQL_RELEASE_CANDIDATE.md` for its configuration and rollback. The live version remains unchanged.

The temporary MySQL/MariaDB mode provides a separate, authenticated demonstration workspace. It uses real database records for contacts, CSV import/export, lists, simple segments, campaign drafts and submission, workflow configuration, opportunities, business accounts, products, territories, calendar, follow-ups and record-based reports.

The full PostgreSQL application remains available. The MySQL demo has no outbound delivery, live automation execution, independent approval decisions, AI integrations or full administrative parity. Data is stored separately and is not automatically transferred back to PostgreSQL.

The local next candidate adds versioned synthetic regional records, date-filtered dashboard summaries, email block templates, desktop/mobile previews, demo review snapshots, A/B subject assignment, suppression, workflow canvas versions and simulation history. Campaign dates are planning records. Workflow simulations do not execute actions. Demo reviews use the same administrator and do not establish independent approval.

Run `npm test` for the PostgreSQL-compatible regression suite and dashboard unit tests. Run `npm run build` and `npm run test:mysql` with `BMC_MYSQL_URL` pointing to a dedicated loopback database whose name ends in `_test`. The test creates and drops a uniquely named temporary database and requires Chrome.

The homepage opens a public, read-only synthetic demonstration by default. Use
**Workspace sign in** to edit private demonstration records. Public records
are stored separately and private edits and imports are never published.
Set `BMC_PUBLIC_DEMO=false` and redeploy to restore the sign-in-first screen.

## Hostinger

1. Open the Biozenta Node.js website dashboard, then **Databases**.
2. On the Hostinger MySQL card choose **Create** or **Assign from plan**, and select **Add to app**. Save the database password privately. Hostinger sets `DATABASE_URL` for the app.
3. Keep `BMC_ORIGIN=https://biozentams.essivery.in`, `BMC_DEMO_DATABASE_CONFIRM=isolated`, a valid `ADMIN_EMAIL`, and an `ADMIN_PASSWORD` of at least 14 characters in environment variables.
4. Redeploy the latest GitHub main branch. The app selects MySQL when `DATABASE_URL` begins with `mysql://`. If configuring manually, set `BMC_DB_DRIVER=mysql` and `BMC_MYSQL_URL` to the full private MySQL URL instead.

Use a new, dedicated database. The app refuses databases containing tables outside its `bmc_demo_` prefix. On first startup it creates the administrator and synthetic records. On subsequent MySQL demo startups, changing `ADMIN_PASSWORD` rotates the stored password and invalidates existing sessions. The administrator email must match the original account.

To return to PostgreSQL, remove the MySQL URL and set `BMC_DB_DRIVER=postgres`, keeping a valid `BMC_DATABASE_URL` and its matching administrator credentials. Back up the MySQL demonstration data first.
