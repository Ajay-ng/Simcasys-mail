---
name: api-design
description: >-
  Defines REST API conventions, request/response DTO contracts, pagination,
  filtering, server-side validation, versioning, and error response standards
  for Simca Mail. Use when designing or reviewing backend endpoints and frontend
  API clients.
---

# API Design Skill

## When to Use
Use this skill whenever designing new REST endpoints, modifying request/response schemas, or aligning frontend TypeScript clients with Rust/Axum handlers.

## Engineering Rules
- Version all APIs under `/api/v1/...`.
- Separate route namespaces clearly by panel/privilege:
  - `/api/v1/auth/...` (authentication, session, MFA)
  - `/api/v1/workspace/...` (Employee Workspace: mail, calendar, contacts, tasks, notes, bookmarks, collaboration)
  - `/api/v1/org/...` (Organization Admin: domains, mailboxes, aliases, groups, members, billing, org audit logs)
  - `/api/v1/super-admin/...` (Super Admin: tenants, global plans, platform health, abuse/compliance)
- Never require or trust `organization_id` in request bodies for tenant-scoped `/workspace/` or `/org/` routes; derive it from the authenticated session/membership.

## Recommended Implementation Patterns
- **Consistent Error Envelope**:
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Human-readable summary",
      "details": [{ "field": "domain", "message": "Invalid domain format" }],
      "request_id": "req_01J..."
    }
  }
  ```
- **Pagination**:
  - Use **cursor-based pagination** (`cursor`, `limit`, `next_cursor`, `has_more`) for high-volume streams (mailboxes/messages, audit logs, activity feeds).
  - Use bounded page/offset or cursor pagination for smaller admin tables, always capping `limit` (e.g., max `100`).
- **Filtering & Sorting**: Whitelist sortable columns and filter enums explicitly on the server—never pass raw column names into SQL.
- **Idempotency**: Support `Idempotency-Key` headers on sensitive creation/billing/send endpoints where duplicate retries could cause side effects.
- **HTTP Status Codes**: `200 OK`, `201 Created`, `204 No Content`, `400 Bad Request` / `422 Unprocessable Entity`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict`, `429 Too Many Requests`.

## Security Considerations
- Never expose internal database error strings or stack traces in API responses.
- Use explicit request/response DTO structs—never serialize raw database models directly if they contain internal fields (`password_hash`, `dkim_private_key`, internal flags).

## Testing Requirements
- Contract tests verifying status codes, error envelope shape, pagination boundaries, and invalid input rejection.

## Common Mistakes to Avoid
- Returning `200 OK` with `{ "success": false }` instead of proper HTTP status codes.
- Unbounded `GET` list endpoints without `limit` caps.
- Exposing `password_hash` or internal tokens in serialized JSON responses.

## Official Documentation
- [HTTP Semantics (RFC 9110)](https://www.rfc-editor.org/rfc/rfc9110)
