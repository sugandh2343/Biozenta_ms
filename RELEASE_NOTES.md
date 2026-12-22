# Release candidate

**NO-GO for public production deployment** until hosting, provider acceptance and operational checks are verified. The live site has not been changed.

## Package

The package contains the Node application source, locked dependencies, SQL migrations, application frontend in `dist`, and a SHA-256 manifest. It requires Node 24, PostgreSQL and a supervised Node process. Install dependencies with `npm ci` in a private application directory. Start with `npm start`. Serve through an HTTPS reverse proxy to the configured loopback port. This application expects the domain root.

## Environment

Set `PORT` to the loopback port and `BMC_ORIGIN` to the exact HTTPS origin. Supply `BMC_DATABASE_URL` using the hosting secret manager. On an empty database, set `ADMIN_EMAIL` and a unique `ADMIN_PASSWORD` of at least 14 characters for initial bootstrap. Remove the bootstrap password from the process configuration after initialization. Existing accounts are unaffected by changing these values.

Review `DEPLOYMENT_GUIDE.md` for MFA and outbound configuration. Keep outbound switches disabled until provider contracts and recipients have been verified. Configure `BMC_MFA_KEY` through the secret manager and retain it with the backup recovery material when MFA is required. The integration status page reports configuration presence only.

## Demonstration

Use the separate local staging runner in the repository with `STAGING_ADMIN_PASSWORD` set. Open http://127.0.0.1:3197 as `demo@example.invalid`. The password is chosen by the operator. The runner uses an isolated database and disables outbound integrations. Do not point it at production data.

## Backup and rollback

Before release, take a consistent PostgreSQL backup and record the application revision and secret versions. Restore the backup into an isolated database and verify login, tenant isolation and record counts. Stop writers and workers before restoring a production database. Roll back the application and database together when migrations are incompatible. Retain the previous package and verify health and access before reopening traffic.

## Release gates

Verify the reverse proxy origin, TLS, persistent database, scheduled worker ownership, backup restoration, monitoring and provider sandbox contracts. Verify the package manifest before installing. Run regression and browser checks on the target staging host. Obtain explicit deployment authorization before replacing the live site.

## Mobile candidate

The mobile candidate passed the Chrome responsive matrix and touch workflows. Real-device and assistive-technology verification remain open. Asset review stores HTTPS links and approval records. File storage remains pending. Production deployment remains NO-GO.
