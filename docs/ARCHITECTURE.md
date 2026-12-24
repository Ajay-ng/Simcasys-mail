# Simca Mail — System Architecture

> **Status**: Planned (Phase 0) — No application code implemented yet.
> **Last Updated**: 2026-12-17

## 1. High-Level Topology

```text
┌─────────────────────────────┐      HTTPS (HttpOnly Cookie + CSRF)      ┌──────────────────────────────┐
│   Next.js Frontend (Web)    │ ───────────────────────────────────────► │   Rust / Axum API (api)      │
│ App Router · TS · HeroUI v3 │ ◄─────────────────────────────────────── │ REST /api/v1/* · SSE Events  │
└─────────────────────────────┘                                          └──────┬───────────┬───────────┘
                                                                                │           │
                     ┌──────────────────────────────────────────────────────────┘           │
                     ▼                                                                      ▼
          ┌─────────────────────┐      Transactional Outbox                      ┌──────────────────────┐
          │   PostgreSQL (DB)   │ ◄────────────────────────────────────────────► │  Rust Worker (worker) │
          │ SQLx · Multi-Tenant │                                                │ DNS · Jobs · Billing  │
          └──────────▲──────────┘                                                └──────────┬───────────┘
                     │ pgsql virtual maps                                                   │
                     │                                                                      ▼
┌────────────────────┴──────────────────────────────────────────┐                ┌──────────────────────┐
│              Linux / Docker Email Infrastructure              │                │        Redis         │
│  Postfix (25/587/465) ◄──► Rspamd + ClamAV (Milter)           │                │ Sessions · RateLimit │
│         │ LMTP                                                │                │ Pub/Sub · Locks      │
│         ▼                                                     │                └──────────────────────┘
│  Dovecot (IMAPS 993 / SASL) ──► mdbox/Maildir (/{org}/{mbx})  │
└───────────────────────────────────────────────────────────────┘
```

## 2. Frontend Architecture (`apps/frontend`)

- **Framework**: Next.js App Router, strict TypeScript (`strict: true`), HeroUI v3, Tailwind CSS v4.
- **Route Groups & Panels**:
  - `(auth)`: Login, MFA challenge, password reset, employee activation.
  - `user/` (`panels/user/`): Mail, Calendar, Contacts, Tasks, Notes, Bookmarks, Collaboration, Settings.
  - `organization-admin/` (`panels/organization-admin/`): Organization profile, Domains, Employees & CSV import, Mailboxes/Aliases/Groups, Quotas, Billing, Audit Logs.
  - `admin/` (`panels/admin/`): Tenants, Domains, Mailboxes, Plans, Revenue, Mail & Storage Monitoring, Abuse, Support, Settings, Audit Logs.
- **Component Boundaries**: Server Components by default; `'use client'` only for interactive islands (rich mail composer, calendar grid, drag/drop, tables with client filters).
- **API & Validation**: Typed `fetch` client (`credentials: 'include'`) with normalized error handling; Zod schemas for client UX validation (server remains source of truth).
- **UI States**: Every view implements loading skeletons, error banners with retry, empty states, and success feedback.

## 3. Backend Architecture (`apps/backend`, `apps/worker`, `crates/`)

- **Cargo Workspace**:
  - `apps/backend`: Axum HTTP server, Tower middleware (`RequestId`, `Trace`, `Timeout`, `Cors`, security headers, rate limiting), extractors (`AuthUser`, `TenantContext`, `SuperAdminUser`), `/api/v1/{auth,admin,organization-admin,user}/*` handlers.
  - `apps/worker`: Tokio background worker polling `outbox_jobs` and running scheduled jobs under distributed locks.
  - `crates/domain`: Pure domain entities, RBAC permission matrix, quota rules, `AppError`.
  - `crates/infrastructure`: SQLx repositories, Redis client, Dovecot IMAPS/LMTP client, Postfix queue/health adapter, Rspamd/ClamAV integration, S3-compatible storage client, payment adapter trait.

## 4. Multi-Tenant & Organization Switching Architecture

- **Multi-Org Memberships**: A user can belong to multiple organizations via `organization_memberships`.
- **Active Org Context**: Stored server-side in the authenticated session (`active_organization_id`), never trusted from frontend request bodies or query parameters.
- **Org Switching**: `POST /api/v1/auth/switch-organization` verifies active membership in PostgreSQL, rotates/updates the server-side session's `active_organization_id`, emits an audit event, and returns the updated session context.
- **Data Isolation**: Every tenant-owned query, Redis key (`simca:v1:org:{org_id}:*`), mailbox path (`/{org_id}/{mailbox_id}/`), and object storage key (`/{org_id}/...`) is scoped by `organization_id`.

## 5. Storage & Attachment Abstraction

- **Mailbox Storage**: Managed by Dovecot (`mdbox` or `Maildir`) partitioned by `/{org_id}/{mailbox_id}/`.
- **Object Storage Abstraction** (`StorageBackend` trait): Handles compose temp attachments, note/task attachments, CSV bulk-import files, and organization assets. Uses MinIO (S3-compatible) in local Docker dev and Azure Blob / S3-compatible in production.
- **Quota Accounting**: Organization pooled storage (`used_bytes <= pooled_quota_bytes`) combines mailbox usage (synced from Dovecot) and object storage usage, plus optional `per_mailbox_limit_bytes`.

## 6. Notifications Architecture

- **Real-Time In-App**: Axum SSE endpoint (`/api/v1/workspace/events`) subscribed to Redis Pub/Sub channel `simca:v1:org:{org_id}:user:{user_id}:events` for new mail, calendar reminders, @mentions, task assignments, and admin alerts.
- **Email Notifications**: System transactional emails (employee activation, password reset, billing grace/expiration notices) queued via `outbox_jobs`.

## 7. Subscription & Billing Architecture

- Modular `BillingProvider` trait (payment provider kept configurable until explicitly approved).
- Plan limits enforced atomically in PostgreSQL (`max_mailboxes`, `pooled_storage_bytes`, `max_aliases_per_mailbox`, `max_domains`, feature flags).
- Lifecycle: `trialing` → `active` → `past_due` (7-day grace) → `restricted` (outbound/new provisioning blocked, inbound preserved or policy-gated) → `archived`/`retained` (30-day retention subject to legal hold) → `canceled`.
