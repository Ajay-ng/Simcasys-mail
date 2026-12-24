# Simca Mail — Database Design (PostgreSQL + SQLx)

> **Status**: Planned (Phase 0) — Migrations will be created per phase starting in Phase 1.
> **Last Updated**: 2026-12-17

## 1. Core Design Conventions

- **Engine**: PostgreSQL 16+ accessed exclusively via **SQLx** parameterized queries (`sqlx::query!` / `sqlx::query_as!`).
- **Migrations**: Versioned SQLx migrations (`migrations/<timestamp>_<name>.sql`).
- **Keys & Timestamps**: `UUID` primary keys (`gen_random_uuid()` / UUIDv7), `TIMESTAMPTZ` for all timestamps (`created_at`, `updated_at`), `BIGINT` for byte counts and monetary minor units (cents).
- **Tenant Isolation Pattern**:
  - Every organization-owned table includes `organization_id UUID NOT NULL REFERENCES organizations(id)`.
  - Parent tables expose `UNIQUE (organization_id, id)` so child tables reference `FOREIGN KEY (organization_id, parent_id)`, preventing cross-tenant foreign-key references at the database level.
- **Soft Deletion & Retention**: `deleted_at TIMESTAMPTZ` on core recoverable entities (`organizations`, `mailboxes`, `domains`, `users`) with partial unique indexes (`WHERE deleted_at IS NULL`) and `legal_hold BOOLEAN NOT NULL DEFAULT false` where retention rules apply.

## 2. Schema Domains (Planned)

### Domain 1: Identity, Tenancy & Audit (Phase 1)
- `users`: `id`, `email` (unique login identifier), `password_hash` (Argon2id), `full_name`, `status`, `email_verified_at`, `created_at`, `updated_at`.
- `mfa_secrets`: `user_id` (PK/FK), `encrypted_totp_secret`, `recovery_codes_hash`, `enabled_at`.
- `sessions`: `id`, `user_id`, `active_organization_id` (nullable until org selected), `token_hash` (SHA-256), `refresh_token_hash`, `expires_at`, `revoked_at`, `ip_address`, `user_agent`.
- `organizations`: `id`, `name`, `slug` (unique), `status` (`active`, `grace_period`, `restricted`, `suspended`), `legal_hold`, `pooled_storage_used_bytes`, `created_at`, `deleted_at`.
- `organization_memberships`: `id`, `organization_id`, `user_id`, `role` (`owner`, `org_admin`, `employee`, or custom role FK), `status` (`pending_activation`, `active`, `suspended`), `joined_at`, `UNIQUE (organization_id, user_id)`.
- `roles` & `role_permissions`: Custom/built-in RBAC permissions scoped to `organization_id` (with `owner` protected from deletion/demotion).
- `employee_activations`: `id`, `organization_id`, `user_id`, `token_hash`, `expires_at`, `used_at`, `bulk_import_batch_id`.
- `audit_logs`: `id`, `organization_id` (nullable for platform-level Super Admin events), `actor_user_id`, `action`, `target_type`, `target_id`, `metadata_jsonb`, `ip_address`, `created_at` (append-only).

