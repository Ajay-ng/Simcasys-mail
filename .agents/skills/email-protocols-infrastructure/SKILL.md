---
name: email-protocols-infrastructure
description: >-
  Designs and configures SMTP, IMAP, Postfix, Dovecot, virtual domain routing,
  mailbox storage, and SPF/DKIM/DMARC DNS authentication for Simca Mail. Use when
  implementing domain verification, mailbox provisioning, mail submission, IMAP
  sync, or mail server architecture.
---

# Email Protocols & Infrastructure Skill

## When to Use
Use this skill whenever working on domain management, mailbox provisioning, aliases, distribution groups, SMTP submission/receiving, IMAP access, or Postfix/Dovecot architecture.

## Engineering Rules
- **Never expose a production mail server to the internet without explicit user approval and a reviewed deployment plan.**
- Use **Postfix** (SMTP MTA) and **Dovecot** (IMAP/LMTP/Maildir or mdbox) on Linux-based infrastructure.
- Enforce **TLS** (`STARTTLS` / SMTPS 465 / Submission 587 / IMAPS 993) with modern ciphers; disable plaintext authentication over unencrypted connections.
- All virtual domains, mailboxes, aliases, and distribution groups must be backed by verified PostgreSQL state (via secure lookup maps or provisioning sync).

## Recommended Implementation Patterns
- **Domain Verification & DNS**:
  - Require DNS `TXT` ownership verification token before activating a custom domain for sending/receiving.
  - Guide Org Admins to configure `MX`, `SPF` (`v=spf1 ...`), `DKIM` (`<selector>._domainkey.<domain>`), and `DMARC` (`_dmarc.<domain>`).
- **Postfix Architecture**:
  - Separate inbound MX (port 25) from authenticated submission (ports 587/465) with SASL auth delegated to Dovecot.
  - Reject unauthenticated relaying strictly (`smtpd_relay_restrictions`).
  - Deliver inbound mail to Dovecot via **LMTP** so Dovecot handles Sieve rules and per-mailbox quota enforcement atomically.
- **Dovecot Architecture**:
  - Store mailboxes isolated by `{organization_id}/{mailbox_id}` using `mdbox` or `Maildir`.
  - Enforce storage quotas in Dovecot (`quota` plugin) synchronized with the organization's subscription plan.
- **DKIM Key Management**: Generate per-domain RSA-2048 (or Ed25519 where supported) DKIM keys, store private keys encrypted at rest, and support zero-downtime selector rotation.

## Security Considerations
- Prevent open relays, header injection, and unauthorized `From:` spoofing (enforce `smtpd_sender_login_maps` so authenticated users can only send from their own mailbox or authorized aliases).
- Never allow one organization to claim or verify a domain already verified by another active organization.

## Testing Requirements
- Test SMTP submission, LMTP delivery, alias expansion, distribution groups, and quota rejection in an isolated local Docker mail sandbox (never against live public recipients).
- Test DNS verification state machine (pending, verified, failed, revoked).

## Common Mistakes to Avoid
- Allowing users to send with arbitrary `From:` addresses not owned by their mailbox/organization.
- Forgetting to update Postfix/Dovecot virtual maps or caches when a mailbox is suspended or deleted.
- Exposing port 25/587 in local dev containers to external networks.

## Official Documentation
- [Postfix Documentation](https://www.postfix.org/documentation.html)
- [Dovecot Documentation](https://doc.dovecot.org/)
