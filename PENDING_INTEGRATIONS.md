# Release blockers
No SMTP provider credentials, provider-verified identity, DNS authentication, public HTTPS unsubscribe route or external delivery tests. PILOT_SEND must remain unset for local testing. SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM, VERIFIED_SENDER, PUBLIC_URL and PILOT_ALLOWLIST are experimental settings. VERIFIED_SENDER is an operator assertion. Real provider integration and signed callback translation are outstanding. Normalized events are tested locally only.
Production PostgreSQL, managed worker supervision, Redis, staging, hosting, backup infrastructure, storage, SMS, WhatsApp, push, AI, ERP, HRMS and MD Cell access outstanding. No existing hosting or database configuration modified.
Local migration runner uses SQL and pg. Dispatch uses a PostgreSQL outbox and a single worker. Prisma and BullMQ remain outstanding. Additional release gates include monitoring, independent security testing, restore exercises with production-like data, mandatory admin MFA policy and sender quotas.

Sender quotas now have a local UTC-day budget only. Provider-specific limits and reputation feedback still need validation. Marketing consent requests need a verified opt-in delivery path. Public forms, SMS, WhatsApp, push, AI and ERP/HRMS/MD Cell/GPT connections remain unconfigured. Remaining editor, CRM, automation and access-control work is internal, independent of live credentials.

## Migration 18 update
Mandatory MFA and review gates now exist. Validate recovery and key custody before rollout. Opt-in is tested through local SMTP only. Obtain provider sandbox contracts, approved templates, sender registrations, callback verification and device enrollment before live channel testing. AI needs a reviewed endpoint, data processing approval and quality evaluation. Product import is offline only. Live ERP, HRMS and MD Cell mappings, authentication and reconciliation remain open. Readiness checks database connectivity only.

Login throttling requires a shared store and trusted proxy configuration for multiple instances. Confirmations still need real provider acceptance and failure monitoring. Allowlisted local retries do not verify external delivery.

Production PDF generation needs sandboxed Chrome, appropriate fonts and capacity checks on the target host. No external provider or hosting configuration changed during migration 20.
# Recovery dependencies

Hosting requires a running Node application, persistent database and compatible deployment routing. Live host configuration and provider access remain unverified. No live deployment was changed.


## Release candidate checkpoint

Provider credentials and sandbox acceptance remain unavailable. Validate SMTP, SMS, WhatsApp and AI with approved provider contracts. Device enrollment, HRMS and MD Cell integrations remain pending.

## Mobile acceptance update

Mobile browser testing used Chrome emulation. Verify real iOS and Android devices, accessibility assistive technology and provider integrations on target hosting.
# Controlled demonstration hosting

Provision a dedicated Node.js 24 runtime, isolated PostgreSQL database and HTTPS reverse proxy for the target subdomain. Confirm a target-only restorable backup and rollback routing before switching traffic. Provider delivery and AI remain disabled in the demonstration host.

