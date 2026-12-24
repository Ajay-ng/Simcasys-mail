---
name: subscription-billing
description: >-
  Models SaaS subscription plans, mailbox seat limits, storage quotas, trials,
  upgrades/downgrades, invoices, and failed payment lifecycles for Simca Mail.
  Use when implementing billing, plan enforcement, quota checks, or Super Admin
  plan management.
---

# Subscription & Billing Skill

## When to Use
Use this skill whenever working on subscription plans, organization quotas, seat limits, invoicing, upgrades/downgrades, or payment lifecycle handling.

## Engineering Rules
- **Enforce limits on the backend** before provisioning mailboxes, increasing storage, or enabling plan-gated features.
- Store monetary amounts in integer minor units (`BIGINT` cents) with explicit ISO 4217 currency codes—never floating point.
- Keep an immutable ledger/invoice history; never overwrite finalized invoices.
- Payment webhooks must be verified cryptographically (signature check) and processed **idempotently** (deduplicated by `event_id`).

## Recommended Implementation Patterns
- **Subscription Lifecycle States**:
  - `trialing` -> `active` -> `past_due` (grace period) -> `suspended` -> `canceled`.
  - Define clear behavior per state: e.g., during `past_due` grace period, mail delivery continues with Org Admin warnings; when `suspended`, outbound SMTP/new mailbox creation is blocked while data is preserved for a retention window before deletion.
- **Plan Entitlements & Quotas**:
  - Track `max_mailboxes`, `storage_quota_bytes_per_org` (or per-mailbox), `max_domains`, `max_aliases_per_mailbox`, and feature flags per plan.
  - Enforce mailbox seat limits atomically in a PostgreSQL transaction when creating/reactivating mailboxes.
- **Upgrades & Downgrades**:
  - Upgrades apply immediately (prorated if applicable) and unlock higher quotas.
  - Downgrades validate current usage first: block or schedule at period end if current active mailboxes or used storage exceed the target plan's limits.

## Security Considerations
- Only `OrgAdmin` (within their own organization) and `SuperAdmin` can view invoices or modify subscription plans; Employees must never access billing endpoints.
- Log all plan overrides, manual credits, and suspension/unsuspension actions in the audit log.

## Testing Requirements
- Test seat limit enforcement under concurrent mailbox creation requests.
- Test downgrade rejection when usage exceeds target plan limits.
- Test idempotent webhook processing (duplicate payment-succeeded/failed events) and grace-period transitions.

## Common Mistakes to Avoid
- Using `float` for currency calculations.
- Allowing users to bypass seat limits via concurrent API calls.
- Immediately deleting customer mailboxes on the first failed payment without a grace period.

## Official Documentation
- [PostgreSQL Numeric Types](https://www.postgresql.org/docs/current/datatype-numeric.html)
