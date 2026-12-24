---
name: multi-tenant-architecture
description: >-
  Enforces strict organization isolation, membership verification, RBAC,
  resource ownership, and cross-tenant security across Simca Mail. Use when
  designing or reviewing any tenant-scoped feature, database table, API endpoint,
  cache key, or background job.
---

# Multi-Tenant Architecture Skill

## When to Use
Use this skill for every feature in Simca Mail that touches organization data, user memberships, roles, mailboxes, domains, productivity modules, or Super Admin operations.

## Engineering Rules
- **Never trust `organization_id` from the frontend** (body, query, or headers) as proof of access.
- Derive the active tenant from the authenticated user's verified session and `organization_memberships` record on the backend.
- Enforce **RBAC** (`SuperAdmin`, `OrgAdmin`, `Member`/Employee) at the route/service boundary.
- Enforce **resource ownership** (e.g., Employee A cannot read Employee B's private mailbox, drafts, notes, or bookmarks unless explicitly shared).
- Enforce **mailbox ownership** and **storage/seat quotas** per organization.

## Recommended Implementation Patterns
- **TenantContext Extractor**: Every tenant-scoped Axum handler takes `TenantContext { user_id, organization_id, role, membership_id }`.
- **Scoped Cache & Storage Keys**: Prefix all Redis keys (`org:{org_id}:...`) and object/mailbox storage paths (`/{org_id}/{mailbox_id}/...`) with `organization_id`.
- **Background Jobs**: Every Redis/worker job payload must carry `organization_id` and re-verify organization status (active, not suspended) before executing.
- **Explicit Sharing Model**: For shared calendars, contacts, folders, or team collaboration, model explicit `resource_shares` tables with `(organization_id, resource_type, resource_id, grantee_id, permission)`—never allow cross-org sharing unless explicitly designed and audited.
- **Super Admin Access**: Super Admin actions on a specific tenant must be explicitly authorized (`SuperAdmin` role), scoped to dedicated `/api/super-admin/*` routes, and written to an immutable audit log.

## Security Considerations
- Prevent IDOR: returning `404 Not Found` (or `403 Forbidden` per API policy) when a resource belongs to a different `organization_id` so attackers cannot enumerate cross-tenant IDs.
- Prevent privilege escalation: Org Admins can manage roles within their own organization only, and can never grant `SuperAdmin`.

## Testing Requirements
- **Mandatory Cross-Tenant Isolation Tests**: For every new endpoint and table, test that a valid user in Org A receives `403`/`404` when attempting to read, update, or delete resources created by Org B.
- Test suspended organization behavior (login/mail/API blocked appropriately).

## Common Mistakes to Avoid
- Filtering by `organization_id` on `GET` list endpoints but forgetting `AND organization_id = $2` on `GET /:id`, `PATCH /:id`, or `DELETE /:id`.
- Using global Redis cache keys like `mailbox:{id}` without `org_id` or verifying ownership.
- Allowing Org Admins to invite or modify users in other organizations.

## Official Documentation
- [OWASP Broken Access Control](https://owasp.org/Top10/A01_2021-Broken_Access_Control/)
- [PostgreSQL Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
