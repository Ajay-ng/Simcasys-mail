# Simca Mail — Project Master Plan

> **Status**: Phase 0 — Architecture & Foundation (Planning Complete, Awaiting Approval)
> **Last Updated**: 2026-12-17

## 1. Product Vision

**Simca Mail** is an independent, multi-tenant Business Email Hosting and Productivity SaaS platform inspired by the core functionality of Zoho Mail. It is built from scratch with original code, architecture, and UI—never copying proprietary code, branding, or UI.

### Application Panels
1. **Super Admin Panel** — Platform-wide tenant management, domains, mailboxes, plans/pricing, revenue, mail server & delivery monitoring, storage monitoring, abuse management, support, platform settings, and audit logs.
2. **Organization Admin Panel** — Organization profile, custom domain & DNS verification, employee management & CSV bulk import, mailbox/alias/group provisioning, roles & permissions, storage quotas, policies, billing, and org audit logs.
3. **Employee Workspace** — Business Email, Calendar, Contacts, Tasks, Notes, Bookmarks, Team Collaboration, and personal preferences/security.

## 2. Finalized Business Rules (Authoritative)

1. A user can belong to multiple organizations and switch between them.
2. Organization Admin directly creates employees and mailboxes.
3. Support secure employee activation and CSV bulk employee creation.
4. Each employee gets **exactly one personal mailbox**.
5. Aliases route to existing mailboxes and are limited by the subscription plan.
6. Distribution groups initially support internal organization members only.
7. Organization storage is pooled, with optional per-mailbox limits.
8. **Organization Owner** is a separate protected role.
9. Failed subscriptions receive a **7-day grace period**, followed by **restricted service** and **30-day data retention** (subject to legal holds and applicable law).
10. Every organization must verify ownership of its customer-owned custom domain using a **DNS TXT record**.
11. **Do not** provide temporary Simca subdomains as customer mail domains.
12. Mailbox creation is permitted **only after** domain ownership verification.
13. Sending and receiving must remain **disabled until MX, SPF, DKIM, and DMARC readiness requirements are satisfied**.
14. Employee mailbox contents remain **private by default**.
15. Access to employee mailbox contents requires **authorized delegation or audited compliance access**.
16. Actual incoming and outgoing email must work with customer-owned domains.
17. The system must interoperate with Gmail, Outlook, Yahoo, and other standard email providers.

## 3. Mandatory Technology Stack

- **Frontend**: Next.js (App Router), TypeScript, HeroUI v3, Tailwind CSS v4
- **Backend**: Rust, Axum, Tokio, SQLx
- **Database & Async**: PostgreSQL, Redis, Rust background workers
- **Email Infrastructure**: Postfix (SMTP), Dovecot (IMAP & mailbox storage), Rspamd (spam/DKIM/DMARC/rate-limit), ClamAV (antivirus), DKIM, SPF, DMARC
- **Testing**: Vitest, React Testing Library, Playwright, Rust unit/integration tests, PostgreSQL integration tests (`#[sqlx::test]`)
- **Infrastructure**: Docker, Linux-based email infrastructure (Azure hosting/deployment in a later approved phase)

## 4. Product Modules

| # | Module | Primary Panel(s) |
| :--- | :--- | :--- |
| A | Business Email | Employee Workspace |
| B | Calendar | Employee Workspace |
| C | Contacts | Employee Workspace |
| D | Tasks | Employee Workspace |
| E | Notes | Employee Workspace |
| F | Bookmarks | Employee Workspace |
| G | Team Collaboration | Employee Workspace |
| H | Organization, Domain & Mailbox Management | Organization Admin Panel |
| I | Subscription & Billing | Organization Admin Panel, Super Admin Panel |
| J | Super Admin & Platform Operations | Super Admin Panel |

## 5. Specialist Agent Governance

Work is coordinated by the Engineering Manager across `architect`, `product-domain-analyst`, `database-engineer`, `security-engineer`, `email-infrastructure-engineer`, `backend-engineer`, `frontend-engineer`, `qa-engineer`, and `devops-engineer` under [AGENTS.md](../AGENTS.md) and [`.agents/README.md`](../.agents/README.md).
