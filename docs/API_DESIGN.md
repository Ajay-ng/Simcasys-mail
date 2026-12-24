# Simca Mail — API Design (`/api/v1`)

> **Status**: Planned (Phase 0) — Endpoints will be implemented phase by phase.
> **Last Updated**: 2026-12-17

## 1. Conventions & Standards

- **Base Path**: `/api/v1`
- **Transport**: JSON over HTTPS; `HttpOnly; Secure; SameSite=Lax` session cookies + CSRF header (`X-CSRF-Token`) on state-changing requests.
- **Tenant Isolation Rule**: `/workspace/*` and `/org/*` endpoints **never** accept `organization_id` from request body or query params; `TenantContext` derives it from the verified server-side session (`active_organization_id`).
- **Pagination**:
  - Cursor-based (`cursor`, `limit` max 100, `next_cursor`, `has_more`) for mail messages, audit logs, and activity feeds.
  - Offset/page (`page`, `per_page` max 100, `total`) for bounded admin tables.
- **Error Envelope**:
  ```json
  {
    "error": {
      "code": "FORBIDDEN",
      "message": "Human-readable error message",
      "details": [],
      "request_id": "req_01J..."
    }
  }
  ```

## 2. Route Namespaces

### 2.1 Authentication & Session (`/api/v1/auth`)
- `POST /auth/login` — Email + password login (rate-limited).
- `POST /auth/mfa/verify` — Complete TOTP MFA challenge.
- `POST /auth/logout` — Revoke current session.
- `POST /auth/refresh` — Rotate session/refresh token.
- `GET  /auth/me` — Current user, active organization, role, permissions, and list of user's organizations.
- `POST /auth/switch-organization` — `{ "organization_id": "uuid" }` (verifies active membership, updates session context).
- `POST /auth/activate` — Activate employee account via secure token + set password.
- `POST /auth/password-reset/request` & `POST /auth/password-reset/confirm`.

### 2.2 Organization Admin (`/api/v1/organization-admin`) — Requires `Owner` or `OrgAdmin`
- **Organization**: `GET/PATCH /organization-admin/profile`, `GET/PATCH /organization-admin/policies`.
- **Domains**:
  - `GET/POST /org/domains`, `DELETE /org/domains/{id}`
  - `POST /org/domains/{id}/verify-txt` — Trigger DNS TXT verification.
  - `POST /org/domains/{id}/check-dns` — Verify MX, SPF, DKIM, DMARC readiness.
  - `POST /org/domains/{id}/dkim/rotate` — Rotate DKIM selector/key.
- **Employees & Invitations**:
  - `GET/POST /org/employees` (direct creation + activation email)
  - `POST /org/employees/bulk-csv` (multipart CSV upload, validated & queued)
  - `PATCH /org/employees/{membership_id}`, `POST /org/employees/{id}/suspend`
- **Mailboxes, Aliases & Groups**:
  - `GET/POST /org/mailboxes` (blocked unless domain verified + within plan seat limit)
  - `PATCH /org/mailboxes/{id}/quota`, `POST /org/mailboxes/{id}/suspend`
  - `POST /org/mailboxes/{id}/delegations` (explicitly audited delegation/compliance access)
  - `GET/POST/DELETE /org/aliases`
  - `GET/POST/DELETE /org/groups`, `POST/DELETE /org/groups/{id}/members`
- **Billing & Audit**:
  - `GET /org/billing/subscription`, `POST /org/billing/change-plan`, `GET /org/billing/invoices`
  - `GET /org/audit-logs`

### 2.3 Employee Workspace (`/api/v1/user`) — Requires Active Membership
- **Business Email**:
  - `GET/POST /workspace/mail/folders`, `PATCH/DELETE /workspace/mail/folders/{id}`
  - `GET /workspace/mail/threads` (cursor, folder, search `q`, filter `unread|starred|important`)
  - `GET /workspace/mail/threads/{id}` (sanitized HTML + attachment metadata)
  - `POST /workspace/mail/messages/send` (`Idempotency-Key`, supports `scheduled_at`, CC/BCC, attachments)
  - `POST /workspace/mail/drafts`, `PATCH/DELETE /workspace/mail/drafts/{id}`
  - `PATCH /workspace/mail/messages/bulk` (read/unread, star, move folder, spam, trash, archive)
  - `GET /workspace/mail/attachments/{id}/download`
  - `GET/PUT /workspace/mail/signatures`, `GET/POST/DELETE /workspace/mail/rules`
- **Productivity Modules**:
  - `GET/POST/PATCH/DELETE /workspace/calendar/calendars` & `/workspace/calendar/events`
  - `GET/POST/PATCH/DELETE /workspace/contacts`, `/workspace/contacts/import`, `/workspace/contacts/export`
  - `GET/POST/PATCH/DELETE /workspace/tasks`, `POST /workspace/tasks/{id}/comments`
  - `GET/POST/PATCH/DELETE /workspace/notes`, `/workspace/notes/folders`
  - `GET/POST/PATCH/DELETE /workspace/bookmarks`, `/workspace/bookmarks/collections`
  - `GET/POST /workspace/collaboration/channels`, `/posts`, `/activity`
  - `GET /workspace/events` (SSE real-time notifications)

### 2.4 Super Admin (`/api/v1/admin`) — Requires `SuperAdmin` Role
- `GET/PATCH /admin/organizations`, `POST /admin/organizations/{id}/suspend`
- `GET /super-admin/domains`, `GET /super-admin/mailboxes`
- `GET/POST/PATCH /super-admin/plans`, `GET /super-admin/revenue`
- `GET /super-admin/monitoring/mail-queues`, `/delivery`, `/storage`
- `GET/POST /super-admin/abuse/alerts`, `GET /super-admin/audit-logs`
