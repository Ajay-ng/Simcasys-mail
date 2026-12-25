# Simca Mail — Folder Structure & Ownership

> **Last Updated**: 2026-12-18

## 1. Monorepo Overview

```text
simca-mail/
├── apps/
│   ├── frontend/          # Public Website & Customer App (:3000) — Next.js App Router, HeroUI v3, Tailwind v4
│   │   └── src/
│   │       ├── app/       # (auth)/, organization-admin/, user/, help/, migration/, contact/, legal/
│   │       ├── panels/    # organization-admin/, user/
│   │       ├── features/  # Domain feature modules
│   │       ├── components/# Shared reusable UI primitives
│   │       ├── shared/    # Cross-cutting utilities & constants
│   │       ├── services/  # Centralized API clients
│   │       ├── hooks/     # Shared React hooks
│   │       ├── types/     # Shared TypeScript types
│   │       ├── utils/     # Pure helpers
│   │       └── config/    # App configuration
│   ├── super-admin/       # Separate Private Super Admin App (:3001) — Next.js App Router, shadcn/ui, Tailwind v4
│   │   └── src/
│   │       ├── app/       # / (SuperAdminPanel), /login (private Super Admin login)
│   │       └── panels/super-admin/ # SuperAdminPanel.tsx, SuperAdminRoleManager.tsx, SuperAdminPlanManager.tsx
│   ├── mail/              # Dedicated Independent Mail App (:3002) — Next.js App Router, shadcn/ui, Tailwind v4
│   │   └── src/
│   │       ├── app/       # / (MailShell), /login (shared auth login)
│   │       ├── features/mail/ # FolderSidebar, MessageList, MessageViewer, lazy ComposeModal, MailShell
│   │       └── lib/       # api/client.ts (AbortController + refresh coalescing), sanitize-email-html.ts
│   ├── backend/           # Rust, Axum, Tokio HTTP API server (:8081)
│   └── worker/            # Rust Tokio background job worker
├── crates/
│   ├── domain/            # Pure domain models, RBAC, AppError
│   ├── application/       # Use-case orchestration (added as needed)
│   ├── infrastructure/    # SQLx repositories, Redis, crypto, mail/storage adapters
│   └── shared/            # Shared Rust utilities (added as needed)
├── packages/              # Shared frontend packages (added as needed)
├── database/
│   └── migrations/        # Canonical versioned PostgreSQL SQLx migrations
├── infrastructure/        # Docker, Postfix, Dovecot, Rspamd, ClamAV configs
├── tests/                 # Cross-system integration, E2E, security suites
├── docs/                  # Architecture, DB, API, security, naming & progress docs
└── scripts/               # Automation & dev scripts
```

## 2. Directory Responsibilities & Ownership

| Directory | Responsibility | Owner Agent(s) | Dependencies |
| :--- | :--- | :--- | :--- |
| `apps/frontend/src/app/` | Next.js App Router entrypoints: `(auth)`, `admin/`, `organization-admin/`, `user/` | `frontend-engineer`, `ui-ux-designer` | `panels/`, `components/` |
| `apps/frontend/src/panels/` | Panel boundaries: `admin/`, `organization-admin/`, `user/` | `frontend-engineer`, `ui-ux-designer`, `architect` | `features/`, `components/`, `shared/` |
| `apps/frontend/src/features/` | Reusable domain feature modules | `frontend-engineer`, `architect` | `components/`, `services/`, `types/` |
| `apps/frontend/src/components/` | Panel-agnostic reusable UI primitives | `frontend-engineer`, `ui-ux-designer` | HeroUI v3, Tailwind v4 |
| `apps/backend/` | Axum HTTP server, extractors, middleware, `/api/v1/{auth,admin,organization-admin,user}` | `backend-engineer`, `security-engineer` | `crates/domain`, `crates/infrastructure` |
| `apps/worker/` | Tokio background job runner | `backend-engineer`, `email-infrastructure-engineer` | `crates/domain`, `crates/infrastructure` |
| `crates/domain/` | Pure domain entities, RBAC policies, quota rules, `AppError` | `architect`, `backend-engineer` | `serde`, `uuid`, `thiserror` |
| `crates/infrastructure/` | SQLx repositories, Redis, crypto, Dovecot/Postfix/storage adapters | `backend-engineer`, `database-engineer` | `crates/domain`, `sqlx`, `redis` |
| `database/migrations/` | Canonical versioned PostgreSQL SQLx migrations | `database-engineer` | PostgreSQL |
| `docs/` | Persistent architecture, DB, API, security, naming & progress docs | `engineering-manager`, All | None |
