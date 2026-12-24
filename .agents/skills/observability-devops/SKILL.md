---
name: observability-devops
description: >-
  Configures Docker environments, CI/CD pipelines, structured logging, metrics,
  tracing, alerting, and backup/recovery for Simca Mail. Use when setting up
  containers, deployment plans, health checks, or monitoring.
---

# Observability & DevOps Skill

## When to Use
Use this skill whenever configuring Docker, CI/CD, logging, metrics, tracing, health checks, backups, or deployment/rollback architecture.

## Engineering Rules
- **Do not deploy or modify production infrastructure without explicit user approval.**
- Use **Docker** for reproducible local development and containerized builds; plan **Linux-based email infrastructure** and future **Azure** deployment cleanly.
- Never bake secrets into Docker images or commit `.env` files with real credentials.
- Run application containers as non-root users with minimal base images.

## Recommended Implementation Patterns
- **Structured Logging & Tracing**:
  - Use Rust `tracing` + `tracing-subscriber` outputting JSON logs in production with `request_id`, `organization_id` (when scoped), `user_id` (opaque ID, never email/PII where avoidable), `latency_ms`, and `status`.
  - Provide `/healthz` (liveness) and `/readyz` (readiness checking PostgreSQL + Redis connectivity) endpoints.
- **Metrics & Alerting**:
  - Track HTTP request rate/latency/5xx errors, PostgreSQL pool saturation, Redis queue depth & dead-letter counts, Postfix deferred queue size, Rspamd reject/spam rates, and disk/storage usage.
- **CI/CD Quality Gates**:
  - Lint & format (`cargo fmt --check`, `cargo clippy -- -D warnings`, `eslint`, `tsc --noEmit`).
  - Run unit, PostgreSQL integration, Vitest, and Playwright tests.
  - Validate SQLx migrations apply cleanly from scratch.
- **Backup & Recovery**:
  - Automate PostgreSQL continuous archiving / PITR + encrypted daily snapshots, and incremental backups of Dovecot mailbox storage.
  - Document RPO/RTO targets and run periodic restore verification in non-production environments.

## Security Considerations
- Restrict internal metrics/admin/Rspamd controller ports to private networks—never expose them publicly.
- Scrub `Authorization`, `Cookie`, `Set-Cookie`, and password fields from all logs and traces.

## Testing Requirements
- Verify `docker compose` local stack boots cleanly and passes health checks.
- Verify backup restore scripts on a test database before relying on them.

## Common Mistakes to Avoid
- Logging full HTTP request/response bodies (leaks passwords, session cookies, and email contents).
- Running `latest` mutable image tags in production manifests.
- Deploying without a tested rollback plan for both code and database migrations.

## Official Documentation
- [Docker Documentation](https://docs.docker.com/)
- [Tracing Crate Documentation](https://docs.rs/tracing/latest/tracing/)
