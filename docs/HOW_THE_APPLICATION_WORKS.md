# How Simca Mail Works (Developer & Owner Guide)

> **Last Updated**: 2026-12-19

This guide explains how **Simca Mail** works end-to-end with visual flowcharts for every creation and verification workflow, and shows which files to touch when you want to change something.

---

## 1. The Big Picture (3 Separate Apps + Shared Data)

```text
  Public & Customer Browser (:3000)         Private Super Admin Browser (:3001)
  apps/frontend (Next.js)                   apps/super-admin (Next.js)
         │                                          │
         └──────────────────┬───────────────────────┘
                            │ HTTPS / JSON + HttpOnly Cookie
                            ▼
                 apps/backend (Rust / Axum :8081)
                   │                        │
                   ▼                        ▼
       Neon PostgreSQL (SQLx)          Redis 7 (:6379)
      (Source of truth & audit)   (Cache, rate limits, SSE)
```

| App / Service | Folder | Purpose | Default Port |
| :--- | :--- | :--- | :---: |
| **Public & Customer App** | `apps/frontend/` | Marketing website & same-page registration (`/`), Help (`/help`), Migration (`/migration`), Unified Login (`/login`), SIMCA MAIL Workspace (`/mail`, `/user`), Organization Admin (`/admin`, `/organization-admin`), 7-Step Setup (`/organization-admin/setup`, `/admin/setup`) | `3000` *(auto-picks next free port)* |
| **Private Super Admin** | `apps/super-admin/` | Completely separate app for platform owners & operators: Monitoring Overview, Organizations, Plans & Storage, Custom Monitoring Roles, Audit Logs | `3001` *(auto-picks next free port)* |
| **Backend API** | `apps/backend/` | Rust/Axum server enforcing auth, RBAC, tenant isolation, plans, and quotas | `8081` |
| **Background Worker** | `apps/worker/` | Async Tokio worker connected to Neon PostgreSQL for background tasks | — |
| **PostgreSQL + SQLx Migrations** | `database/migrations/` | Authoritative database tables (`0001`–`0005`) applied via `cargo run -p simca-backend --bin migrate` | Neon SSL |
| **Redis** | Local binary | Caches public plans (`simca:v1:plans:public`) and enforces login rate limits | `6379` |

---

## 2. Visual Application & Creation Flowcharts

### A. Organization Registration & Unified Login Routing

```mermaid
flowchart TD
    A["User visits / or /register"] --> B["Selects Business Email or Personal Email"]
    B --> C["Submits registration form"]
    C --> D["Backend hashes password with Argon2id"]
    D --> E["Creates user, organization & owner membership in PostgreSQL"]
    E --> F["Issues HttpOnly simca_session + simca_refresh cookies"]
    F --> G["Redirects to Organization Admin Setup"]

    H["Returning user signs in at /login"] --> I["Backend checks Redis rate limit & Argon2id password"]
    I --> J{"Account active?"}
    J -- "No (pending/suspended)" --> K["Show clear account status message"]
    J -- "Yes" --> L["Backend resolves memberships, roles & mailboxes"]
    L --> M{"Authorized role & setup state?"}
    M -- "Owner / Admin (setup incomplete)" --> N["Route to /organization-admin/setup"]
    M -- "Owner / Admin (setup complete)" --> O["Route to /admin"]
    M -- "Employee only" --> P["Route to /mail"]
```

---

### B. Domain Addition & TXT Ownership Verification (`HOSTING`)

```mermaid
flowchart TD
    A["User enters domain"] --> B["Backend generates token"]
    B --> C["Save token in database"]
    C --> D["Show DNS TXT instructions"]
    D --> E["User adds TXT record"]
    E --> F["User clicks Verify"]
    F --> G["Backend queries public DNS"]
    G --> H{"Token matches?"}
    H -- "Yes" --> I["Mark domain VERIFIED"]
    H -- "No" --> J["Keep domain PENDING"]
    J --> E
```

---

### C. Employee Creation, Activation & Mailbox Provisioning

```mermaid
flowchart TD
    A["Admin opens Setup Users or /admin"] --> B{"Domain ownership verified?"}
    B -- "No" --> C["Block mailbox creation until TXT verified"]
    B -- "Yes" --> D["Admin submits employee details or CSV"]
    D --> E["Backend checks plan seat & storage quotas"]
    E --> F["Creates user, membership & single-use activation token hash"]
    F --> G["Shows Email Address & Activation Link with Copy buttons"]
    G --> H["Employee opens /activate?token=... & sets password"]
    H --> I["Account status becomes active"]
    I --> J["Admin or onboarding provisions 1 personal mailbox"]
    J --> K["Employee logs in at /login -> opens /mail"]
```

---

### D. DNS Mapping (`MX`, `SPF`, `DKIM`, `DMARC`) & Mail Readiness

