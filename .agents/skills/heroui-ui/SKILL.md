---
name: heroui-ui
description: >-
  Implements Simca Mail user interfaces using HeroUI v3 and Tailwind CSS v4
  with accessible, responsive layouts and consistent loading, error, and empty
  states. Use when creating or updating UI components, design tokens, tables,
  modals, drawers, or workspace layouts.
---

# HeroUI v3 & Tailwind CSS v4 Skill

## When to Use
Use this skill whenever building UI components, layouts, forms, tables, or design system primitives in Simca Mail.

## Engineering Rules
- **Always use HeroUI v3** and **Tailwind CSS v4** (`@import "tailwindcss";` CSS-first configuration).
- **Never use deprecated HeroUI v1/v2 APIs** or NextUI legacy imports. Verify component props and compound component patterns against HeroUI v3 documentation before use.
- Do not copy proprietary UI, layouts, or branding from Zoho Mail or any other product; build Simca Mail's own clean, original design system.
- Every data-driven view must implement **loading**, **error**, **empty**, and **success** states.

## Recommended Implementation Patterns
- **Workspace Shell**: Use responsive CSS Grid/Flexbox layouts with collapsible navigation rail for Employee Workspace (Mail, Calendar, Contacts, Tasks, Notes, Bookmarks, Collaboration) and clear administrative sidebars for Org Admin and Super Admin panels.
- **Reusable Primitives**: Wrap common patterns (e.g., `DataTable`, `EmptyState`, `ErrorBanner`, `ConfirmDialog`, `QuotaProgressBar`, `StatusBadge`) in a shared `components/ui/` layer so panels stay visually consistent.
- **Accessibility**:
  - Ensure full keyboard navigation (Tab order, Escape to close drawers/modals, arrow-key navigation in mail lists/menus).
  - Use semantic HTML (`<main>`, `<nav>`, `<header>`, `<button>`) and proper `aria-label` / `aria-describedby` attributes on icon-only buttons (e.g., Archive, Delete, Star, Reply).
  - Maintain WCAG AA color contrast in both light and dark themes.
- **Theming**: Define Simca Mail semantic color tokens (`primary`, `surface`, `danger`, `warning`, `success`) via Tailwind CSS v4 `@theme` and HeroUI v3 theme variables.

## Security Considerations
- Ensure confirmation dialogs for destructive actions (deleting mailboxes, revoking domains, suspending tenants) clearly state the target resource name and impact.
- Avoid rendering untrusted user-supplied strings as HTML inside tooltips, badges, or table cells.

## Testing Requirements
- Test interactive HeroUI v3 components (modals, forms, dropdowns, tabs) with **Vitest** + **React Testing Library** including keyboard accessibility and aria states.
- Verify responsive breakpoints (desktop, tablet, mobile) in **Playwright** visual/layout checks.

## Common Mistakes to Avoid
- Importing deprecated `@nextui-org/*` or HeroUI v2 props (`isDisabled` vs v3 `isDisabled`/compound APIs—always verify v3 exact API).
- Leaving buttons without accessible labels or missing focus rings.
- Building bespoke CSS when Tailwind v4 utility classes or HeroUI v3 components already handle it.

## Official Documentation
- [HeroUI Documentation](https://www.heroui.com/docs)
- [Tailwind CSS v4 Documentation](https://tailwindcss.com/docs)
