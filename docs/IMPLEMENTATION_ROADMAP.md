# Simca Mail — Implementation Roadmap

> **Status**: Phase 0 Complete (Awaiting Approval to Begin Phase 1)
> **Last Updated**: 2026-12-17

## Phase 0 — Architecture and Foundation *(Current)*
- **Objectives**: Inspect workspace, finalize architecture, DB/API/Security/Email plans, and establish `docs/` knowledge base.
- **Deliverables**: `AGENTS.md`, `.agents/`, and all 10 `docs/*.md` planning documents.
- **Gate**: User approval of plan and unresolved decisions.

## Phase 1 — Identity and Multi-Tenancy
- **Objectives**: Establish monorepo, local Docker dev (PostgreSQL, Redis), auth, sessions, RBAC, and multi-org switching.
- **Backend**: Cargo workspace (`apps/api`, `crates/domain`, `crates/infra`), Argon2id + TOTP MFA, HttpOnly/refresh sessions, `AuthUser` & `TenantContext` extractors, org switching, Owner protection, audit logs.
- **Frontend**: Next.js App Router (`apps/web`), HeroUI v3 + Tailwind v4 theme, `(auth)` pages, base shells for Employee/Org Admin/Super Admin, org switcher, member/role UI.
- **Database**: `users`, `sessions`, `mfa_secrets`, `organizations`, `organization_memberships`, `roles`, `role_permissions`, `employee_activations`, `audit_logs`.
- **Testing**: `#[sqlx::test]` constraint & isolation tests, Axum auth/RBAC tests, Vitest/RTL, Playwright login & org-switch E2E.
- **Deliverables**: Bootable local stack + verified multi-tenant identity foundation.

## Phase 2 — Organization and Domain Management
- **Objectives**: Org profiles, custom domain TXT verification, MX/SPF/DKIM/DMARC readiness, employee creation + CSV bulk import, mailbox/alias/group provisioning.
- **Backend**: `apps/worker` + `outbox_jobs`, DNS verifier, encrypted DKIM key generator, CSV bulk importer, `/api/v1/org/{domains,employees,mailboxes,aliases,groups}`.
- **Frontend**: Org Admin Domain DNS wizard, Employee & CSV Bulk Import UI, Mailbox/Alias/Group management.
- **Database**: `domains`, `dkim_keys`, `mailboxes`, `aliases`, `distribution_groups`, `distribution_group_members`, `mailbox_delegations`, `outbox_jobs`.
- **Testing**: DNS state-machine tests, 1-mailbox-per-employee constraint tests, CSV validation tests, cross-tenant domain/mailbox tests.
- **Deliverables**: Org Admin domain & mailbox provisioning pipeline.

## Phase 3 — Email Infrastructure and Webmail
- **Objectives**: Postfix/Dovecot/Rspamd/ClamAV integration and full Employee Business Email workspace.
- **Backend**: Dovecot IMAPS bridge, Postfix submission/outbound queue (`Idempotency-Key`, scheduled send, bounce tracking), HTML sanitizer, ClamAV attachment scan, SSE notifications.
- **Frontend**: 3-pane Business Email UI (Inbox, Sent, Drafts, Spam, Trash, Archive, Custom Folders, Search, Threads, Compose, CC/BCC, Reply/Forward, Signatures, Filters/Rules, Forwarding).
- **Database**: `mail_folders`, `mail_threads`, `mail_messages_meta`, `mail_attachments`, `mail_outbound_queue`, `mail_signatures`, `mail_filters`.
- **Testing**: Isolated Docker SMTP/LMTP/IMAPS send/receive tests, ClamAV EICAR test, HTML XSS sanitization tests, Playwright webmail E2E.
- **Deliverables**: Working end-to-end email in isolated sandbox + webmail UI.

## Phase 4 — Subscription and Billing
- **Objectives**: Plan limits, pooled org + optional per-mailbox storage quotas, billing lifecycle (7-day grace, restricted service, 30-day retention).
- **Backend**: `BillingProvider` trait, atomic seat/storage enforcement, webhook idempotency, scheduled grace/retention worker jobs.
- **Frontend**: Org Admin Billing & Quota dashboard, Super Admin Plan & Revenue manager.
- **Database**: `plans`, `subscriptions`, `invoices`, `subscription_addons`, `billing_events`.
- **Testing**: Concurrent seat-limit race tests, downgrade validation, webhook replay tests, grace/retention state transitions.
- **Deliverables**: Enforced SaaS billing & quota system.

## Phase 5 — Productivity and Collaboration
- **Objectives**: Calendar, Contacts, Tasks, Notes, Bookmarks, Team Collaboration, and unified notifications.
- **Backend**: `/api/v1/workspace/{calendar,contacts,tasks,notes,bookmarks,collaboration}`, ICS invites, mail-to-task, SSRF-safe bookmark fetcher, org-scoped `resource_shares`.
- **Frontend**: Employee Workspace views for all 6 modules + notification center.
- **Database**: Productivity & collaboration tables + `resource_shares`, `notifications`.
- **Testing**: SSRF negative tests, sharing permission tests, cross-tenant isolation tests, Playwright E2E.
- **Deliverables**: Complete Productivity & Collaboration suite.

## Phase 6 — Super Admin and Production Readiness
- **Objectives**: Super Admin monitoring/abuse/support tools, full security/email/performance audits, backup/restore drills, and deployment readiness.
- **Testing**: Full `security-audit.md`, `email-infrastructure-review.md`, `test-project.md`, and `release-review.md` gates.
- **Deliverables**: Production-ready Simca Mail platform (Azure/public mail deployment only after explicit approval).
