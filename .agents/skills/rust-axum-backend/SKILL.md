---
name: rust-axum-backend
description: >-
  Builds backend services and REST APIs in Rust using Axum, Tokio, Tower
  middleware, structured error handling, and server-side validation. Use when
  creating or modifying Rust API routes, extractors, middleware, domain services,
  or application state.
---

# Rust & Axum Backend Skill

## When to Use
Use this skill whenever implementing HTTP endpoints, middleware, extractors, domain services, or configuration in Simca Mail's Rust backend.

## Engineering Rules
- Use **Rust**, **Axum**, and **Tokio** with a clean layered structure:
  - `routes/` & `handlers/` (HTTP transport, request extraction, response serialization)
  - `middleware/` & `extractors/` (auth, tenant context, rate limiting, request ID)
  - `services/` (business logic, RBAC, quota checks, orchestration)
  - `repositories/` (SQLx database access)
  - `domain/` (entities, value objects, domain errors)
- Validate all incoming request payloads (DTOs) on the server before invoking domain logic.
- Never block the Tokio async runtime with synchronous I/O or CPU-heavy work; use `tokio::task::spawn_blocking` if unavoidable (e.g., Argon2 password hashing).

## Recommended Implementation Patterns
- **AppState**: Share `PgPool`, `RedisPool`, config, and mailer/service clients via `Arc<AppState>` or `State<AppState>` with cheap clones.
- **Custom Extractors**: Implement `FromRequestParts` for `AuthUser` and `TenantContext` so handlers receive verified `(user_id, organization_id, role)` automatically—making it impossible to forget auth/tenant checks.
- **Unified Error Type**: Define an `AppError` enum implementing `IntoResponse` that maps domain errors (`NotFound`, `Forbidden`, `Validation`, `Conflict`, `QuotaExceeded`, `RateLimited`, `Internal`) to consistent JSON error responses without leaking internal SQL/stack details.
- **Tower Middleware**: Layer `TraceLayer`, `RequestIdLayer`, `TimeoutLayer`, strict `CorsLayer`, and security headers cleanly.

## Security Considerations
- Derive `organization_id` strictly from `AuthUser` / `TenantContext` (verified membership in DB/session), never from JSON body or query params unless the user is a verified Super Admin performing an audited cross-tenant action.
- Redact secrets, tokens, passwords, and private keys from `Debug` implementations and `tracing` logs.
- Enforce request body size limits (`DefaultBodyLimit`) and upload streaming limits.

## Testing Requirements
- Unit tests for domain logic, validators, and error mapping (`cargo test`).
- Axum router integration tests (`tower::ServiceExt::oneshot` or `axum-test` / `reqwest` against ephemeral test server) backed by a real PostgreSQL test database.

## Common Mistakes to Avoid
- Using `.unwrap()` or `.expect()` in request handlers (always propagate with `?` into `AppError`).
- Performing `std::fs` or synchronous password hashing directly on Tokio worker threads.
- Returning raw `sqlx::Error` messages to API clients.

## Official Documentation
- [Axum Documentation](https://docs.rs/axum/latest/axum/)
- [Tokio Documentation](https://tokio.rs/tokio/tutorial)
- [Tower Documentation](https://docs.rs/tower/latest/tower/)
