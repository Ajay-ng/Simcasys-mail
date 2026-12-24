---
name: postgresql-sqlx
description: >-
  Designs PostgreSQL schemas, versioned SQLx migrations, parameterized queries,
  indexes, and transactions for Simca Mail. Use when creating tables, modifying
  columns, writing repository queries, optimizing slow SQL, or managing concurrency.
---

# PostgreSQL & SQLx Skill

## When to Use
Use this skill whenever designing database schemas, writing SQLx migrations, implementing repository queries, or tuning PostgreSQL performance.

## Engineering Rules
- Use **PostgreSQL** and **SQLx** exclusively for relational persistence.
- **Always use parameterized queries** (`sqlx::query!`, `sqlx::query_as!`, or `sqlx::query(...).bind(...)`). Never interpolate or concatenate user input into SQL strings.
- All schema changes must be delivered as versioned **SQLx migrations** (`migrations/<timestamp>_<name>.sql`). Never modify the database schema manually.
- Every tenant-owned table must include `organization_id` (or a strict FK chain to an `organization_id`-scoped parent) and enforce it in queries and constraints.

## Recommended Implementation Patterns
- **Primary Keys & Timestamps**: Use `UUID` (`gen_random_uuid()` or UUIDv7) for external-facing IDs and `TIMESTAMPTZ` (`now()`) for all timestamps.
- **Indexing Strategy**:
  - Create composite indexes leading with `(organization_id, ...)` for tenant-scoped queries (e.g., `(organization_id, mailbox_id, created_at DESC)`).
  - Use partial indexes for soft-deleted or active records (e.g., `WHERE deleted_at IS NULL`).
- **Transactions & Concurrency**:
  - Wrap multi-step mutations (e.g., creating a mailbox + incrementing org seat count, updating storage quota, recording audit log) in `pool.begin().await?` ... `tx.commit().await?`.
  - Use `SELECT ... FOR UPDATE` or atomic `UPDATE ... WHERE used_bytes + $1 <= quota_bytes` to prevent quota race conditions.
- **Offline SQLx**: Keep `.sqlx/` query metadata updated (`cargo sqlx prepare`) if offline builds are enabled in CI.

## Security Considerations
- Enforce tenant isolation in every `SELECT`, `UPDATE`, and `DELETE` (`WHERE id = $1 AND organization_id = $2`).
- Consider PostgreSQL Row-Level Security (RLS) as defense-in-depth for core tenant tables.
- Store sensitive credentials (e.g., DKIM private keys, external OAuth tokens) encrypted at the application layer before persisting.

## Testing Requirements
- Run migrations cleanly against a fresh PostgreSQL instance (`sqlx migrate run`).
- Write PostgreSQL integration tests (`#[sqlx::test]`) verifying constraints, uniqueness, transactions, and cross-tenant query isolation.

## Common Mistakes to Avoid
- Forgetting `AND organization_id = $org_id` on `UPDATE`/`DELETE` by primary key (classic IDOR).
- Running `ALTER TABLE` locks without considering production table size.
- Using `FLOAT`/`REAL` for billing amounts (always use integer minor units like `BIGINT` cents or `NUMERIC`).

## Official Documentation
- [PostgreSQL Documentation](https://www.postgresql.org/docs/current/)
- [SQLx Crate Documentation](https://docs.rs/sqlx/latest/sqlx/)
