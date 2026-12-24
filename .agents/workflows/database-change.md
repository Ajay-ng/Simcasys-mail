# Workflow: Database Change (`database-change`)

## Purpose
Design, review, and validate PostgreSQL schema changes via versioned SQLx migrations while protecting data integrity, performance, and multi-tenant isolation.

## Required Inputs
- Description of required data model change.
- Affected queries, services, and estimated table growth/volume.

## Step-by-Step Process
1. Inspect existing migrations and schema in PostgreSQL/SQLx.
2. Design the versioned migration (`migrations/<timestamp>_<name>.sql`) with explicit constraints (`NOT NULL`, `FOREIGN KEY`, `UNIQUE`, `CHECK`).
3. Ensure tenant-owned tables include `organization_id` and composite indexes leading with `organization_id` where appropriate.
4. Evaluate locking impact (e.g., `CREATE INDEX CONCURRENTLY` considerations for large tables, avoiding full-table rewrites) and data backfill safety.
5. Define a rollback/recovery strategy for the migration.
6. Update SQLx queries (parameterized only) and run `cargo sqlx prepare` if offline mode is used.
7. Test migration execution from scratch and write PostgreSQL integration tests (`#[sqlx::test]`).

## Required Checks
- All queries remain 100% parameterized (zero SQL string concatenation).
- Cross-tenant foreign keys are impossible (composite FKs or verified org consistency).
- Migration applies cleanly on a fresh database and existing seeded database.

## Expected Outputs
- Versioned SQLx migration file(s).
- Updated repository queries and PostgreSQL integration tests.
- Risk & rollback assessment.

## Conditions Requiring Human Approval
- Dropping tables or columns, or altering column types with potential data loss.
- Running migrations against staging or production databases.
