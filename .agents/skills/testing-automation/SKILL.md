---
name: testing-automation
description: >-
  Implements unit, integration, end-to-end, and security regression tests using
  Vitest, React Testing Library, Playwright, Rust cargo test, and PostgreSQL
  integration tests. Use when writing tests, reviewing coverage, or running
  quality gates.
---

# Testing & Automation Skill

## When to Use
Use this skill whenever writing tests, designing test plans, or verifying a feature or bug fix in Simca Mail.

## Engineering Rules
- **Every important feature requires automated tests**; never claim an untested feature is production-ready.
- Separate unit tests (fast, isolated) from integration tests (real PostgreSQL / Redis) and E2E tests (Playwright against running app).
- Never relax assertions, skip failing tests, or report mocked runs as full integration passes.
- Every bug fix must include a regression test that fails without the fix and passes with it.

## Recommended Implementation Patterns
- **Frontend Unit/Component (Vitest + React Testing Library)**:
  - Test user-visible behavior (`getByRole`, `getByLabelText`, `userEvent`), not internal component state.
  - Cover all 4 UI states: loading, error, empty, and success.
- **End-to-End (Playwright)**:
  - Test critical user journeys across Super Admin, Org Admin, and Employee Workspace (login, RBAC redirects, mailbox CRUD, sending/reading mail in sandbox, billing plan limits).
  - Use isolated test tenants/users per worker to avoid flaky shared-state races.
- **Backend Unit & API Integration (Rust + PostgreSQL)**:
  - Use `#[sqlx::test]` (or isolated test schemas/databases) so every integration test runs against real PostgreSQL migrations and rolls back/cleans up cleanly.
  - Test Axum routes end-to-end with `tower::ServiceExt::oneshot` or an ephemeral test listener.
- **Security & Tenant Isolation Tests**:
  - Maintain a dedicated test suite verifying cross-tenant isolation (Org A user cannot access Org B resources), RBAC boundaries (Employee cannot call Org Admin or Super Admin endpoints), and quota enforcement.

## Security Considerations
- Use synthetic test fixtures only—never use real customer data or production credentials in test suites.

## Common Mistakes to Avoid
- Testing only happy paths and skipping 401/403/404/422 error paths.
- Mocking SQLx queries instead of running real PostgreSQL integration tests for SQL queries and constraints.
- Relying on `sleep()` in Playwright instead of web-first assertions (`expect(locator).toBeVisible()`).

## Official Documentation
- [Vitest Documentation](https://vitest.dev/)
- [React Testing Library](https://testing-library.com/docs/react-testing-library/intro/)
- [Playwright Documentation](https://playwright.dev/docs/intro)
- [SQLx Testing Guide](https://docs.rs/sqlx/latest/sqlx/attr.test.html)
