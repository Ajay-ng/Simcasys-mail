# SIMCA MAIL — Neon `simca-mial` Database Migration Report

**Date:** 2026-12-19  
**Target Database:** Neon PostgreSQL project `simca-mial` (`neondb`, `public` schema, SSL `require`)  
**Migration Engine:** Rust + SQLx (`sqlx::migrate!("../../database/migrations")`)

---

## 1. New Database Connection Verification
- Verified `.env` `DATABASE_URL` and `DIRECT_URL` point to the new Neon project (`ep-delicate-pine-bn9z6xyr*.us-east-2.aws.neon.tech/neondb`).
- Verified initial state of `simca-mial` was empty (0 tables, `public` schema owned by `pg_database_owner`).
- Verified SSL connectivity and SQLx `PgPool` initialization without modifying `.env` or exposing credentials.

## 2. Existing Database Identified
- **Source Database:** Local PostgreSQL 16 `simca_mail` (`localhost:5432`) containing existing application data across 22 tables.
- Left source database intact (no drops, resets, or truncations).

## 3. Tables Discovered & Migrated (22 Application Tables + `_sqlx_migrations`)
1. `users`
2. `mfa_secrets`
3. `organizations`
4. `organization_roles`
5. `organization_memberships`
6. `sessions`
7. `password_resets`
8. `employee_activations`
9. `audit_logs`
10. `platform_roles`
11. `platform_admin_assignments`
12. `subscription_plans`
13. `organization_subscriptions`
14. `domains`
15. `dkim_keys`
16. `mailboxes`
17. `mailbox_aliases`
18. `distribution_groups`
19. `distribution_group_members`
20. `imap_app_passwords`
21. `organization_onboarding_progress`
22. `migration_jobs`

*(Note: Productivity modules such as Calendar, Contacts, Tasks, Notes, Bookmarks do not yet have tables in `database/migrations/` and were not fabricated.)*

## 4. SQLx Migration Files Applied
Applied via `cargo run -p simca-backend --bin migrate` (`sqlx::migrate!("../../database/migrations")`) and recorded in `_sqlx_migrations`:
1. `0001_identity_and_multi_tenancy.sql` (`success = t`)
2. `0002_plans_storage_and_super_admin_roles.sql` (`success = t`)
3. `0003_onboarding_domains_mailboxes.sql` (`success = t`)
4. `0004_onboarding_steps_and_migration_jobs.sql` (`success = t`)

- **Failed or skipped migrations:** None (0 failed, 0 skipped).

## 5. Data Migration & Record Count Comparison

| Table | Source (`simca_mail`) | Target (`simca-mial`) | Notes |
|---|---:|---:|---|
| `users` | 5 | 5 | Preserved UUIDs, Argon2id hashes, timestamps |
| `organizations` | 4 | 4 | Preserved |
| `organization_memberships` | 4 | 4 | Preserved |
| `domains` | 2 | 2 | Preserved |
| `dkim_keys` | 2 | 2 | Preserved |
| `organization_onboarding_progress` | 2 | 2 | Preserved |
| `subscription_plans` | 4 | 4 | Seeded by `0002` |
| `organization_subscriptions` | 2 | 2 | Mapped `plan_id` via `subscription_plans.code` FK |
| `platform_roles` | 1 | 1 | Seeded by `0002` |
| `sessions` | 5 | 5 | Preserved |
| `audit_logs` | 5 | 5 | Preserved |
| `password_resets` | 0 | 0 | 0 live rows |

## 6. SQLx & Application Configuration Updates
- Added SQLx migration runner binary: [migrate.rs](file:///Users/apple/Desktop/COM/Simca-Mail/apps/backend/src/bin/migrate.rs).
- Updated [start-backend.sh](file:///Users/apple/Desktop/COM/Simca-Mail/scripts/start-backend.sh) to stop overriding `DATABASE_URL` with `localhost:5432`, using `.env` instead.
- Updated [apps/worker/src/main.rs](file:///Users/apple/Desktop/COM/Simca-Mail/apps/worker/src/main.rs) to connect `simca-worker` to `DATABASE_URL` / `DIRECT_URL` with `SELECT 1` readiness check.
- Updated [.env.example](file:///Users/apple/Desktop/COM/Simca-Mail/.env.example) with safe placeholder `DATABASE_URL` and `DIRECT_URL`.
- Updated [phase1_auth_tests.rs](file:///Users/apple/Desktop/COM/Simca-Mail/crates/infrastructure/tests/phase1_auth_tests.rs) and [phase2_tenant_isolation_tests.rs](file:///Users/apple/Desktop/COM/Simca-Mail/crates/infrastructure/tests/phase2_tenant_isolation_tests.rs) to use `.env` `DATABASE_URL` (with `channel_binding=require` sanitized for SQLx).

## 7. Verification Results
- `cargo fmt` & `cargo clippy --workspace --all-targets`: **PASSED** (0 errors)
- `cargo test --workspace` against Neon `simca-mial`: **PASSED (8/8)**
  - `simca-domain` unit tests: 2/2 passed
  - `simca-infrastructure` unit tests: 3/3 passed
  - `phase1_auth_tests`: 2/2 passed
  - `phase2_tenant_isolation_tests`: 1/1 passed
- `apps/frontend`: `npm test` (**13/13 passed**), `npm run typecheck` (**PASSED**), `npm run build` (**PASSED**)
- Local services live verification:
  - `GET http://localhost:8081/healthz`: `200`
  - `GET http://localhost:8081/readyz`: `200`
  - `GET http://localhost:8081/api/v1/public/plans`: `200`
  - `POST http://localhost:8081/api/v1/auth/login`: `200`
  - `GET http://localhost:8081/api/v1/auth/me`: `200`
  - `GET http://localhost:3000/`: `200`

## 8. Remaining Issues
- None for database migration or local Neon integration. (Linux mail server daemons Postfix/Dovecot/Rspamd/ClamAV remain outside local macOS scope.)
