# Workflow: Release Review (`release-review`)

## Purpose
Validate that a **Simca Mail** release candidate is tested, secure, properly migrated, documented, and has a verified deployment and rollback strategy before release.

## Required Inputs
- Release version/commit range.
- Target environment (staging or production).
- List of included features, migrations, and configuration changes.

## Step-by-Step Process
1. **Test Verification (`qa-engineer`)**: Confirm all unit, PostgreSQL integration, E2E (Playwright), and cross-tenant isolation tests pass on the release candidate.
2. **Migration Review (`database-engineer`)**: Verify all SQLx migrations are versioned, tested on a seeded database, and have a documented rollback/recovery plan.
3. **Security Gate (`security-engineer`)**: Confirm `security-audit.md` checks pass with zero open Critical/High findings.
4. **Email Infra Gate (`email-infrastructure-engineer`, if applicable)**: Confirm `email-infrastructure-review.md` checks pass.
5. **Config & Observability (`devops-engineer`)**: Verify environment variables/secrets templates, health checks (`/healthz`, `/readyz`), logging/metrics, and backup currency.
6. **Documentation & Changelog**: Confirm user-facing, API, and operational docs are up to date.

## Required Checks
- No untested features marked production-ready.
- Verified PostgreSQL + mailbox backup taken prior to production migration.
- Tested rollback procedure documented.

## Expected Outputs
- Release readiness checklist (Go / No-Go recommendation) with evidence of all executed checks and rollback steps.

## Conditions Requiring Human Approval
- **Mandatory**: Explicit human approval is required before deploying to staging/production, running production migrations, or exposing production mail infrastructure.
