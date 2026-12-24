# SIMCA MAIL — Complete Email Infrastructure & Production Readiness Audit

**Audit Date:** 2026-12-24  
**Scope:** Audit-only inspection of the existing `Simca-Mail` repository, local runtime services, mail infrastructure configs, database migrations, backend/worker Rust code, and Next.js frontend.  
**Constraint Compliance:** No application files, database records, environment files, or infrastructure configs were modified. No real external emails were sent.

---

## A. Executive Summary

Simca Mail has a **working, well-structured multi-tenant SaaS application layer** (Next.js App Router + TypeScript + `shadcn/ui`/Radix + Tailwind CSS v4 frontend, Rust + Axum + Tokio + SQLx backend, PostgreSQL schema with 10 migrations, Redis, and a Rust background worker), and **local SMTP submission works against Mailpit (`127.0.0.1:1025`)**.

However, **Simca Mail is NOT yet an independent, production-ready business email hosting platform**. The actual mail transfer, delivery, filtering, and IMAP/LMTP stack (**Postfix, Dovecot, Rspamd, ClamAV**) is **only sketched in three template config files** under `infrastructure/mail/` and is **not installed, containerized, or wired to PostgreSQL or the running daemons**. Furthermore, outbound SMTP in `crates/infrastructure/src/smtp.rs` uses plain TCP without STARTTLS or DKIM signing, `simca-worker` is not running as a daemon, and `deliver_queued_message` reads attachments from local disk even when `save_attachment` stores them in Azure Blob Storage.

### Two Completion Percentages

1. **Application Layer Completion (UI, Auth, Multi-Tenancy, Onboarding, Admin Console, DB Schema, Local Mailpit Compose/View): ~72%**
   - Strong multi-tenant RBAC, organization onboarding wizard, custom domain TXT/MX/SPF/DKIM/DMARC DNS verification, user/group/role management, attachment upload/download, and local compose/send/draft/folder UI backed by PostgreSQL + Mailpit.
2. **Production Email Hosting Infrastructure Completion (Postfix, Dovecot, Rspamd, ClamAV, TLS, Inbound/Outbound Internet Delivery, DKIM Signing, Bounce/IMAP Sync): ~18%**
   - Only `crates/infrastructure/src/smtp.rs` (plain-TCP SMTP client), `apps/backend/src/routes/mail.rs` (`ingest_inbound_mail` webhook), `crates/infrastructure/src/dns.rs` (DNS verification), `dkim_keys` table/keypair storage, and 3 incomplete config templates (`postfix/main.cf`, `postfix/master.cf`, `dovecot/dovecot.conf`) exist. No live Postfix/Dovecot/Rspamd/ClamAV processes, SQL lookup maps, TLS certificates, DKIM milter/signer, or IMAP/LMTP sync exist.

---

## B. Technology Stack & Implementation Scorecard

### Stack Verification (Documented vs. Actual Codebase)

| Layer | Expected / Documented | Actual Verified Implementation | Status |
|---|---|---|---|
| **Frontend** | Next.js App Router, TypeScript, HeroUI v3, Tailwind CSS v4 | Next.js `15.1.0` App Router, React `19`, TypeScript `5.7.2`, Tailwind CSS `4.0.0`, **`shadcn/ui` (Radix UI + Lucide + Sonner)** — `@heroui/react` has been removed | **PARTIALLY CHANGED** (`shadcn/ui` instead of HeroUI v3) |
| **Super Admin** | Separate Next.js app | `apps/super-admin` (`simca-super-admin` on port `3001`) | **IMPLEMENTED** |
| **Backend** | Rust, Axum, Tokio, SQLx | `apps/backend` (`simca-backend` on port `8081`), Axum `0.8.9`, Tokio, SQLx `0.8.6` | **IMPLEMENTED** |
| **Database** | PostgreSQL (Neon) | PostgreSQL with 10 versioned SQLx migrations (`0001`–`0010`) | **IMPLEMENTED** |
| **Cache & Queue** | Redis + Rust worker | `redis-server` listening on `6379`; `apps/worker` (`simca-worker`) polls PostgreSQL `email_messages` every 15s (not currently running) | **PARTIALLY IMPLEMENTED** |
| **Blob Storage** | Azure Blob Storage / local fallback | `crates/infrastructure/src/blob_storage.rs` (`AZURE_STORAGE_*`, fallback to `uploads/`) | **IMPLEMENTED** (with attachment-read mismatch bug) |
| **Email Infrastructure** | Postfix, Dovecot, Rspamd, ClamAV | Local dev uses **Mailpit `1.35.1`** (`127.0.0.1:1025` / `8025`). `dovecot`, `rspamd`, `clamd`, `clamscan` are **not installed**; `/usr/sbin/postfix` is not running; `docker-compose.yml` only has `postgres` + `redis` | **NOT IMPLEMENTED / CONFIG TEMPLATES ONLY** |
| **Testing** | Vitest, RTL, Playwright, Rust tests | Vitest + RTL (`10` files, `32` tests passing); `@playwright/test` in `package.json` but **no `playwright.config.*` or E2E tests** | **PARTIALLY IMPLEMENTED** |

