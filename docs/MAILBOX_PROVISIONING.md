# Simca Mail — Mailbox Provisioning & Address Types

> **Last Updated**: 2026-12-18

## 1. Address Types
- **Personal Mailbox** (`mailbox_type = 'personal'`): Independent employee mailbox; strictly **1 per employee per organization membership** (`ux_mailboxes_one_personal_per_member`).
- **Shared Organizational Mailbox** (`mailbox_type = 'shared'`): Shared mailbox (e.g., `support@company.com`) with independent storage and no single owner.
- **Email Alias** (`mailbox_aliases`): Routes messages to an existing mailbox; limited by `max_aliases_per_mailbox` on the plan; creates no extra storage allocation.
- **Internal Distribution Group** (`distribution_groups`): Routes messages to authorized internal organization members (`delivery_policy = 'internal_only'`).

## 2. Automatic `EMAIL_PROVISIONING_ENABLED` Gate
Evaluated on the backend by `evaluate_provisioning_eligibility`:
1. Organization is not `suspended` or `restricted`.
2. Subscription is `trialing`, `active`, or `past_due`.
3. At least one domain has completed DNS TXT ownership verification.
4. At least one active domain has passed `MX`, `SPF`, `DKIM`, and `DMARC` checks (`mail_enabled = TRUE`).

## 3. Separate IMAP/SMTP Credentials
External clients (Apple Mail, Outlook, Thunderbird) authenticate using revocable per-mailbox app passwords (`imap_app_passwords`) hashed with Argon2id—never reusing webmail portal passwords.
