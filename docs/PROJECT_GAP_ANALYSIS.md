# Simca Mail — Project Requirements Gap Analysis

> **Last Updated**: 2026-12-18
> **Inspection Basis**: Full repository inspection (`apps/{frontend,super-admin,backend,worker}`, `crates/{domain,infrastructure}`, `database/migrations/0001..0002`, `docs/*`, `.agents/*`, local PostgreSQL 16 + Redis 7.4.1).

---

## 1. Status Summary

| Area / Feature | Status | Existing Implementation | Missing / Next Work | Priority |
| :--- | :--- | :--- | :--- | :---: |
| **Phase 1: Identity, Auth, Multi-Tenancy, RBAC** | `PARTIALLY COMPLETED` | `0001_identity_and_multi_tenancy.sql`, `auth_repo.rs`, `org_repo.rs`, `/api/v1/auth/*`, `TenantExtractor`, `Owner` protection, `audit_logs` | TOTP MFA setup/verify endpoints, password reset confirm flow, Playwright E2E + `#[sqlx::test]` cross-tenant suite | P1 |
| **Centralized Plans, Pricing & Pooled Storage** | `PARTIALLY COMPLETED` | `0002_plans_storage_and_super_admin_roles.sql`, `plan_repo.rs`, `/api/v1/public/plans`, SSE `/public/plans/events`, `SuperAdminPlanManager.tsx`, `orgAdminApi.subscription()` | Backend quota enforcement on mailbox creation/mail delivery/uploads, storage reduction over-quota UI warning | P1 |
| **Private Super Admin App (`apps/super-admin`)** | `PARTIALLY COMPLETED` | Standalone app on `:3001`, `/login`, `SuperAdminPanel.tsx`, `SuperAdminRoleManager.tsx` (custom monitoring roles + assignments), `SuperAdminPlanManager.tsx`, `seed_super_admin.rs` | Onboarding/provisioning monitoring tab, domain/mailbox monitoring views, migration & mail-queue telemetry | P1 |
| **Public Website & Theme System** | `COMPLETED` | `apps/frontend/src/app/{page,help,migration,contact,legal/*}`, `ThemeProvider` (Light/Dark/System, zero FOUC), `PublicHeader`/`PublicFooter`, FAQ `Accordion`, dynamic pricing + comparison | Backend contact form persistence (optional) | P2 |
| **Organization Onboarding Wizard (`/organization-admin/setup`)** | `MISSING` | `organizations` & `organization_memberships` tables exist | `onboarding_progress` state machine, guided 7-step sidebar (`Hosting`, `Setup Users`, `Setup Groups`, `DNS Mapping`, `Email Migration`, `Email Access`, `All Set`), save & resume | P0 |
| **Custom Domains & DNS Readiness (TXT/MX/SPF/DKIM/DMARC)** | `MISSING` | None in DB/API yet | `domains`, `dkim_keys` tables, real DNS TXT/MX/SPF/DKIM/DMARC lookup service, encrypted DKIM key generation & rotation | P0 |
| **Employee Setup, CSV Bulk & Activation** | `PARTIALLY COMPLETED` | `employee_activations` table in `0001` | Individual employee creation + activation token APIs, CSV bulk upload/preview/row-validation, `/activate` page | P0 |
| **Automatic Provisioning Gate & Mailboxes/Aliases/Groups** | `MISSING` | None yet | `EMAIL_PROVISIONING_ENABLED` backend gate, `mailboxes` (1 personal per employee), `shared_mailboxes`, `mailbox_aliases`, `distribution_groups`, revocable IMAP/SMTP app passwords | P0 |
| **Email Migration** | `PARTIALLY COMPLETED` | Public `/migration` 3-step page | `migration_jobs`, `migration_mailbox_mappings`, IMAP/OAuth provider adapters, Rust worker checkpoint/retry/resume, `/organization-admin` migration wizard | P1 |
| **Email Infrastructure (Postfix/Dovecot/Rspamd/ClamAV)** | `MISSING` / `BLOCKED` (Public) | Local PostgreSQL + Redis running | Local Docker mail sandbox (`infrastructure/email/`), Postfix `pgsql` virtual maps, Dovecot LMTP/IMAPS, Rspamd/ClamAV; public delivery **BLOCKED** until approved VPS/PTR/port-25 | P1 |
| **Employee Webmail Workspace (3-Panel)** | `PARTIALLY COMPLETED` | `/user` shell with module sidebar & `TopNav` | 3-panel inbox, folders, compose, HTML sanitizer, attachments, threads, search, filters, signatures, scheduled send | P1 |
| **Productivity Suite (Calendar, Contacts, Tasks, Notes, Bookmarks, Collab)** | `MISSING` | Module links in `/user` sidebar | DB tables, REST APIs, and UI views for all 6 modules | P2 |
| **Billing Provider & Grace/Retention Jobs** | `MISSING` | `organization_subscriptions` table & lifecycle states | `BillingProvider` trait, mock/test provider, invoice generation, 7-day grace / restricted / 30-day retention worker | P2 |

---

## 2. Detailed Gaps & Dependencies for Immediate Implementation (P0)

To unlock the complete customer onboarding & email provisioning journey **without breaking any existing Phase 1 / Super Admin / Public Website work**:
1. **Database Migration `0003_onboarding_domains_mailboxes.sql`**:
   - Add `domains`, `dkim_keys`, `mailboxes`, `shared_mailboxes`, `mailbox_aliases`, `distribution_groups`, `distribution_group_members`, `organization_onboarding_progress`, `imap_app_passwords`.
   - Enforce `UNIQUE (organization_id, membership_id)` on personal `mailboxes` (1 personal mailbox per employee).
   - Enforce `domains.ownership_verified_at IS NOT NULL` before mailbox creation and `domains.mail_enabled = TRUE` only when `mx_ready AND spf_ready AND dkim_ready AND dmarc_ready`.
2. **Backend Services & APIs (`crates/infrastructure` + `apps/backend`)**:
   - Real DNS lookup verifier (`hickory-resolver` or `trust-dns` / system resolver) for TXT, MX, SPF, DKIM, DMARC.
   - Automatic `EMAIL_PROVISIONING_ENABLED` evaluator checking all 9 mandatory backend conditions.
   - Employee creation, single-use SHA-256 activation tokens, CSV bulk parser/validator, distribution groups, personal/shared mailbox + alias provisioning inside atomic quota transactions, and revocable IMAP/SMTP app passwords.
3. **Frontend UI (`apps/frontend`)**:
   - Guided Onboarding Wizard (`/organization-admin/setup`) with 7-step sidebar and save/resume.
   - Employee Activation page (`/activate`).
   - Super Admin onboarding & domain monitoring visibility in `apps/super-admin`.