### Implementation Scorecard

| Domain / Capability | Status | Score | Notes |
|---|---|---|---|
| Public Marketing, Auth, Multi-Tenancy, RBAC | **COMPLETED** | 95% | Session auth, refresh coalescing, tenant isolation, Super Admin separated |
| Domain Onboarding & Public DNS Verification | **COMPLETED** | 90% | `dig @1.1.1.1` / `@8.8.8.8` verification for TXT, MX, SPF, DKIM, DMARC |
| Mailbox & Alias Provisioning (PostgreSQL) | **PARTIALLY IMPLEMENTED** | 50% | DB rows & seat/quota checks work; **no Postfix/Dovecot Maildir or SASL sync** |
| Outbound Email (Compose -> DB -> SMTP) | **PARTIALLY IMPLEMENTED** | 60% | Works to **Mailpit** (`127.0.0.1:1025`); **no STARTTLS, no DKIM signing, no `simca-worker` running** |
| Attachments (Upload / Download / SMTP) | **PARTIALLY IMPLEMENTED** | 65% | Upload uses `BlobStorage`; **`deliver_queued_message` reads local disk only** (breaks when Azure Blob is enabled) |
| Inbound Email (Internet -> Postfix -> Inbox) | **BROKEN / MISSING** | 15% | Only `POST /api/v1/internal/mail/inbound` HTTP hook exists; no Postfix/Dovecot LMTP pipe or MX listener |
| Postfix / Dovecot / Rspamd / ClamAV Runtime | **MISSING** | 5% | Only 3 template files in `infrastructure/mail/`; referenced `.cf`/`.ext` SQL files & certs do not exist |
| Webmail Productivity Tabs (Calendar, Notes, Contacts, Bookmarks) | **MISSING (UI Shell Only)** | 10% | Tabs exist in `MailWorkspace.tsx`, no dedicated DB tables or backend CRUD |
| Automated Testing (Unit + E2E) | **PARTIALLY IMPLEMENTED** | 45% | `cargo check` passes; 32 frontend unit tests pass; 0 Playwright E2E tests |

---

## C. Feature-by-Feature Findings

