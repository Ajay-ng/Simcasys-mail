---
name: application-security
description: >-
  Enforces secure authentication, session management, CSRF/XSS/SSRF/SQLi/IDOR
  prevention, rate limiting, and secret management across Simca Mail. Use when
  implementing auth flows, API endpoints, file uploads, or conducting security
  reviews.
---

# Application Security Skill

## When to Use
Use this skill for authentication, sessions, RBAC, input validation, file handling, rate limiting, secrets, and security audits.

## Engineering Rules
- **Authentication**: Hash passwords with **Argon2id** (unique per-user salt, strong memory/time parameters). Support MFA (TOTP) and secure password reset tokens (short-lived, single-use, hashed in DB).
- **Sessions**: Use opaque, cryptographically random session tokens stored hashed in Redis/PostgreSQL, delivered via `HttpOnly`, `Secure`, `SameSite=Lax` (or `Strict`) cookies. Rotate session IDs on login and privilege changes.
- **SQL Injection**: Use **SQLx** parameterized queries exclusively.
- **IDOR**: Always scope lookups by `(resource_id, organization_id, owner/role)` on the backend.
- **Secrets**: Never hardcode or commit secrets, API keys, JWT/session signing keys, or DKIM keys. Use environment/secret manager injection.

## Recommended Implementation Patterns
- **CSRF Protection**: Combine `SameSite` cookies with CSRF tokens (or custom header + strict CORS origin allowlist) on state-changing requests.
- **XSS Prevention**:
  - React escapes text by default; never use `dangerouslySetInnerHTML` on untrusted data.
  - Sanitize HTML email bodies on the server and render inside a sandboxed container/iframe with strict CSP (`Content-Security-Policy`).
- **SSRF Prevention**: For features that fetch external URLs (e.g., Bookmark metadata/favicons, calendar ICS subscriptions, webhook URLs), validate schemes (`https://` only), resolve DNS, and block private/loopback/link-local IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.0.0/16`, `::1`, etc.) before connecting, and disable automatic redirects to private IPs.
- **Rate Limiting**: Use Redis sliding-window/token-bucket rate limiters on `/auth/login`, `/auth/forgot-password`, API mutations, and mail-send endpoints.
- **Audit Logging**: Record actor, `organization_id`, action, target resource, IP/user-agent, and timestamp for sensitive events.

## Testing Requirements
- Negative security tests for: unauthenticated access (`401`), wrong role (`403`), cross-tenant IDOR (`403`/`404`), brute-force rate limit (`429`), and invalid/oversized uploads (`400`/`413`).

## Common Mistakes to Avoid
- Storing auth tokens in `localStorage`.
- Trusting `X-Forwarded-For` without configuring trusted proxy hops.
- Fetching user-provided URLs directly with `reqwest` without SSRF IP filtering.

## Official Documentation
- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [OWASP Cheat Sheet Series](https://cheatsheetseries.owasp.org/)
