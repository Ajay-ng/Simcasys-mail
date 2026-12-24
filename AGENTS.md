# Simca Mail — Engineering Rules & Project Standards

This repository hosts **Simca Mail**, an independent, multi-tenant Business Email Hosting and Productivity SaaS platform. Do not copy proprietary code, branding, or UI from any third-party product.

## 1. Platform Scope & Panels

Core modules:
1. Business Email
2. Calendar
3. Contacts
4. Tasks
5. Notes
6. Bookmarks
7. Team Collaboration
8. Organization Management
9. Domain and Mailbox Management
10. Subscription and Billing
11. Super Admin Dashboard

Application panels:
- **Super Admin Panel**
- **Organization Admin Panel**
- **Employee Workspace**

## 2. Mandatory Technology Stack

Do not replace any technology below without explaining the reason and receiving explicit user approval:
- **Frontend**: Next.js (App Router), TypeScript, HeroUI v3, Tailwind CSS v4
- **Backend**: Rust, Axum, Tokio, SQLx
- **Database**: PostgreSQL
- **Caching & Background Processing**: Redis, Rust background workers
- **Email Infrastructure**: Postfix, Dovecot, Rspamd, ClamAV, DKIM, SPF, DMARC
- **Testing**: Vitest, React Testing Library, Playwright, Rust unit/integration tests, PostgreSQL integration tests
- **Infrastructure**: Docker, Linux-based email infrastructure (Azure deployment planned in a later phase)

## 3. Global Engineering Rules

1. Read this root `AGENTS.md` and relevant project documentation before implementation.
2. Inspect existing files before changing them.
3. Never rewrite working code unnecessarily.
4. Never implement the entire application in one task.
5. Never introduce unnecessary dependencies.
6. Never use deprecated HeroUI APIs (use HeroUI v3 and Tailwind CSS v4).
7. Never expose secrets or credentials.
8. Never trust organization IDs supplied by the frontend.
9. Enforce authorization and tenant isolation on the backend.
10. Use SQLx parameterized queries (`sqlx::query!` / `sqlx::query_as!` or bound parameters).
11. Validate all incoming data on the server.
12. Use versioned database migrations for all schema changes.
13. Write tests for every important feature.
14. Never claim that an untested feature is production-ready.
15. Never deploy or run destructive operations without explicit approval.
16. Keep documentation updated.
17. Explain significant technical decisions.
18. Separate mock data from actual production functionality.

## 4. Multi-Tenant Security Requirements

Multiple customer organizations share this SaaS platform. Every agent must enforce and test:
- Tenant-scoped resource access derived from authenticated session/membership, never from client-supplied `organization_id` alone.
- Organization membership verification on every tenant-scoped request.
- Role-based permissions (Super Admin, Organization Admin, Employee/Member, and custom roles if defined).
- Resource ownership validation (prevent IDOR across users and tenants).
- Mailbox ownership checks (sending, reading, aliases, distribution groups).
- Storage quota and mailbox limit enforcement tied to subscription plan.
- Audit logs for sensitive operations (admin actions, domain changes, role changes, billing, security events).

A user must never access another organization's mail, contacts, tasks, calendar, notes, bookmarks, files, or administration data without explicit authorized sharing.

## 5. Standard Engineering Process

Follow this sequence for every new feature (involve only relevant specialists):
1. **Product Domain Analyst**: Clarify requirements, user journeys, and acceptance criteria.
2. **Engineering Manager**: Break requirements into small, trackable tasks.
3. **Architect**: Review system design, module boundaries, and API contracts.
4. **Database Engineer**: Review schema changes, indexes, constraints, and migrations.
5. **Security Engineer**: Review threat model, tenant isolation, and auth/RBAC risks.
6. **Frontend & Backend Engineers**: Implement changes with validation and unit/integration tests.
7. **Email Infrastructure Engineer**: Participate whenever SMTP/IMAP/Postfix/Dovecot/DNS/anti-abuse systems are affected.
8. **QA Engineer**: Verify functional, regression, E2E, and cross-tenant isolation tests.
9. **Engineering Manager**: Review completion and readiness.
10. **Documentation**: Update architecture, API, and operational docs.

## 6. Agent System Location

Specialist agents, reusable skills, and standard workflows live under [`.agents/README.md`](file:///Users/apple/Desktop/COM/Simca-Mail/.agents/README.md).
