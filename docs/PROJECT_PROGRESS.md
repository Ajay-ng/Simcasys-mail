# Simca Mail — Project Progress

- **Current Phase**: Phase 2 Complete (7-Step Onboarding Wizard, Separate Run Scripts, Real DNS & Provisioning APIs)
- **Current Task**: Phase 3 (Postfix/Dovecot/Rspamd/ClamAV Local Mail Sandbox & 3-Panel Webmail Workspace)
- **Last Updated**: 2026-12-18

## Completed Features
- **Separate Local Startup Scripts**:
  - `scripts/start-backend.sh` (PostgreSQL 16 + Redis + `simca-backend` on `:8081`)
  - `scripts/start-frontend.sh` (`apps/frontend` on `:3000`, auto-picks next free port)
  - `scripts/start-super-admin.sh` (`apps/super-admin` on `:3001`, auto-picks next free port)
- **Database Migrations `0001`–`0004`**: Applied cleanly to local PostgreSQL 16 (`simca_mail`).
- **7-Step Organization Email Setup Wizard (`/organization-admin/setup` & `/organization/setup`)**:
  - Persistent backend state machine (`HOSTING`, `SETUP_USERS`, `SETUP_GROUPS`, `DNS_MAPPING`, `EMAIL_MIGRATION`, `EMAIL_ACCESS`, `YOU_ARE_ALL_SET`) with `COMPLETED`, `IN_PROGRESS`, `SKIPPED`, `BLOCKED`, `NOT_STARTED` statuses.
  - Real `dig` DNS TXT/MX/SPF/DKIM/DMARC verification, CSV template download & bulk import, single-use employee activation (`/activate`), personal/shared mailboxes, aliases, internal distribution groups, migration jobs (`migration_jobs`), and revocable IMAP/SMTP app passwords.

## Tests Executed & Results
- **Backend (`cargo test --workspace`)**: **PASSED** — 5/5 unit tests.
- **Frontend (`apps/frontend`)**: **PASSED** — `vitest run` (`10/10` tests), `next build` (`16/16` pages), `tsc --noEmit` (`0` errors).
- **Super Admin (`apps/super-admin`)**: **PASSED** — `vitest run` (`2/2` tests), `tsc --noEmit` (`0` errors).

## Next Development Task
- Run `./scripts/start-backend.sh` and `./scripts/start-frontend.sh` in separate terminals, then begin **Phase 3** (Local Postfix/Dovecot/Rspamd/ClamAV + 3-panel Webmail).