### 1. Email Sending (`apps/backend/src/routes/mail.rs`, `crates/infrastructure/src/repositories/mail_repo.rs`, `crates/infrastructure/src/smtp.rs`)
- **Compose & Queueing:** `POST /api/v1/mail/send` (`mail::send_message`) verifies mailbox ownership (`verify_user_mailbox`), validates recipients (`to`, `cc`, `bcc`), verifies the sender domain has `ownership_verified_at IS NOT NULL`, inserts into `email_messages` (`folder = outbox`, `delivery_status = 'queued'`), links `email_attachments`, writes to `email_delivery_logs`, and immediately calls `deliver_queued_message`.
- **SMTP Client (`submit_rfc5322_via_smtp`):** Custom Tokio `TcpStream` client supporting `EHLO`, optional `AUTH PLAIN` (skipped when `SMTP_USERNAME` / `SMTP_PASSWORD` are unset), `MAIL FROM`, `RCPT TO` (To + CC + BCC), `DATA` (dot-stuffed RFC 5322 MIME with `multipart/alternative` and `multipart/mixed` base64 attachments), and `QUIT`.
- **Delivery State Tracking:** Accurately distinguishes `draft`, `queued`, `sending`, `sent` (moved to `sent` folder, `sent_at` recorded), `bounced` (5xx permanent failure), and `failed` (4xx/network error with `retry_count` and `next_retry_at` backoff). No `outbox_jobs` table exists; `email_messages` serves as the outbox/retry queue.
- **No Third-Party Relays:** Zero references to SendGrid, AWS SES, Mailgun, Postmark, or Resend.
- **Critical Gaps:**
  1. **No STARTTLS / Implicit TLS:** `smtp.rs` connects over raw `TcpStream` only — cannot securely authenticate to Postfix port `587` (STARTTLS) or `465` (SMTPS) in production.
  2. **No Outbound DKIM Signing:** `domain_repo.rs` generates and stores `dkim_keys` (`public_key_txt`, `encrypted_private_key`), but neither `smtp.rs` nor `mail_repo.rs` signs outbound messages with DKIM.
  3. **Attachment Storage Mismatch Bug:** `save_attachment` (`mail_repo.rs:851-854`) writes via `BlobStorage::from_env().put_blob(...)` (Azure Blob Storage or local `uploads/`), whereas `deliver_queued_message` (`mail_repo.rs:569-574`) calls `tokio::fs::read(attachment_storage_dir().join(&att.storage_key)).await.unwrap_or_default()`. When Azure Blob Storage is enabled, outbound attachments are silently sent as 0-byte payloads.
  4. **Worker Not Running:** `apps/worker/src/main.rs` implements `process_retry_queue` every 15s, but `simca-worker` is not running locally.

### 2. Mailpit Local Development Configuration
- **Verified Running:** `mailpit` (`1.35.1`) is listening on `127.0.0.1:1025` (SMTP) and `127.0.0.1:8025` (Web UI, HTTP `200`).
- **Behavior:** `simca-backend` (port `8081`, HTTP `200`) submits outbound messages to Mailpit in local dev. Mailpit **captures emails locally** for inspection and does **not** deliver mail to Gmail, Outlook, or external internet domains.

### 3. Postfix, Dovecot, Rspamd & ClamAV
- **Local Binary & Port Audit:**
  - `dovecot`: not found (`143`/`993` not listening)
  - `rspamd`: not found (`11332` not listening)
  - `clamd` / `clamscan`: not found
  - `/usr/sbin/postfix`: macOS system binary exists, **not running** (`25`/`587` not listening)
- **Container & Config Audit:**
  - `docker-compose.yml` only defines `postgres` (`5432`) and `redis` (`6379`).
  - `infrastructure/mail/postfix/main.cf` references `pgsql:/etc/postfix/pgsql-virtual-domains.cf`, `pgsql-virtual-mailboxes.cf`, `pgsql-virtual-aliases.cf`, `/etc/letsencrypt/live/mail.simcamail.com/...`, `lmtp:unix:private/dovecot-lmtp`, and `smtpd_milters = inet:127.0.0.1:11332`. **None of those PostgreSQL lookup `.cf` files or TLS certs exist in the repository.**
  - `infrastructure/mail/dovecot/dovecot.conf` references `maildir:/var/mail/vhosts/%d/%n/Maildir` and `/etc/dovecot/dovecot-sql.conf.ext`, which **does not exist in the repository**.

### 4. Incoming Email Delivery & Webmail (`MailWorkspace.tsx`)
- **Inbound Route:** `POST /api/v1/internal/mail/inbound` (`mail::ingest_inbound_mail`) checks header `x-simca-mail-secret` against `INTERNAL_MAIL_SECRET`, verifies the recipient mailbox & domain in PostgreSQL, deduplicates on `(mailbox_id, message_id_header)`, and inserts into `email_messages` (`inbox` folder).
- **Missing Mail-Server-to-App Bridge:** There is **no** Postfix/Dovecot LMTP/pipe script or IMAP sync worker pushing real incoming SMTP mail into `POST /api/v1/internal/mail/inbound`, and **no** inbound attachment ingestion in `InboundMailPayload`.
- **Webmail UI (`apps/frontend/src/panels/user/MailWorkspace.tsx`):**
  - **Working:** Folder listing, paginated message list, search, read/unread/star/important/move flags, compose, save draft, send, attachment upload/download.
  - **Security Gap:** Line `941` renders `selectedDetail.message.body_html` with `dangerouslySetInnerHTML` **without HTML sanitization** (no DOMPurify or sandboxed `<iframe>`), creating a **Stored XSS risk** if untrusted external HTML emails are ingested.
  - **Stubbed Tabs:** `Calendar`, `Notes`, `Contacts`, and `Bookmarks` appear in the workspace navigation, but migrations `0001`–`0010` contain no tables for those modules.

