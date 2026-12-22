# Controlled demonstration deployment

Use a dedicated Node.js 24 application host with a TLS reverse proxy and an isolated PostgreSQL database. The existing shared subdomain contains static files and has no Node.js deployment configured. A frontend-only upload cannot run the API.

From the application root, run `npm ci`, `npm run build` and `npm run demo`. The demo process binds to loopback on `PORT` (default 3100). Proxy the target HTTPS origin to that port. SQL migrations run at startup. The process requires a PostgreSQL URL and refuses an existing database that does not identify itself as the demonstration workspace.

For a Node.js hosting build, set the root directory to `.`, build command to `npm run build`, and entry file to `server-entry.js`. The JavaScript entry point loads the TypeScript demonstration server. Deploy from the repository root with the SQL files present. Do not select `index.html` or the frontend `dist` directory as the server entry point.

The build emits a standalone `dist/server-entry.js` with the server bundle, SQL migrations and runtime dependencies in `dist`. Build on the target operating system so the copied Argon2 native binding matches the host. The standalone output was tested from a separate directory against PostgreSQL. PDF export still requires a compatible Chrome installation.

Set these values through the host's private environment or secret manager:

| Variable | Value |
| --- | --- |
| BMC_DATABASE_URL | Dedicated PostgreSQL connection URL |
| BMC_DEMO_DATABASE_CONFIRM | isolated |
| BMC_ORIGIN | https://biozentams.essivery.in |
| ADMIN_EMAIL | Demonstration administrator email |
| ADMIN_PASSWORD | Unique randomly generated password, at least 14 characters |
| PORT | Reverse-proxy upstream port |

The administrator is created on the first startup. Changing the environment password later does not rotate the stored password. Share credentials through an approved password manager or one-time secret link. The demo entry point removes outbound provider settings and does not start the delivery worker. Do not start the normal worker or normal application entry point for this demonstration. Keep public registration unavailable.

Before switching traffic, back up only the target subdomain's files and configuration, capture the existing routing and TLS settings, and verify a restorable copy. Keep the previous site intact until the application passes its hosted smoke tests. Roll back by restoring the target's previous routing and files, stopping the demo process, and retaining the isolated database for investigation. Do not change the parent site.

Verify HTTPS, `/ready`, login and logout, synthetic records, contact persistence, campaign drafts and approval, automation, CRM, calendar, reports and mobile navigation on the hosted origin. Test that outbound dispatch is unavailable. Capture desktop and mobile screenshots after authentication. A failed check is a NO-GO.
