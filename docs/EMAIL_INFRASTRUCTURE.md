# Simca Mail — Email Infrastructure Architecture

> **Status**: Planned (Phase 0) — Never expose a production mail server without explicit approval and a reviewed deployment plan.
> **Last Updated**: 2026-12-17

## 1. Component Integration (Postfix + Dovecot + Rspamd + ClamAV + PostgreSQL)

1. **Postfix (SMTP MTA)**:
   - Listens on port 25 (inbound MX), port 587 (STARTTLS submission), and port 465 (SMTPS implicit TLS).
   - Queries PostgreSQL via read-only `pgsql` virtual maps (`virtual_mailbox_domains`, `virtual_mailbox_maps`, `virtual_alias_maps`, `smtpd_sender_login_maps`) filtered by `domains.mail_enabled = true` and `mailboxes.status = 'active'`.
   - Enforces `smtpd_sender_login_maps` so authenticated users can only send from their own mailbox or authorized aliases.
2. **Rspamd + ClamAV (Milter)**:
   - Connected to Postfix via milter protocol for **both inbound and outbound** mail.
   - Evaluates SPF, DKIM, DMARC, ARC, greylisting, and spam heuristics; scans all attachments via `clamd` (ClamAV).
   - Signs outbound mail with the domain's active DKIM private key (fetched securely / decrypted by signing service) and enforces per-mailbox/per-org outbound rate limits.
3. **Dovecot (IMAP / LMTP / Storage)**:
   - Receives inbound mail from Postfix via **LMTP**, executes user Sieve filters (`sieve_rules`), and enforces per-mailbox & pooled org quotas.
   - Stores mail in `mdbox` (or `Maildir`) partitioned by `/{organization_id}/{mailbox_id}/`.
   - Serves **IMAPS (993)** for external mail clients and **SASL auth** for Postfix submission.
   - Rust backend (`apps/api`) connects to Dovecot via IMAPS (service/master auth) for webmail operations and syncs message metadata into `mail_messages_meta`.

## 2. Domain Readiness & Mail Activation Gate

Per Finalized Business Rules #10–#13:
1. **No Simca Subdomains**: Customers must register their own custom domain.
2. **TXT Ownership Verification**: Worker verifies `_simca-verify.<domain>` DNS TXT record before allowing mailbox creation.
3. **DNS Readiness Gate**: Sending and receiving (`domains.mail_enabled`) remain **disabled** until automated DNS checks verify:
   - `MX` points to Simca Mail's MX host(s).
   - `SPF` (`v=spf1 include:... ~all` or `-all`) is valid.
   - `DKIM` (`<selector>._domainkey.<domain>`) matches the generated public key.
   - `DMARC` (`_dmarc.<domain>`) policy record is present.

## 3. Reliable Delivery, Retries & Bounce Handling

- **Outbound Idempotency**: Webmail sends include `Idempotency-Key` stored in `mail_outbound_queue` to prevent duplicate sends on client/worker retries.
- **Scheduled Sending**: `mail_outbound_queue` holds `scheduled_at` messages; `apps/worker` dispatches them when due.
- **Retries & Bounces**: Transient 4xx SMTP errors follow Postfix exponential backoff (`maximal_queue_lifetime`); permanent 5xx bounces/DSNs are parsed via VERP/bounce handler and recorded in `mail_outbound_queue` + surfaced to the sender.

## 4. Interoperability & Production Prerequisites

To interoperate reliably with Gmail, Outlook, and Yahoo:
- Valid TLS certificates (Let's Encrypt / ACME) for MX/Submission/IMAPS hostnames.
- Static public IP(s) with matching **PTR (reverse DNS)** and clean blocklist status.
- Unblocked outbound port 25 (requires cloud provider approval; Azure blocks port 25 on standard VMs).
- Local development uses an isolated Docker mail sandbox (no public port 25).


---

## 5. Phase 1 Implementation Updates (2026-12-24)

### Outbound SMTP Security & TLS (`crates/infrastructure/src/smtp.rs`)
- Replaced raw TCP SMTP client with `lettre` (`tokio1-rustls-tls`, `smtp-transport`, `builder`, `hostname`).
- Supports `SMTP_TLS_MODE`:
  - `none`: Plaintext for local Mailpit (`127.0.0.1:1025` / `localhost`).
  - `starttls`: Mandatory STARTTLS with full TLS certificate validation (default for all non-local hosts; never downgrades to plaintext).
  - `tls` / `smtps`: Implicit TLS (port `465`) with full certificate validation.
- Startup configuration validation (`SmtpConfig::from_env_validated()`) rejects plaintext when `APP_ENV=production` or `SMTP_REQUIRE_TLS=true`, validates paired `SMTP_USERNAME`/`SMTP_PASSWORD`, and redacts secrets in `Debug` logs.
- Optional `SMTP_TIMEOUT_SECS` (default `15`).

### Attachment Storage Delivery (`crates/infrastructure/src/repositories/mail_repo.rs`)
- `deliver_queued_message` now retrieves attachments via `BlobStorage::from_env().get_blob("attachments/<storage_key>")`, supporting both Azure Blob Storage (`AZURE_STORAGE_*`) and local `uploads/` fallback.
- Missing or unreadable attachments fail delivery explicitly with a clear error logged to `email_delivery_logs` rather than sending silent 0-byte attachments.

### Webmail HTML Viewer Security (`apps/frontend/src/lib/sanitize-email-html.ts` & `MailWorkspace.tsx`)
- Replaced unsafe `dangerouslySetInnerHTML` with `DOMPurify` sanitization (`sanitizeEmailHtml`) + a sandboxed `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox">` (`buildSandboxedEmailDocument`) with CSP `default-src 'none'; img-src https: http:; style-src 'unsafe-inline';`.
- Strips `<script>`, `<iframe>`, `<object>`, `<embed>`, `<form>`, inline `on*` event handlers, and `javascript:`/`vbscript:`/`data:` URLs while preserving normal email formatting and readable plain-text `<pre>` rendering.

### Background Worker (`apps/worker/src/main.rs` & `scripts/start-worker.sh`)
- `simca-worker` detects `simca_mail` PostgreSQL `search_path`, validates `SmtpConfig` at startup, handles `SIGINT` and `SIGTERM` gracefully, and polls every `WORKER_POLL_INTERVAL_SECS` (default `15`s).
- `claim_due_outbound_messages` uses `FOR UPDATE SKIP LOCKED` inside a PostgreSQL transaction to prevent duplicate processing across concurrent workers, recovers stale `sending` jobs older than 5 minutes after crashes, and applies exponential retry backoff (`30s * 2^retry_count`, max 5 attempts).
- Local startup: `./scripts/start-backend.sh` starts Redis, `simca-worker`, and `simca-backend` together (or run `./scripts/start-worker.sh` independently). In production, deploy `simca-worker` as an independent managed service alongside `simca-backend`.
