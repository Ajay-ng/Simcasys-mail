---
name: redis-background-workers
description: >-
  Implements Redis caching, distributed locks, rate limiting, and resilient Rust
  background workers with retries, idempotency, and job monitoring. Use when
  offloading async tasks such as DNS verification, mail indexing, quota sync,
  webhooks, or scheduled jobs.
---

# Redis & Background Workers Skill

## When to Use
Use this skill whenever implementing Redis caching, rate limiting, job queues, or scheduled background workers in Rust.

## Engineering Rules
- Use **Redis** and **Rust background workers** (Tokio tasks / worker binaries) for async processing.
- Every background job must be **idempotent**—safe to retry after a crash or network failure without duplicating emails, charges, or database rows.
- Every tenant-scoped job must include `organization_id` and re-verify tenant/resource state in PostgreSQL before executing.
- Namespace all Redis keys consistently (e.g., `simca:v1:org:{org_id}:...` or `simca:v1:ratelimit:...`).

## Recommended Implementation Patterns
- **Job Enqueueing (Transactional Outbox / Reliable Queue)**:
  - For critical jobs tied to DB state changes (e.g., provisioning a mailbox, sending welcome/verification emails, billing state transitions), write an outbox record in PostgreSQL inside the same DB transaction or enqueue reliably with reconciliation.
- **Retry & Backoff**:
  - Use exponential backoff with jitter for transient failures (DNS lookup timeouts, temporary SMTP/IMAP errors, external billing webhooks).
  - Route permanently failed jobs after `max_attempts` to a dead-letter queue/table with structured error context for operator inspection.
- **Scheduled Jobs**:
  - Use distributed Redis locks (`SET key token NX PX ttl`) or DB advisory locks so scheduled jobs (daily quota reconciliation, DNS re-verification, trial expiration, cleanup) run on only one worker instance at a time.
- **Graceful Shutdown**: Listen for `SIGTERM`/`SIGINT` in Tokio workers, stop claiming new jobs, and finish in-flight jobs within a bounded shutdown timeout.

## Security Considerations
- Never store unencrypted secrets or raw passwords in Redis job payloads.
- Do not rely on Redis alone as the source of truth for billing, quotas, or permissions—PostgreSQL is the durable source of truth.

## Testing Requirements
- Test worker idempotency (running the same job twice produces the same final state).
- Test retry/dead-letter behavior on simulated transient and permanent errors.

## Common Mistakes to Avoid
- Enqueueing a Redis job before the PostgreSQL transaction commits (worker wakes up and can't find the row).
- Running cron-like loops in multiple API replicas without distributed locking (causing duplicate emails/charges).
- Unbounded `KEYS *` scans in production Redis.

## Official Documentation
- [Redis Documentation](https://redis.io/docs/latest/)
- [Tokio Graceful Shutdown](https://tokio.rs/tokio/topics/shutdown)
