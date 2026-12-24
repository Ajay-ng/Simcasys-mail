# Simca Mail — Naming Conventions

> **Last Updated**: 2026-12-18

## 1. Mandatory Core Terms

Use these exact names consistently across the entire project:
- `backend` — backend application (`apps/backend`, `simca-backend`) and server-side functionality.
- `user` — Employee Workspace panel (`/user`, `panels/user/`, `/api/v1/user/*`).
- `admin` — Super Admin panel (`/admin`, `panels/admin/`, `/api/v1/admin/*`).
- `organization-admin` — Organization Admin panel (`/organization-admin`, `panels/organization-admin/`, `/api/v1/organization-admin/*`).

| Panel | Frontend Route | Frontend Panel Folder | API Prefix |
| :--- | :--- | :--- | :--- |
| **Super Admin** | `/admin` | `apps/frontend/src/panels/admin/` | `/api/v1/admin/*` |
| **Organization Admin** | `/organization-admin` | `apps/frontend/src/panels/organization-admin/` | `/api/v1/organization-admin/*` |
| **Employee Workspace** | `/user` | `apps/frontend/src/panels/user/` | `/api/v1/user/*` |

*API prefixes are organizational conventions, not security boundaries—every endpoint enforces authentication, RBAC, and tenant isolation on the backend.*

## 2. Frontend Naming (Next.js / TypeScript)

| Item | Convention | Example |
| :--- | :--- | :--- |
| React components | `PascalCase` | `EmployeeList.tsx`, `TopNav.tsx` |
| Hooks | `camelCase` with `use` prefix | `useEmployees.ts` |
| Services | `kebab-case` | `employee-service.ts` |
| Types | `kebab-case` | `employee.types.ts` |
| Schemas | `kebab-case` | `employee.schema.ts` |
| Tests | descriptive `kebab-case` | `employee-list.test.tsx`, `TopNav.test.tsx` |
| Folders | `kebab-case` | `organization-admin/`, `employee-management/` |

## 3. Backend Naming (Rust)

| Item | Convention | Example |
| :--- | :--- | :--- |
| Modules | `snake_case` | `employee_service.rs` |
| Handlers | `*_handler.rs` / `snake_case` | `employee_handler.rs` |
| Services | `*_service.rs` | `employee_service.rs` |
| Repositories | `*_repository.rs` / `*_repo.rs` | `employee_repository.rs` |
| Models / DTOs | `*_model.rs`, `*_dto.rs` | `employee_model.rs`, `employee_dto.rs` |
| Structs, Enums, Traits | `PascalCase` | `EmployeeService`, `MailboxStatus`, `MailRepository` |
| Constants | `SCREAMING_SNAKE_CASE` | `MAX_RETRY_COUNT` |

## 4. Database Naming (PostgreSQL + SQLx)

- **Tables**: `snake_case`, plural (`users`, `organizations`, `organization_memberships`, `employees`, `mailboxes`, `mailbox_aliases`, `email_messages`, `calendar_events`, `subscription_plans`, `audit_logs`).
- **Columns**: `snake_case`, explicit (`organization_id`, `employee_id`, `mailbox_id`, `created_at`, `updated_at`, `deleted_at`).
- **Indexes**: `ux_<table>_<columns>` (unique), `ix_<table>_<columns>` (non-unique).