### 5. Multi-Tenant Hosting & Database (`0001`–`0010`)
- **Strict Tenant Isolation:** `domains`, `mailboxes`, `email_messages`, `email_attachments`, `email_delivery_logs`, and `dkim_keys` all carry `organization_id` and validate ownership from the authenticated session (`AuthenticatedSession`), never trusting client-supplied `organization_id`.
- **Mailbox Provisioning (`provisioning_repo::provision_mailbox`):** Enforces plan `max_mailboxes` seat limits, verified domain status, and per-mailbox storage quota (`storage_limit_bytes`), and writes PostgreSQL rows — but does not provision Linux Maildir directories or Dovecot passdb/userdb credentials (except via DB if SQL views/queries are later added).

---

## D. Email Flow Verification

| Flow | Path | Current Status |
|---|---|---|
| **Local Outbound (Simca -> Mailpit)** | Frontend Compose -> `POST /api/v1/mail/send` -> PostgreSQL `email_messages` -> `submit_rfc5322_via_smtp` -> `127.0.0.1:1025` (Mailpit) | **WORKING** (local capture only) |
| **Internet Outbound (Simca -> Gmail/Outlook)** | `simca-backend` -> Postfix (`587` STARTTLS + DKIM) -> Remote MX (`25`) | **NOT WORKING** (no Postfix, no STARTTLS in `smtp.rs`, no DKIM signing) |
| **Internet Inbound (Gmail -> Simca Inbox)** | Remote MTA -> Postfix (`25`) -> Rspamd/ClamAV -> Dovecot/Pipe -> `POST /api/v1/internal/mail/inbound` -> PostgreSQL | **NOT WORKING** (no Postfix/Dovecot/bridge) |
| **IMAP / SMTP Client Access (Apple Mail / Thunderbird)** | External Client -> Dovecot (`993` IMAPS) / Postfix (`587` Submission) | **NOT WORKING** (no Dovecot/Postfix running) |

---

## E. Critical Blockers for Production

1. **No Live Mail Transfer / Delivery Daemons:** Postfix, Dovecot, Rspamd, and ClamAV are absent from runtime and `docker-compose.yml`, and their PostgreSQL lookup configs (`pgsql-*.cf`, `dovecot-sql.conf.ext`) do not exist.
2. **Plaintext SMTP Client & Missing DKIM Signing:** `crates/infrastructure/src/smtp.rs` lacks STARTTLS/TLS and does not sign outbound mail with the domain's DKIM private key from `dkim_keys`.
3. **Attachment Read Bug with Azure Blob Storage:** `deliver_queued_message` reads attachments from local disk instead of `BlobStorage::from_env()`, breaking outbound attachments in Azure/blob-backed deployments.
4. **Stored XSS Risk in Webmail HTML Viewer:** `MailWorkspace.tsx:941` uses `dangerouslySetInnerHTML` without DOMPurify or a sandboxed `iframe`.
5. **No Inbound MTA-to-Backend Delivery Pipeline & No Attachment Parsing on Inbound:** `ingest_inbound_mail` has no Postfix/Dovecot caller and does not accept MIME attachments.
6. **Worker Process Not Managed as a Service:** `simca-worker` is not running to process retries/queues.

---

## F. Production Deployment Requirements

To operate Simca Mail as an independent production email hosting SaaS:
1. **Dedicated Linux Mail Server (or Dockerized Mail Stack on Azure VM with Static Public IP):**
   - Azure App Service / Container Apps cannot reliably host inbound/outbound port `25` SMTP; a Linux VM with a static IP, **PTR (Reverse DNS)** matching `mail.<domain>`, and unblocked **port 25/465/587/993** is required.
