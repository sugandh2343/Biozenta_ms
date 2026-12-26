# Release blockers

## Next MySQL candidate — external requirements

| Resource or credential | Purpose | Module | Blocks demonstration | Blocks production |
| --- | --- | --- | --- | --- |
| Authorized hosted admin and independent reviewer sessions | Verify live roles and workflows | Authentication and approvals | Yes, authenticated acceptance | Yes |
| Dedicated MySQL 8 or MariaDB staging database and backup access | Validate target migrations and restore | Database and release | Yes, staging acceptance | Yes |
| Supervised always-on Node runtime and monitoring | Process durable jobs and detect failures | Automation and queues | Yes, timed workflow demo | Yes |
| SMTP provider credentials, verified domain, SPF/DKIM/DMARC and approved sender | Deliver and authenticate mail | Email and transactional | No, test adapter available | Yes |
| Provider callback signing contract and public HTTPS endpoint | Reconcile delivery, bounce and complaint events | Deliverability | No, signed test events available | Yes |
| SMS provider account, sender registration and approved templates | Send consented SMS | SMS | No, test adapter available | Yes |
| WhatsApp Business account, registered number and approved templates | Send consented WhatsApp messages | WhatsApp | No, test adapter available | Yes |
| Approved AI endpoint, token and data-processing agreement | Generate reviewed model output | AI assistant | No, aggregate test adapter available | Yes |
| Object storage, malware scanner and regulatory reviewer | Secure and approve larger marketing materials | Asset management | No, limited private database files | Yes |
| Billing provider, subscription rules and finance approval | Process and reconcile subscriptions | SaaS administration | No, manual status records | Yes |
| ERP, HRMS and MD Cell API contracts and sandbox credentials | Reconcile enterprise data | Enterprise connectors | No | Yes |
| Independent security review, load environment and restore rehearsal | Validate production controls | Security and operations | No, local demo tests available | Yes |
| Mobile push provider and device registration | Deliver push notifications | Push | No | Yes |

The MySQL demo does not call live providers. Its SMTP, HTTPS gateway and AI factories require a separate production worker integration and provider acceptance. Do not enable live dispatch by changing test labels.

## Current MySQL demonstration limitations

Hosted authenticated acceptance needs an authorized demo session. MySQL mode has a single administrator, no independent review, no outbound dispatch or workflow action execution, and no provider callback processing. Scheduled dates are planning records. Asset storage, regulatory approval, regional permissions, subscription administration and provider acceptance remain open. The PostgreSQL application has separate local implementations and must be verified on its target infrastructure before release.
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