```mermaid
flowchart TD
    A["Admin opens DNS Mapping step"] --> B["Backend shows MX, SPF, DKIM, DMARC records"]
    B --> C["Admin copies Host & Value for each record"]
    C --> D["Admin adds records at DNS provider"]
    D --> E["Admin clicks Verify all records"]
    E --> F["Backend queries MX, TXT (SPF/DKIM/DMARC)"]
    F --> G{"All required records ready?"}
    G -- "Yes" --> H["Mark mail_enabled = true"]
    G -- "No" --> I["Show pending records & retry"]
    I --> D
```

---

### E. Dual-Panel Switching & Shared Session (`/mail` <-> `/admin`)

```mermaid
flowchart TD
    A["Authenticated User (Single Session)"] --> B{"Backend authorized_panels?"}
    B -- "mail_workspace = true, org_admin = false" --> C["/mail Workspace only"]
    B -- "mail_workspace = true, org_admin = true" --> D["Can switch between /mail and /admin"]
    D --> E["Click Organization Admin in /mail -> /admin"]
    D --> F["Click Open SIMCA MAIL in /admin -> /mail"]
    C --> G["Click Sign Out -> revokes shared session in PostgreSQL"]
    D --> G
```

---

## 3. How Key Platform Systems Work

### A. Multi-Organization Switching
- A single user identity (`users`) can belong to multiple organizations (`organization_memberships`).
- Selecting another organization in the top bar calls `POST /api/v1/auth/switch-organization`.
- The backend verifies the user actually has an active membership in that organization before updating `sessions.active_organization_id` and recomputing `authorized_panels` and `mailboxes`.

### B. Centralized Dynamic Pricing & Storage (Live Sync)
1. **Single Source of Truth**: All plans, prices, mailbox limits, and storage quotas live in PostgreSQL (`subscription_plans`), **not** hardcoded in React.
2. **When Super Admin edits a plan** in `apps/super-admin` (`SuperAdminPlanManager.tsx`):
   - `apps/backend` updates PostgreSQL and increments the plan `version`.
   - Active/trialing organizations on that plan receive the updated storage quota automatically.
   - Redis cache (`simca:v1:plans:public`) is cleared, and an SSE event (`plan_updated`) is broadcast on `/api/v1/public/plans/events`.

### C. Super Admin Custom Monitoring Roles
1. A Platform Owner signs into `apps/super-admin` (`/login`).
2. In **Custom Roles & Access** (`SuperAdminRoleManager.tsx`), they can create a custom role and check only the permissions that role needs (`mail_delivery_monitor`, `domains_monitor`, `mailboxes_monitor`, `audit_logs_view`, etc.).
3. They assign that role to any registered user by email (`platform_admin_assignments`).

---

## 4. "If I Change Something, What Do I Update?" (Quick Cheat-Sheet)

| What You Want to Change | File(s) to Edit | What Happens / Extra Step Needed |
| :--- | :--- | :--- |
| **Plan prices, storage limits, or mailbox caps** | Edit directly in **Super Admin UI** (`http://localhost:3001` → *Plans & Storage*) | Saves to PostgreSQL, clears Redis, and updates `/` and `/admin` automatically. |
| **Public website & same-page registration** | `apps/frontend/src/app/page.tsx`, `components/auth/RegistrationCard.tsx` | Next.js Fast Refresh updates immediately. |
| **Customer login, `/mail`, `/admin`, or 7-step setup** | `apps/frontend/src/app/(auth)/login/page.tsx`, `panels/user/MailWorkspace.tsx`, `app/organization-admin/page.tsx`, `panels/organization-admin/OnboardingWizard.tsx` | Next.js Fast Refresh updates immediately. |
| **API endpoints, auth, or business rules** | `apps/backend/src/routes/*.rs`, `crates/domain/src/*.rs`, `crates/infrastructure/src/repositories/*.rs` | Restart `simca-backend` (`./scripts/start-backend.sh`). |
| **Database tables or columns** | Add a **new** numbered file in `database/migrations/0006_...sql` | Run `cargo run -p simca-backend --bin migrate`. Never edit old migrations already applied. |

---

## 5. Quick Commands

- **Apply SQLx migrations**: `cargo run -p simca-backend --bin migrate`
- **Seed Super Admin**: `cargo run -p simca-backend --bin seed_super_admin` (`superadmin@simcamail.local` / `SimcaAdmin!2026`)
- **Start Backend**: `./scripts/start-backend.sh`
- **Start Customer Frontend**: `./scripts/start-frontend.sh`
- **Start Super Admin**: `./scripts/start-super-admin.sh`
- **Run all tests**:
  - Backend: `cargo test --workspace`
  - Frontend: `cd apps/frontend && npm test && npm run typecheck`
  - Super Admin: `cd apps/super-admin && npm test && npm run typecheck`