2. **TLS Certificates:** Automated Let's Encrypt / ACME certificates for `mail.<host>` used by Postfix (`587`/`465`/`25`) and Dovecot (`993`).
3. **Postfix + Dovecot PostgreSQL Integration:** Create `pgsql-virtual-domains.cf`, `pgsql-virtual-mailboxes.cf`, `pgsql-virtual-aliases.cf`, and `dovecot-sql.conf.ext` querying Simca's PostgreSQL tables.
4. **Rspamd + ClamAV Milter:** Enable Rspamd (`11332`) for DKIM signing + spam scoring + DMARC/SPF verification and ClamAV for attachment malware scanning.
5. **Automated DNS Records for Customers:** MX, SPF, DKIM (from `dkim_keys`), and DMARC already guided in onboarding, plus PTR/HELO alignment on the mail host.

---

## G. Recommended Implementation Roadmap

- **Phase 1 — Fix Immediate Code Bugs & Security (Pre-Infra):**
  1. Fix `deliver_queued_message` in `mail_repo.rs` to read attachments via `BlobStorage::from_env()`.
  2. Sanitize `body_html` in `MailWorkspace.tsx` (DOMPurify + sandboxed `iframe`).
  3. Add STARTTLS / TLS support (e.g., `lettre` or `tokio-rustls` + STARTTLS) to `crates/infrastructure/src/smtp.rs`.
  4. Run `simca-worker` alongside `simca-backend`.
- **Phase 2 — Containerized Linux Mail Stack (Postfix + Dovecot + Rspamd + ClamAV):**
  1. Complete `infrastructure/mail/` with PostgreSQL virtual lookup configs (`pgsql-*.cf`, `dovecot-sql.conf.ext`) and Rspamd/ClamAV configs.
  2. Wire Postfix/Dovecot inbound delivery to `POST /api/v1/internal/mail/inbound` (or Dovecot Maildir + IMAP sync) including attachment extraction.
  3. Configure Rspamd DKIM signing using keys from `dkim_keys` (or OpenDKIM/Rspamd key integration).
- **Phase 3 — Webmail Completeness & E2E Quality Gates:**
  1. Add reply/forward quoting, MIME parsing, and real backend APIs/tables for Calendar, Contacts, Tasks, Notes, and Bookmarks.
  2. Add Playwright E2E tests covering auth, onboarding, and mail send/receive flows.

---

## H. Verification Checks Executed During Audit

- `cargo check --workspace`: **Passed** (0 errors; unused dependency / dead-code warnings only).
- `cd apps/frontend && npm run typecheck && npm test`: **Passed** (`tsc --noEmit` exited 0; Vitest: `10` test files, `32` tests passed; 0 Playwright E2E tests exist).
- Live local HTTP checks:
  - `http://localhost:8081/api/v1/public/plans` -> **HTTP 200** (`simca-backend` listening on `8081`)
  - `http://127.0.0.1:8025/` -> **HTTP 200** (`mailpit` listening on `1025` SMTP / `8025` HTTP)
  - `redis-server` listening on `6379`; Next.js `node` listening on `3000`.

---

## I. Final Verdict — Direct Answers to the 12 Audit Questions

1. **Can Simca Mail send real emails to Gmail/Outlook right now?**  
   **No.** Outbound mail currently goes only to local **Mailpit (`127.0.0.1:1025`)**, which captures messages locally and does not relay to the internet.
2. **Can Simca Mail receive real emails from Gmail/Outlook right now?**  
   **No.** Port `25` has no listening Postfix/MTA, and there is no MX-to-backend delivery pipeline running.
3. **Is Postfix actually installed, configured, and running?**  
   **No.** Only macOS's `/usr/sbin/postfix` binary exists (not running), and `infrastructure/mail/postfix/` has incomplete template files missing the referenced PostgreSQL lookup `.cf` files and TLS certs.
4. **Is Dovecot actually installed, configured, and running?**  
   **No.** `dovecot` is not installed (`143`/`993` not listening), and `/etc/dovecot/dovecot-sql.conf.ext` does not exist in the repo.
5. **Are Rspamd and ClamAV actually installed and scanning mail?**  
   **No.** Neither `rspamd` nor `clamd`/`clamscan` is installed or configured.
