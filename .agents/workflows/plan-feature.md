# Workflow: Plan Feature (`plan-feature`)

## Purpose
Convert a business requirement into an actionable, reviewed technical plan covering domain rules, affected modules, database changes, API contracts, security considerations, and acceptance criteria.

## Required Inputs
- Feature description or business requirement.
- Target panel(s): Super Admin Panel, Organization Admin Panel, and/or Employee Workspace.

## Step-by-Step Process
1. **Domain Analysis (`product-domain-analyst`)**: Clarify user journeys, roles, edge cases, quota/plan interactions, and acceptance criteria.
2. **Task Breakdown (`engineering-manager`)**: Decompose the feature into small, independently testable backend, frontend, DB, and infra tasks.
3. **Architecture Review (`architect`)**: Define module boundaries, service interactions, and state flows.
4. **Data & API Design (`database-engineer`, `backend-engineer`)**: Specify PostgreSQL tables/migrations, indexes, tenant-scoping, and `/api/v1/...` request/response contracts.
5. **Email Impact Check (`email-infrastructure-engineer`, if applicable)**: Identify Postfix/Dovecot/DNS/Rspamd/ClamAV impacts.
6. **Security Review (`security-engineer`)**: Document threat model, RBAC rules, IDOR/SSRF/XSS/SQLi controls, and audit log events.
7. **Test Plan (`qa-engineer`)**: Define required unit, integration, E2E, and cross-tenant isolation tests.

## Required Checks
- Confirm `organization_id` is derived server-side, never trusted from the client.
- Confirm loading, error, empty, and success UI states are specified.
- Confirm no unauthorized dependencies or stack changes are introduced.

## Expected Outputs
- Approved implementation plan with:
  - Acceptance criteria & edge cases
  - Ordered task list
  - Schema & migration outline
  - API contract specification
  - Security & tenant-isolation checklist
  - Test plan

## Conditions Requiring Human Approval
- Ambiguous business requirements or conflicting domain rules.
- New external paid services, new dependencies, or stack deviations.
- Destructive schema changes or public mail-server exposure.
- Final sign-off on the plan before starting `implement-feature`.
