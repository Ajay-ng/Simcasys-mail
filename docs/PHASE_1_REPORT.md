# SIMCA MAIL — Phase 1 Report: Authentication, API Stability & Public Plans

**Status:** PASSED  
**Date:** 2026-12-18

---

## 1. Root-Cause Audit of Reported Browser Errors

| Symptom | Root Cause | Resolution |
|---|---|---|
| `GET /favicon.ico` 404 | Missing app icon in `apps/frontend/src/app/` and `apps/super-admin/src/app/` | Added `icon.svg` to both apps |
| `GET /api/v1/auth/me` 500 | `.env` pointed `DATABASE_URL` to a remote Neon PostgreSQL host without local migrations; when run without `scripts/start-backend.sh`, backend queries failed with DB/relation errors | Verified local PostgreSQL 16 `simca_mail` (`0001..0004` applied) via `scripts/start-backend.sh`; added structured error handling & refresh rotation |
| `GET /api/v1/public/plans` 500 | Same DB mismatch when `.env` Neon URL was used instead of local PostgreSQL `simca_mail` | Verified `plan_repo::list_public_plans` returns active PostgreSQL plans (`200 OK`) |
| `POST /api/v1/auth/login` 500 | Same DB mismatch | Verified `POST /api/v1/auth/login` (`200 OK` valid, `401` invalid) |

---

## 2. Implemented Phase 1 Changes

### Backend (`apps/backend` & `crates/infrastructure`)
- **`crates/infrastructure/src/repositories/auth_repo.rs`**:
  - `rotate_session_tokens`: Atomically validates active user + non-revoked, unexpired refresh token (`FOR UPDATE`) and rotates both `token_hash` and `refresh_token_hash`.
  - `create_password_reset_token`: Stores SHA-256 hashed single-use reset token with expiry.
  - `confirm_password_reset`: Validates unused, unexpired token, updates Argon2id password hash, marks token used, and revokes all active sessions for the user.
- **`apps/backend/src/extractors.rs` & `apps/backend/src/routes/auth.rs` & `apps/backend/src/main.rs`**:
  - Set and clear both `simca_session` and `simca_refresh` `HttpOnly` cookies on `register-organization`, `login`, `logout`, and `refresh`.
  - Added routes:
    - `POST /api/v1/auth/refresh`
    - `POST /api/v1/auth/password-reset/request`
    - `POST /api/v1/auth/password-reset/confirm`

### Frontend (`apps/frontend` & `apps/super-admin`)
- **`apps/frontend/src/lib/api/client.ts` & `apps/super-admin/src/lib/api/client.ts`**:
  - Added 15s `AbortController` request timeout (`408 REQUEST_TIMEOUT`).
  - Added single-flight `attemptTokenRefresh()` coalescing concurrent `401` responses into a single `POST /api/v1/auth/refresh` call.
  - Preserved `500` errors as `ApiClientError` without redirecting to `/login`.
- **`apps/frontend/src/app/user/page.tsx`**:
  - Updated `loadSession` error handler to redirect to `/login` only on `401`/`403` and surface `ErrorBanner` with retry on `500`/network errors.

---

## 3. Verification Results

| Check | Scope | Result |
|---|---|---|
| `cargo test --workspace` | Unit tests (`simca-domain`: 2, `simca-infrastructure`: 3) | PASSED (5/5) |
| `cargo test -p simca-infrastructure --test phase1_auth_tests` | Real PostgreSQL `simca_mail` integration tests (login/invalid pw/unknown email/inactive account, refresh token rotation & reuse rejection, password reset & session revocation, `list_public_plans`) | PASSED (2/2) |
| `apps/frontend` `npm test` (Vitest) | 5 test files including `ApiClient.test.ts` (401 single-flight refresh, 500 error surfacing, 408 timeout) | PASSED (13/13) |
| `apps/frontend` `npm run typecheck` & `npm run build` | TypeScript & Next.js production build | PASSED |
| `apps/super-admin` `npm test`, `npm run typecheck`, `npm run build` | Vitest (2/2), TypeScript, Next.js production build | PASSED |
| Live HTTP verification (`http://localhost:8082/api/v1`) | `GET /public/plans` (200), `GET /auth/me` unauth (401), `POST /auth/login` invalid (401), `POST /auth/refresh` unauth (401), `POST /auth/register-organization` (201) -> `/auth/me` (200) -> `/auth/refresh` (200) -> `/auth/me` (200) -> `/auth/logout` (204) -> `/auth/me` (401) -> `/auth/login` (200) | PASSED |
