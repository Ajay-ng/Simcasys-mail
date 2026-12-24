# Workflow: Implement Feature (`implement-feature`)

## Purpose
Implement **one approved feature or scoped task at a time**, following Simca Mail's architecture, security rules, and testing standards.

## Required Inputs
- Approved feature plan or scoped task from `plan-feature`.
- Target files and acceptance criteria.

## Step-by-Step Process
1. Read root [`AGENTS.md`](../../AGENTS.md) and inspect all existing files relevant to the task before editing.
2. **Database (`database-engineer` / `backend-engineer`)**: Create/update versioned SQLx migrations if schema changes are needed (follow `database-change.md` workflow).
3. **Backend (`backend-engineer`)**: Implement domain logic, SQLx parameterized queries, server-side validation, RBAC/tenant-isolation extractors, audit logging, and unit/PostgreSQL integration tests.
4. **Frontend (`frontend-engineer`)**: Implement Next.js App Router pages/components with TypeScript, HeroUI v3, Tailwind CSS v4, typed API calls, and loading/error/empty/success states, plus Vitest/RTL tests.
5. **Email Infra (`email-infrastructure-engineer`, if applicable)**: Update sandboxed mail config/routing/DNS verification logic.
6. **Verification (`qa-engineer`)**: Run relevant unit, integration, E2E, and cross-tenant isolation tests.
7. **Documentation**: Update relevant module/API documentation.

## Required Checks
- Server-side validation and tenant isolation enforced on every new/modified endpoint.
- No hardcoded secrets, no `localStorage` auth tokens, no deprecated HeroUI APIs.
- All tests for the feature pass without skipped or relaxed assertions.
- Code review checklist (`code-review.md`) satisfied.

## Expected Outputs
- Clean, minimal diff implementing the single approved feature.
- Passing unit, integration, and (where applicable) E2E/isolation test results.
- Summary of files changed, decisions made, and any follow-up items.

## Conditions Requiring Human Approval
- Scope expansion beyond the approved feature.
- Any destructive database migration or production infrastructure change.
- Adding new major dependencies.
