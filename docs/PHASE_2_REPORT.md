# SIMCA MAIL — Phase 2 Report: Database Integrity & Core Business Workflows

**Status:** PASSED  
**Date:** 2026-12-18

---

## 1. PostgreSQL Schema Audit

Verified local PostgreSQL 16 (`simca_mail`) contains all 22 core tables across migrations `0001`–`0004`:
- Identity & multi-tenancy: `users`, `organizations`, `organization_memberships`, `organization_roles`, `sessions`, `password_resets`, `mfa_secrets`, `audit_logs`
- Platform & billing: `platform_roles`, `platform_admin_assignments`, `subscription_plans`, `organization_subscriptions`
- Email & onboarding: `domains`, `dkim_keys`, `employee_activations`, `mailboxes`, `mailbox_aliases`, `distribution_groups`, `distribution_group_members`, `imap_app_passwords`, `migration_jobs`, `organization_onboarding_progress`

All queries use SQLx parameterized bindings (`$1`, `$2`, ...), transactional locks (`FOR UPDATE`) for seat/quota checks and token rotation, and server-derived `TenantContext`.

---

## 2. Core Business Workflow & Tenant Isolation Verification

Implemented and ran `crates/infrastructure/tests/phase2_tenant_isolation_tests.rs` against live PostgreSQL `simca_mail`:
1. **Cross-Tenant Context Isolation**: Verified `auth_repo::resolve_tenant_context` rejects Org A's user attempting to access Org B, while succeeding for Org A.
2. **Custom Domain Enforcement**: Verified `domain_repo::add_custom_domain` rejects temporary Simca subdomains (`acme.simcamail.com`), persists unverified custom domains (`ownership_verified_at = NULL`, `mail_enabled = false`), and isolates `list_org_domains` per tenant.
3. **Mailbox Provisioning Gate & IDOR Protection**: Verified `provisioning_repo::provision_mailbox` rejects mailbox creation before domain ownership verification and rejects cross-tenant domain IDs.
4. **7-Step Onboarding Persistence**: Verified `organization_onboarding_progress` persists all 7 required steps (`HOSTING`, `SETUP_USERS`, `SETUP_GROUPS`, `DNS_MAPPING`, `EMAIL_MIGRATION`, `EMAIL_ACCESS`, `YOU_ARE_ALL_SET`) and transitions `current_state` to `DOMAIN_ADDED` upon domain addition.
5. **Dynamic Pricing & Pooled Storage Sync**: Verified `plan_repo::get_or_provision_org_subscription` provisions an active PostgreSQL subscription with pooled storage quota.

**Result:** `phase2_cross_tenant_isolation_domain_gate_and_onboarding_persistence` — **PASSED (1/1)**
