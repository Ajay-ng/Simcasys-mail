# Workflow: Code Review (`code-review`)

## Purpose
Review code changes for correctness, readability, maintainability, adherence to Simca Mail's stack and global engineering rules, security, performance, and test coverage.

## Required Inputs
- Diff, pull request, or list of modified/added files.

## Step-by-Step Process
1. Read root [`AGENTS.md`](../../AGENTS.md) and inspect the full diff/changed files.
2. **Correctness & Architecture**: Verify clean module boundaries, no duplicated logic, shallow nesting, and no unnecessary rewrites of working code.
3. **Stack Compliance**: Confirm Next.js App Router + TypeScript + HeroUI v3 (no deprecated APIs) + Tailwind v4 on frontend; Rust + Axum + Tokio + SQLx on backend.
4. **Security & Multi-Tenancy**: Confirm server-side validation, parameterized SQLx queries, backend `organization_id` derivation, RBAC checks, and no exposed secrets or hidden mock data.
5. **UI & UX Completeness (if frontend)**: Confirm loading, error, empty, and success states plus keyboard/ARIA accessibility.
6. **Tests & Docs**: Confirm meaningful unit/integration tests were added/updated and documentation reflects the change.

## Required Checks
- Zero unaddressed security or tenant-isolation defects.
- Tests pass after the final edit.

## Expected Outputs
- Structured review categorized by Blocking Issues, Suggestions, and Verified Checks.

## Conditions Requiring Human Approval
- Merging changes that introduce new dependencies, alter stack components, or carry known technical debt waivers.
