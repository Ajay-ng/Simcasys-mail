# Simca Mail — Security Plan

> **Status**: Planned (Phase 0) — Controls enforced from Phase 1 onward.
> **Last Updated**: 2026-12-17

## 1. Threat Model & Mitigations

| Threat | Vector | Mitigation |
| :--- | :--- | :--- |
| **Cross-Tenant IDOR** | User in Org A guesses/supplies Org B resource UUID | `TenantContext` derives `organization_id` from server session; all SQLx queries filter by `organization_id`; composite FKs; automated cross-tenant negative tests. |
| **Org Switching Bypass** | Manipulated cookie or `switch-organization` payload | `switch-organization` verifies active `organization_memberships` row in DB before updating session `active_organization_id`. |
| **Stored XSS in Webmail** | Malicious `<script>`, `<svg>`, event handlers in inbound HTML email | Server-side allowlist HTML sanitizer + sandboxed iframe (`sandbox="allow-popups"`) + strict CSP + external images blocked by default. |
| **Unauthorized Mailbox Access** | Org Admin reading employee mail without consent | Mailbox contents private by default; requires explicit `mailbox_delegations` entry; every compliance/delegated read emits an immutable `audit_logs` event. |
| **SQL Injection** | Dynamic SQL construction | 100% SQLx parameterized queries (`query!` / `query_as!`); `clippy` + code review checks. |
| **SSRF** | Malicious URL in Bookmarks or Calendar ICS import | HTTPS-only scheme, DNS resolution before connect, block RFC1918/loopback/link-local/ULA IPs, disable auto-redirects. |
| **Open Relay / Spoofing** | Unauthenticated SMTP or forged `From:` header | Postfix `smtpd_relay_restrictions` + `smtpd_sender_login_maps` verifying authenticated user owns `From:` mailbox/alias. |
| **Malware / Spam Abuse** | Infected attachments or compromised account spamming | ClamAV milter scanning all inbound/outbound/uploads; Rspamd scoring & outbound rate limits; auto-throttle + alert. |
| **CSRF** | Cross-site state-changing form/fetch | `SameSite=Lax` + `HttpOnly` + `Secure` cookies + `X-CSRF-Token` validation + strict CORS allowlist. |

## 2. Authentication & Session Security

- **Passwords**: Argon2id (`spawn_blocking`) with unique per-user salt; minimum length & breach/policy checks.
- **MFA**: TOTP (RFC 6238) with encrypted secret storage and hashed single-use recovery codes; Org Admins can require MFA for their organization.
- **Sessions**: Opaque 256-bit random tokens; SHA-256 hash stored in Redis/PostgreSQL; session rotation on login, org switch, and privilege change; full revocation on logout/password reset/suspension.
- **Rate Limiting**: Redis sliding-window rate limits on `/auth/login`, `/auth/mfa/verify`, `/auth/password-reset/*`, and `/workspace/mail/messages/send`.

## 3. RBAC & Organization Owner Protection

- **Roles**: `SuperAdmin` (platform), `Owner` (protected org role), `OrgAdmin`, `Employee`, plus optional custom org roles.
- **Owner Protection**: An `Owner` membership cannot be deleted or demoted by an `OrgAdmin`; transferring ownership requires explicit `Owner` confirmation; an organization must always retain at least one active `Owner`.

## 4. Secrets, Encryption & Audit Logging

- **Secrets**: Never committed to Git; injected via environment/secret manager.
- **At-Rest Encryption**: DKIM private keys and TOTP secrets encrypted with application-level envelope encryption (AES-256-GCM / KMS key in prod) before storing in PostgreSQL.
- **Audit Logs**: Immutable `audit_logs` recording auth events, org switches, domain/DKIM changes, employee creation/suspension, role changes, delegation grants/accesses, billing changes, and Super Admin actions.

## 5. Backup & Recovery

- **PostgreSQL**: Continuous archiving (WAL/PITR) + encrypted daily snapshots; tested restore drills in non-prod.
- **Mailbox & Object Storage**: Incremental encrypted backups of Dovecot `mdbox` and S3/Blob storage.
- **DKIM Private Keys**: Encrypted backup stored separately from database dumps with strict access control.
