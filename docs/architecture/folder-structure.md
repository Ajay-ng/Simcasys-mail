# SIMCA MAIL — Architecture & Folder Structure

SIMCA MAIL is a **Multi-Tenant Modular Monolith** structured as a monorepo.

## Repository Layout

```text
Simca-Mail/
├── apps/
│   ├── backend/          # Rust + Axum + Tokio REST API (routes, extractors, middleware)
│   ├── worker/           # Rust background worker (queued/retryable outbound SMTP delivery)
│   ├── frontend/         # Next.js App Router customer app (Website, Org Admin, Mail, Profile)
│   └── super-admin/      # Isolated Next.js Private Super Admin app
├── crates/
│   ├── domain/           # Pure domain models, RBAC permissions, AppError
│   └── infrastructure/   # SQLx PostgreSQL repositories, DNS verification, Argon2id, SMTP
├── database/
│   └── migrations/       # Versioned SQLx PostgreSQL migrations (0001–0010)
├── infrastructure/
│   └── mail/             # Linux Postfix & Dovecot configuration templates
├── docs/
│   └── architecture/     # Architecture & dependency boundary documentation
└── scripts/              # Local startup & development helper scripts
```

## Frontend Modular Structure (`apps/frontend/src/`)

- `app/` — Next.js App Router entry points (`/`, `/login`, `/register`, `/admin`, `/organization-admin`, `/mail`, `/profile`).
- `features/` — Self-contained business feature modules (e.g., `features/profile/` owning `components/`, `services/`, `schemas/`, `types/`).
- `panels/` — Panel shells (`organization-admin/`, `user/`).
- `components/ui/` — Shared shadcn/ui + Radix primitives (`Button`, `Input`, `Card`, `Dialog`, `AlertDialog`, `DropdownMenu`, `Table`, `Avatar`, `Switch`, `Badge`).
- `components/layout/` — Shared navigation & layout (`TopNav`, `PublicHeader`, `PublicFooter`).
- `providers/` — `ThemeProvider` (light/dark/system) & `ToastProvider` (Sonner + pause-on-hover).
- `lib/` — Typed API client (`lib/api/client.ts`) and utilities (`lib/utils.ts`).

## Dependency Rules

1. **Backend**: `domain` has zero dependencies on HTTP (`axum`) or database (`sqlx`). `infrastructure` implements persistence/SMTP/DNS. `backend` and `worker` orchestrate `domain` + `infrastructure`.
2. **Frontend**: `app/` routes compose `features/` and `panels/`. Feature modules may use `components/ui/`, `lib/`, and `providers/`. Shared UI primitives never import business features.
3. **Multi-Tenancy**: Every tenant-scoped request derives `organization_id` and `user_id` exclusively from `AuthenticatedSession` / `TenantContext` on the Rust backend.
