# SIMCA MAIL — Production Readiness Report

**Date:** 2026-12-18

---

## Summary

The SIMCA MAIL application core (Next.js frontend, Next.js Super Admin, Rust/Axum backend, PostgreSQL 16 schema & SQLx repositories, authentication with refresh token rotation & password reset, multi-tenant isolation, 7-step organization onboarding, and dynamic subscription/storage management) is implemented, compiled, and verified against local PostgreSQL 16.

### Ready / Verified
- **Authentication & Session Security**: Argon2id password hashing, SHA-256 hashed session/refresh/reset tokens, single-flight frontend 401 refresh retry, 15s request timeout, and non-redirecting 500 error handling.
- **Database & Tenant Isolation**: 22 PostgreSQL tables, server-derived `TenantContext`, domain verification & DNS readiness gates, and pooled storage quota enforcement.
- **Frontend & Super Admin**: Both Next.js applications pass Vitest unit tests, TypeScript checks, and `next build`.

### Remaining External / Infrastructure Prerequisites Before Production Launch
1. **Linux Mail Infrastructure**: Provision and test Postfix, Dovecot, Rspamd, and ClamAV on a dedicated Linux host with public DNS, PTR, SPF, DKIM, and DMARC.
2. **Environment Configuration**: Ensure `.env` `DATABASE_URL` points to the target PostgreSQL database with all migrations applied (note: local dev uses `scripts/start-backend.sh` against `postgres://simca:simca_dev_password@localhost:5432/simca_mail`).
3. **Browser E2E Suite**: Add Playwright E2E tests once a browser test runner is configured.