### Domain 2: Domains, Mailboxes & Provisioning (Phase 2)
- `domains`: `id`, `organization_id`, `domain_name` (unique active), `txt_verification_token`, `ownership_verified_at`, `mx_ready`, `spf_ready`, `dkim_ready`, `dmarc_ready`, `mail_enabled` (true only when ownership + all 4 DNS checks pass), `last_dns_check_at`.
- `dkim_keys`: `id`, `organization_id`, `domain_id`, `selector`, `public_key_pem`, `encrypted_private_key`, `is_active`, `created_at`, `rotated_at`.
- `mailboxes`: `id`, `organization_id`, `domain_id`, `membership_id` (`UNIQUE (organization_id, membership_id)` enforcing **1 personal mailbox per employee**), `local_part`, `email_address` (unique), `imap_password_hash`, `storage_used_bytes`, `per_mailbox_limit_bytes` (nullable), `status` (`active`, `suspended`, `archived`), `deleted_at`.
- `aliases`: `id`, `organization_id`, `domain_id`, `local_part`, `alias_address` (unique), `target_mailbox_id`, `status`.
- `distribution_groups` & `distribution_group_members`: `id`, `organization_id`, `domain_id`, `group_address`, `name`; members reference `membership_id`/`mailbox_id` within the same `organization_id` (internal members only).
- `mailbox_delegations`: `id`, `organization_id`, `mailbox_id`, `delegate_membership_id`, `access_type` (`delegation`, `compliance_audit`), `granted_by_user_id`, `expires_at`, `revoked_at`.

### Domain 3: Webmail & Delivery Metadata (Phase 3)
- `mail_folders`: `id`, `organization_id`, `mailbox_id`, `name`, `system_role` (`inbox`, `sent`, `drafts`, `spam`, `trash`, `archive`, `custom`), `uid_validity`.
- `mail_threads` & `mail_messages_meta`: `id`, `organization_id`, `mailbox_id`, `folder_id`, `thread_id`, `message_id_header`, `imap_uid`, `subject`, `snippet`, `sender`, `recipients_jsonb`, `has_attachments`, `is_read`, `is_starred`, `is_important`, `size_bytes`, `received_at`.
- `mail_attachments`: `id`, `organization_id`, `mailbox_id`, `message_meta_id`, `filename`, `content_type`, `size_bytes`, `storage_key`, `av_scan_status`.
- `mail_outbound_queue`: `id`, `organization_id`, `mailbox_id`, `idempotency_key` (unique per mailbox), `scheduled_at`, `status` (`queued`, `scheduled`, `sending`, `sent`, `deferred`, `bounced`, `failed`), `attempts`, `postfix_queue_id`, `last_error`.
- `mail_signatures` & `mail_filters`: Per-mailbox signatures, forwarding rules, and Sieve filter definitions.

### Domain 4: Subscription & Billing (Phase 4)
- `plans`: `id`, `code`, `name`, `monthly_price_cents`, `yearly_price_cents`, `max_mailboxes`, `pooled_storage_bytes`, `max_aliases_per_mailbox`, `max_domains`, `features_jsonb`, `is_active`.
- `subscriptions`: `id`, `organization_id` (unique active), `plan_id`, `billing_cycle` (`monthly`, `yearly`), `status` (`trialing`, `active`, `past_due`, `restricted`, `canceled`), `current_period_end`, `grace_ends_at`, `retention_ends_at`.
- `invoices`, `subscription_addons`, `billing_events` (`provider_event_id` unique for idempotency).

### Domain 5: Productivity & Collaboration (Phase 5)
- `calendars`, `calendar_events`, `event_attendees`, `calendar_shares`.
- `contacts`, `contact_groups`, `contact_group_members`.
- `tasks`, `task_comments`, `task_categories`.
- `notes`, `note_folders`, `note_attachments`.
- `bookmarks`, `bookmark_collections`.
- `team_channels`, `team_posts`, `team_comments`, `notifications`.
- `resource_shares`: Unified org-scoped sharing table `(organization_id, resource_type, resource_id, grantee_membership_id, permission)`.

### Async Outbox (Phase 2+)
- `outbox_jobs`: `id`, `organization_id`, `job_type`, `idempotency_key`, `payload_jsonb`, `status`, `attempts`, `max_attempts`, `run_after`, `locked_by`, `locked_at`, `last_error`.

## 3. Indexing & Concurrency Strategy
- Composite indexes always lead with `organization_id` (e.g., `(organization_id, mailbox_id, received_at DESC)`).
- Quota & seat checks use `SELECT ... FOR UPDATE` on `organizations` / `subscriptions` inside the provisioning transaction.
