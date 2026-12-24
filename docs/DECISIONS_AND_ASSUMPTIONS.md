# Simca Mail — Decisions and Assumptions

> **Last Updated**: 2026-12-17

## 1. Confirmed Business Decisions (Finalized — Do Not Change)
- Multi-organization user membership with server-side organization switching.
- Org Admin directly creates employees and mailboxes; supports secure activation & CSV bulk import.
- Exactly 1 personal mailbox per employee; aliases limited by plan; distribution groups internal-only initially.
- Pooled organization storage with optional per-mailbox limits.
- Separate protected `Organization Owner` role.
- Failed subscriptions: 7-day grace period → restricted service → 30-day data retention (subject to legal holds).
- Custom domains only (no temporary Simca subdomains); TXT verification required before mailbox creation; send/receive disabled until MX, SPF, DKIM, and DMARC are ready.
- Employee mailbox contents private by default; access requires authorized delegation or audited compliance access.
- Real external email interoperability (Gmail, Outlook, Yahoo).

## 2. Proposed Technical Decisions (Pending Approval)
- **Monorepo Layout**: Single repository with `apps/web` (Next.js) + `apps/api`, `apps/worker`, `crates/{domain,infra}` (Rust Cargo workspace).
- **Webmail-to-Dovecot Protocol**: Rust backend communicates with Dovecot via IMAPS (service/master auth) + PostgreSQL metadata cache (`mail_messages_meta`).
- **Object Storage Abstraction**: `StorageBackend` trait using MinIO (S3-compatible) in local Docker dev and Azure Blob / S3-compatible in production.
- **Session Transport**: `HttpOnly; Secure; SameSite=Lax` cookies + `X-CSRF-Token` header.

## 3. Unresolved Decisions (Require User Input)
1. **Payment Provider**: Which payment provider should be approved for Phase 4 (e.g., Stripe, Paddle, Razorpay)? Kept behind a `BillingProvider` trait until approved.
2. **External Mail Hosting / Port 25**: When moving beyond local Docker sandbox to real external email testing (Phase 3/6), which Linux VM/VPS or SMTP relay host will be used (since Azure blocks outbound port 25 on standard VMs)?
3. **Restricted Service Behavior**: During the post-grace `restricted` period, should inbound email still be accepted (while outbound & webmail compose are blocked), or should both inbound and outbound be paused?
4. **CSV Bulk Import Limit**: Maximum rows per CSV upload and whether initial passwords are auto-generated with forced reset on activation (recommended: activation token link, no plaintext passwords in CSV).
