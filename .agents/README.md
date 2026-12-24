# Simca Mail — Antigravity Agent System

This directory contains the specialized multi-agent engineering configuration for **Simca Mail** (Business Email Hosting and Productivity SaaS).

## Directory Structure

```text
.agents/
├── README.md          # This guide
├── agents/            # Specialist engineering role definitions
├── skills/            # Reusable, stack-specific technical skills (SKILL.md)
└── workflows/         # Standardized engineering procedures
```

## How the System Works

1. **Global Rules (`AGENTS.md`)**: Located at the repository root and always active. Enforces the mandatory tech stack, 18 global engineering rules, multi-tenant security requirements, and the 10-step feature process.
2. **Specialist Agents (`.agents/agents/*.md`)**: Role definitions with clear ownership, responsibilities, boundaries, and recommended skills. Use these personas when delegating work via `invoke_subagent` or when adopting a specialist perspective.
3. **Reusable Skills (`.agents/skills/<name>/SKILL.md`)**: Progressive-disclosure technical runbooks discovered automatically by Antigravity. Each skill covers a specific domain of our stack (Next.js, HeroUI v3, Rust/Axum, PostgreSQL/SQLx, Postfix/Dovecot, security, testing, etc.).
4. **Standard Workflows (`.agents/workflows/*.md`)**: Step-by-step checklists for recurring engineering activities (analysis, planning, implementation, DB changes, security audits, testing, email infra review, code review, release review, incident response).

## Specialist Agents & Skill Mapping

| Agent | Primary Focus | Recommended Skills |
| :--- | :--- | :--- |
| [architect.md](./agents/architect.md) | System architecture, module boundaries, multi-tenancy | `multi-tenant-architecture`, `api-design`, `rust-axum-backend`, `nextjs-frontend`, `postgresql-sqlx` |
| [engineering-manager.md](./agents/engineering-manager.md) | Task breakdown, coordination, phase tracking | `api-design`, `testing-automation`, `observability-devops` |
| [frontend-engineer.md](./agents/frontend-engineer.md) | Next.js App Router, TypeScript, HeroUI v3, Tailwind v4 | `nextjs-frontend`, `heroui-ui`, `api-design`, `testing-automation` |
| [backend-engineer.md](./agents/backend-engineer.md) | Rust, Axum, Tokio, Redis workers, APIs | `rust-axum-backend`, `postgresql-sqlx`, `redis-background-workers`, `multi-tenant-architecture`, `api-design`, `application-security` |
| [database-engineer.md](./agents/database-engineer.md) | PostgreSQL schemas, SQLx, migrations, indexing | `postgresql-sqlx`, `multi-tenant-architecture` |
| [email-infrastructure-engineer.md](./agents/email-infrastructure-engineer.md) | Postfix, Dovecot, SPF/DKIM/DMARC, Rspamd, ClamAV | `email-protocols-infrastructure`, `email-security`, `observability-devops` |
| [security-engineer.md](./agents/security-engineer.md) | Threat modeling, RBAC, tenant isolation, app/infra security | `application-security`, `multi-tenant-architecture`, `email-security` |
| [qa-engineer.md](./agents/qa-engineer.md) | Vitest, RTL, Playwright, Rust/DB tests, isolation tests | `testing-automation`, `multi-tenant-architecture`, `application-security` |
| [devops-engineer.md](./agents/devops-engineer.md) | Docker, CI/CD, observability, backups, deployment | `observability-devops`, `email-protocols-infrastructure`, `application-security` |
| [product-domain-analyst.md](./agents/product-domain-analyst.md) | SaaS domain, user journeys, plans, acceptance criteria | `subscription-billing`, `multi-tenant-architecture`, `api-design` |

## Standard Workflows

- [analyze-project.md](./workflows/analyze-project.md) — Read-only codebase, architecture, dependency, and gap analysis.
- [plan-feature.md](./workflows/plan-feature.md) — Convert business requirements into technical tasks, DB/API designs, and acceptance criteria.
- [implement-feature.md](./workflows/implement-feature.md) — Implement one approved feature with validation, tests, and documentation.
- [database-change.md](./workflows/database-change.md) — Design and review SQLx migrations, indexes, tenant isolation, and rollback plans.
- [security-audit.md](./workflows/security-audit.md) — Audit app, API, DB, multi-tenancy, and email infrastructure security.
- [test-project.md](./workflows/test-project.md) — Execute unit, integration, E2E, regression, and tenant-isolation test suites.
- [email-infrastructure-review.md](./workflows/email-infrastructure-review.md) — Review SMTP/IMAP, DNS auth (SPF/DKIM/DMARC), spam/AV, and delivery queues.
- [code-review.md](./workflows/code-review.md) — Review changes for correctness, security, performance, and test coverage.
- [release-review.md](./workflows/release-review.md) — Pre-release checklist for tests, migrations, security, config, and rollback.
- [incident-response.md](./workflows/incident-response.md) — Structured triage and remediation for outages, mail delivery, security, and data issues.

## Approval Gates

Human approval is explicitly required before:
- Replacing any technology in the mandatory stack.
- Exposing a production mail server to the internet or modifying production email routing.
- Deploying or modifying production infrastructure.
- Running destructive database or infrastructure operations.
- Introducing new external paid services or major dependencies.
