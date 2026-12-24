# Simca Mail — Email Migration

> **Last Updated**: 2026-12-18

## 1. Public & Authenticated Flows
- **Public Page**: `/migration` explains the 3-step migration process (*Choose your plan*, *Connect your domain*, *Migrate your data*) and safety guarantees.
- **Onboarding Step 5 & Org Admin**: `GET/POST /api/v1/organization-admin/migrations` persists `migration_jobs` in PostgreSQL (`0004_onboarding_steps_and_migration_jobs.sql`).

## 2. Security & Entitlements
- `create_migration_job` enforces `sub.migration_enabled` on the backend before queueing any job.
- Source credentials are never returned in API responses or logs.
- Source mailbox data is never deleted automatically, and MX records are never modified without explicit customer action.
