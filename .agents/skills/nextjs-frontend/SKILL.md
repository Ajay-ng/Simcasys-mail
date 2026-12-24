---
name: nextjs-frontend
description: >-
  Builds Simca Mail frontend features using Next.js App Router, TypeScript,
  Server/Client Components, typed API integration, and form validation. Use when
  implementing or refactoring pages, layouts, data fetching, or client interactions
  in the Super Admin, Organization Admin, or Employee Workspace panels.
---

# Next.js Frontend Skill

## When to Use
Use this skill whenever building routes, layouts, data fetching, forms, or state management in Simca Mail's Next.js frontend.

## Engineering Rules
- Use **Next.js App Router** (`app/` directory) with strict **TypeScript** (`strict: true`, no `any`).
- Separate panel route groups clearly (e.g., `(employee)`, `(org-admin)`, `(super-admin)`, `(auth)`).
- Keep Server Components as the default; add `'use client'` only at leaf components that need browser APIs, event handlers, or interactive state.
- Never trust client-side `organization_id` or role state as a security boundary; backend APIs enforce tenant isolation and RBAC.
- Separate mock/fixture data cleanly from production API clients; never leave mock data wired into production paths.

## Recommended Implementation Patterns
- **Typed API Client**: Centralize `fetch` wrappers with typed request/response DTOs, normalized error parsing, and `credentials: 'include'` (or server-side cookie forwarding) for HttpOnly session auth.
- **Forms & Validation**: Validate forms on the client for UX (e.g., Zod + React Hook Form or controlled form state) while always relying on server-side validation as the source of truth. Display field-level and form-level server errors clearly.
- **Loading & Error Boundaries**: Provide `loading.tsx` skeletons and `error.tsx` boundaries per route segment, plus explicit empty and success states.
- **Performance**: Use Next.js Server Components for initial shell/data where appropriate, `next/image` for static/avatar assets, dynamic imports (`next/dynamic`) for heavy editors (e.g., rich email composer), and avoid unnecessary client bundle bloat.

## Security Considerations
- Never store session tokens in `localStorage` or `sessionStorage`; use `HttpOnly`, `Secure`, `SameSite` cookies managed by the Rust backend.
- Sanitize any rendered HTML email bodies strictly (e.g., server-side sanitization + sandboxed iframe or strict DOMPurify allowlist) to prevent stored XSS.
- Never expose internal secrets or admin-only endpoints in `NEXT_PUBLIC_*` environment variables.

## Testing Requirements
- Unit/component tests with **Vitest** and **React Testing Library** covering loading, error, empty, and success states.
- End-to-end flows with **Playwright** for critical journeys (login, compose/read mail, org domain setup, RBAC redirects).

## Common Mistakes to Avoid
- Marking entire page trees `'use client'` unnecessarily.
- Passing `organization_id` from URL/localStorage and assuming the user belongs to that org.
- Rendering raw email HTML directly with `dangerouslySetInnerHTML`.
- Ignoring 401/403/429 API responses in UI state transitions.

## Official Documentation
- [Next.js App Router Docs](https://nextjs.org/docs/app)
- [TypeScript Handbook](https://www.typescriptlang.org/docs/handbook/intro.html)
