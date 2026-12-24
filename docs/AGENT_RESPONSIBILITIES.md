# Simca Mail — Agent Responsibilities & Cross-Panel Governance

> **Last Updated**: 2026-12-18

## 1. Mandatory Cross-Panel Rule

**Every specialist agent works across all three panels** (**Super Admin**, **Organization Admin**, **Employee Workspace**). No specialist is siloed to a single panel.

| Specialist | Super Admin | Organization Admin | Employee Workspace | Core Ownership |
| :--- | :---: | :---: | :---: | :--- |
| **Principal Architect** | Yes | Yes | Yes | Module boundaries, scalability, ADRs, API/data flow |
| **Engineering Manager** | Yes | Yes | Yes | Coordination, task breakdown, dependencies, standards |
| **Frontend Engineer** | Yes | Yes | Yes | Next.js App Router, HeroUI v3, Tailwind v4, state & tests |
| **UI/UX Designer** | Yes | Yes | Yes | Design system, workflows, responsive & accessibility UX |
| **Backend Engineer** | Yes | Yes | Yes | Rust/Axum/Tokio APIs, services, workers, transactions |
| **Database Engineer** | Yes | Yes | Yes | PostgreSQL schemas, SQLx migrations, indexes, tenant FKs |
| **Email Infrastructure Engineer** | Yes | Yes | Yes | Postfix, Dovecot, Rspamd, ClamAV, DNS/DKIM/SPF/DMARC |
| **Security Engineer** | Yes | Yes | Yes | Auth, RBAC, tenant isolation, XSS/SSRF/IDOR, audit logs |
| **QA Engineer** | Yes | Yes | Yes | Vitest/RTL, Playwright E2E, Rust/DB & cross-tenant tests |
| **DevOps Engineer** | Yes | Yes | Yes | Docker, CI/CD, observability, backups (no prod deploy without approval) |
| **Product Domain Analyst** | Yes | Yes | Yes | Requirements, user journeys, business rules, acceptance criteria |

## 2. 10-Step Panel Feature Workflow

1. **Product Analysis** (`product-domain-analyst`): User journeys, business rules, permissions, acceptance criteria.
2. **Architecture Review** (`architect`): Module boundaries, data flow, reusability, scalability.
3. **UI/UX Design** (`ui-ux-designer`): Layout, navigation, responsive breakpoints, loading/empty/error states.
4. **Frontend Implementation** (`frontend-engineer`): Shared primitives + feature modules + panel integration.
5. **Backend Implementation** (`backend-engineer`): Handlers, services, validation, transactions, workers.
6. **Database Implementation** (`database-engineer`): Versioned SQLx migrations, composite tenant FKs, indexes.
7. **Security Review** (`security-engineer`): Auth, RBAC, tenant isolation, input/output safety, audit logs.
8. **Integration** (`frontend-engineer` + `backend-engineer`): End-to-end typed API connection.
9. **Testing** (`qa-engineer`): Unit, integration, E2E, permission, cross-tenant, and responsive tests.
10. **Final Review** (`engineering-manager` + `architect`): Acceptance criteria, docs, and `PROJECT_PROGRESS.md` verified.

## 3. Collaboration & Ownership Rules

- Inspect existing code and `docs/` before starting any task.
- Coordinate shared file changes (e.g., `Cargo.toml`, `client.ts`, `migrations/`) through the Engineering Manager.
- Never silently change an API contract or shared DB model without notifying affected agents and updating `docs/API_DESIGN.md` / `docs/DATABASE_DESIGN.md`.