6. **Is DKIM signing actually applied to outgoing emails?**  
   **No.** `dkim_keys` generates and stores keys in PostgreSQL for DNS verification guidance, but `smtp.rs` does not sign outgoing messages and Rspamd/OpenDKIM is not running.
7. **Does `simca-backend` use STARTTLS/TLS when talking to SMTP?**  
   **No.** `submit_rfc5322_via_smtp` in `crates/infrastructure/src/smtp.rs` uses plain `TcpStream` without TLS/STARTTLS.
8. **Is `simca-worker` running for retries and background mail processing?**  
   **No.** The binary compiles (`apps/worker/src/main.rs`), but it is not currently running as a background process.
9. **Do attachments work end-to-end with Azure Blob Storage?**  
   **Partially / Broken for outbound.** Upload (`save_attachment`) writes to `BlobStorage::from_env()`, but outbound SMTP (`deliver_queued_message`) reads from local disk only, causing 0-byte attachments if Azure Blob Storage is enabled.
10. **Is the webmail HTML viewer safe against XSS?**  
    **No.** `MailWorkspace.tsx:941` renders `body_html` with `dangerouslySetInnerHTML` without sanitization or iframe sandboxing.
11. **Are Calendar, Notes, Contacts, and Bookmarks backed by real database APIs?**  
    **No.** They are navigation tabs in `MailWorkspace.tsx` without database tables in `database/migrations/0001`–`0010`.
12. **What is the overall verdict?**  
    **Simca Mail has a solid ~72%-complete multi-tenant SaaS application & DB foundation, but its production email hosting infrastructure is ~18% complete and requires Phase 1 code/security fixes plus Phase 2 Postfix/Dovecot/Rspamd/ClamAV Linux deployment before it can host real business email.**


---

## J. Phase 1 Implementation Evidence (2026-12-24)

Phase 1 critical email engineering fixes have been implemented:

1. **Production-Grade SMTP Transport (`crates/infrastructure/src/smtp.rs`):**
   - Migrated from custom raw TCP to `lettre` (`0.11`, `tokio1-rustls-tls`).
   - Added `SmtpTlsMode` (`None` for local Mailpit `127.0.0.1:1025`, `StartTls` mandatory upgrade with cert validation, `ImplicitTls` for SMTPS `465`).
   - Added startup validation (`SmtpConfig::from_env_validated()`) in both `simca-backend` and `simca-worker`, rejecting plaintext in production (`APP_ENV=production` / `SMTP_REQUIRE_TLS=true`) and redacting passwords in `Debug` output.
2. **Azure Blob Storage & Local Attachment Delivery (`crates/infrastructure/src/repositories/mail_repo.rs`):**
   - Updated `deliver_queued_message` to retrieve attachments via `BlobStorage::from_env().get_blob(...)` (with legacy local fallback only when `AzureBlobConfig::from_env().is_none()`).
   - Missing or unreadable attachments now fail delivery explicitly with a logged error instead of silently sending 0-byte payloads.
3. **Stored XSS Fix in Webmail Viewer (`apps/frontend/src/lib/sanitize-email-html.ts` & `MailWorkspace.tsx`):**
   - Added `DOMPurify` sanitization (`sanitizeEmailHtml`) and sandboxed `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox">` (`buildSandboxedEmailDocument`) with CSP `default-src 'none'`.
4. **Reliable Background Worker (`apps/worker/src/main.rs`, `mail_repo.rs`, `scripts/start-backend.sh`, `scripts/start-worker.sh`):**
   - Added `claim_due_outbound_messages` using PostgreSQL `FOR UPDATE SKIP LOCKED`, stale `sending` crash recovery (`> 5 minutes`), exponential retry backoff (`30s * 2^retry_count`, max 5 retries), `simca_mail` schema detection, and graceful `SIGINT`/`SIGTERM` shutdown.

### Updated Completion Estimates (Post-Phase 1)
- **Application Layer Completion:** **~78%** (up from ~72% — XSS fixed, attachment delivery fixed, reliable worker locking & startup integrated, test coverage expanded).
- **Production Email Hosting Infrastructure Completion:** **~28%** (up from ~18% — production STARTTLS/TLS SMTP client & retry/crash-recovery worker implemented; Phase 2 Postfix/Dovecot/Rspamd/ClamAV Linux deployment still required before live internet mail hosting).
