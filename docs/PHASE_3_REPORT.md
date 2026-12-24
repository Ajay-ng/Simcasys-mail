# SIMCA MAIL — Phase 3 Report: Email Infrastructure & Security Audit

**Status:** PARTIAL / INFRASTRUCTURE BLOCKED ON LOCAL MACOS  
**Date:** 2026-12-18

---

## 1. Control Plane & DNS/Email Authentication Implementation (PASSED)

- **DNS Ownership Verification**: `domain_repo::add_custom_domain` & `verify_domain_txt` generate SHA-256 hashed TXT verification tokens, reject temporary Simca subdomains (`*.simcamail.com`), and gate mailbox provisioning until `ownership_verified_at` is set.
- **MX / SPF / DKIM / DMARC Readiness Gate**: `domains.mail_enabled` remains `false` until `mx_ready`, `spf_ready`, `dkim_ready`, and `dmarc_ready` are verified (`domain_repo::check_domain_dns_readiness`).
- **Security Controls Verified**:
  - Argon2id password hashing (`simca_infrastructure::security::hash_password` / `verify_password`)
  - SHA-256 hashed session, refresh, activation, and password-reset tokens (`hash_token`)
  - `HttpOnly` + `SameSite=Lax` cookies (`simca_session`, `simca_refresh`) + `X-CSRF-Token`
  - SQLx parameterized queries throughout (`$1`, `$2`, ...)
  - Strict `TenantContext` derived from server-side session & membership (never from client-supplied `organization_id`)

---

## 2. Mail Server Daemons (BLOCKED in Local macOS Dev Environment)

- **Postfix (SMTP), Dovecot (IMAP/LMTP), Rspamd, ClamAV**: **BLOCKED** — Not installed on the local macOS development machine, and no `infrastructure/email/` container stack is active (`docker` disabled per local-only dev requirement).
- **Live Interoperability (Gmail / Outlook / Yahoo)**: **BLOCKED** — Requires Linux mail server host, public static IP/PTR, and explicit deployment approval.
