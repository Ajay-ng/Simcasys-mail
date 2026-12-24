# Workflow: Test Project (`test-project`)

## Purpose
Execute and report on Simca Mail's automated test suites—unit, integration, end-to-end, regression, and multi-tenant security isolation tests.

## Required Inputs
- Target scope (specific changed module or full-suite verification).
- Local/CI test environment availability (PostgreSQL, Redis, sandboxed mail services if E2E).

## Step-by-Step Process
1. **Frontend Unit & Component Tests**: Run `Vitest` + `React Testing Library` suites and TypeScript typechecking (`tsc --noEmit`).
2. **Backend Unit & PostgreSQL Integration Tests**: Run `cargo test` (including `#[sqlx::test]` suites against PostgreSQL) and `cargo clippy`.
3. **Tenant Isolation & Permission Tests**: Run dedicated cross-tenant IDOR, RBAC boundary, mailbox ownership, and quota enforcement tests.
4. **End-to-End Tests**: Run `Playwright` tests for critical flows across Employee Workspace, Org Admin, and Super Admin panels.
5. **Email Sandbox Tests (if applicable)**: Verify SMTP/IMAP/filtering flows against isolated test containers.
6. **Analyze Failures**: Report exact failing tests, root causes, and whether any suite was skipped or mocked.

## Required Checks
- All executed tests pass without skipped or relaxed assertions.
- Exact scope, commands run, and any mocked/excluded suites are explicitly stated in the report.

## Expected Outputs
- Test execution summary with pass/fail counts per suite, coverage notes, and defect list (if any).

## Conditions Requiring Human Approval
- Proceeding with a release when any test suite fails or could not be executed.
