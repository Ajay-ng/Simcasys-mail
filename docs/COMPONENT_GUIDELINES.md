# Simca Mail — Component & Design System Guidelines

> **Last Updated**: 2026-12-18

## 1. Design System Foundation

All three panels (**Super Admin**, **Organization Admin**, **Employee Workspace**) share a single **Simca Mail Design System** built on **HeroUI v3** and **Tailwind CSS v4** (`@import "tailwindcss";` + `@theme` tokens).

- Never create separate design systems per panel.
- Never use deprecated HeroUI v1/v2 or `@nextui-org/*` APIs.
- Avoid decorative clutter, excessive gradients, or oversized cards; prioritize clarity, density control, and fast keyboard workflows.
- Support both light and dark themes and responsive desktop, laptop, tablet, and mobile viewports.

## 2. Shared vs. Feature vs. Panel Components

| Layer | Location | Rule |
| :--- | :--- | :--- |
| **Shared UI Primitives** | `apps/web/src/components/{ui,layout,navigation,forms,data-display,feedback}/` | Must be **panel-agnostic** and **domain-agnostic**. Driven strictly by props/slots/renderers (e.g., `DataTable`, `SearchInput`, `FilterPanel`, `Pagination`, `PageHeader`, `Breadcrumbs`, `Modal`, `ConfirmationDialog`, `Drawer`, `Tabs`, `FormField`, `StatusBadge`, `EmptyState`, `LoadingState`, `ErrorState`, `PermissionGuard`). |
| **Feature Components** | `apps/web/src/features/<domain>/components/` | Encapsulate a single domain capability (e.g., `EmployeeList`, `DomainDnsWizard`, `MailComposer`) with its hooks, schemas, and types. |
| **Panel Compositions** | `apps/web/src/panels/<panel>/` | Assemble panel-specific layouts, navigation rails, dashboards, and permission guards. Never import one panel's components into another panel. |

## 3. Component Prop & State Standards

- **Required States**: Every data-fetching component or page must explicitly handle **loading**, **empty**, **error** (with retry), and **success** states.
- **Form Validation**: Use Zod schemas matching backend DTO rules; display field-level errors and accessible `aria-invalid` / `aria-describedby` attributes.
- **Accessibility**:
  - Semantic HTML (`<main>`, `<nav>`, `<header>`, `<button>`, `<table>`).
  - `aria-label` on all icon-only buttons.
  - Full keyboard navigation (Tab, Escape for modals/drawers, arrow keys for menus/lists).
  - `role="status"` for loading indicators and `role="alert"` for error banners.

## 4. Reusability & Anti-Duplication Rule

Before creating a new component, inspect `apps/web/src/components/` and `apps/web/src/features/`. Extend an existing shared primitive via props/composition rather than duplicating markup or state logic.
