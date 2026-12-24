# SIMCA MAIL — Complete Application Setup & Usage Guide

This guide explains how to set up, run, test, and use every part of **SIMCA MAIL**:
1. Database & Environment Setup (Neon PostgreSQL + Redis)
2. Backend API (`simca-backend`), Background Worker (`simca-worker`), Customer Frontend (`apps/frontend`), and Super Admin (`apps/super-admin`)
3. Customer Registration, Unified Sign In, 7-Step Email Setup Wizard, Organization Admin (`/admin`), and SIMCA MAIL Workspace (`/mail`)

---

## 1. Prerequisites

- **Rust** (`cargo`, `rustc`)
- **Node.js & npm**
- **PostgreSQL** (Neon PostgreSQL configured via `.env`, or local PostgreSQL)
- **Redis** running on `localhost:6379` (auto-started by `scripts/start-backend.sh` if installed locally)

---

## 2. Environment Configuration (`.env`)

Copy [`.env.example`](file:///Users/apple/Desktop/COM/Simca-Mail/.env.example) to `.env` in the repository root and set your values (never commit `.env` or expose credentials):

```env
DATABASE_URL="postgresql://USER:PASSWORD@HOST/neondb?sslmode=require"
DIRECT_URL="postgresql://USER:PASSWORD@HOST-pooler/neondb?sslmode=require"
REDIS_URL=redis://localhost:6379
API_BIND_ADDR=0.0.0.0:8080
CORS_ALLOWED_ORIGIN=http://localhost:3000
COOKIE_SECURE=false
SESSION_TTL_HOURS=24
REFRESH_TTL_DAYS=14
APP_ENCRYPTION_KEY_HEX=0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef
NEXT_PUBLIC_API_BASE_URL=http://localhost:8081/api/v1
```

> **Note:** On macOS, if port `8080` is already in use, `simca-backend` automatically falls back to `8081`–`8099`, and [`scripts/start-backend.sh`](file:///Users/apple/Desktop/COM/Simca-Mail/scripts/start-backend.sh) defaults `API_BIND_ADDR` to `0.0.0.0:8081`.

---

## 3. Database Setup & SQLx Migrations

All schema migrations live in [`database/migrations/`](file:///Users/apple/Desktop/COM/Simca-Mail/database/migrations):
- `0001_identity_and_multi_tenancy.sql` — Users, MFA, organizations, memberships, roles, sessions, password resets, activations, audit logs
- `0002_plans_storage_and_super_admin_roles.sql` — Platform roles, admin assignments, subscription plans, organization subscriptions
- `0003_onboarding_domains_mailboxes.sql` — Domains, DKIM keys, mailboxes, aliases, distribution groups, IMAP app passwords
- `0004_onboarding_steps_and_migration_jobs.sql` — 7-step onboarding progress & migration jobs
- `0005_user_phone_number.sql` — `phone_number` column on `users`

### Apply migrations
```bash
cargo run -p simca-backend --bin migrate
```

### Seed the Super Admin user (optional, for Super Admin Panel)
```bash
cargo run -p simca-backend --bin seed_super_admin
```
Default seeded Super Admin email: `superadmin@simcamail.local` (override with `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME`).

---

## 4. Running Each Application Locally

Open separate terminals for each service from the repository root:

### A. Backend API (`http://localhost:8081`)
```bash
./scripts/start-backend.sh
```
Verify health:
- `GET http://localhost:8081/healthz` → `{"status":"ok"}`
- `GET http://localhost:8081/readyz` → `{"postgres":true,"redis":true,"status":"ready"}`

### B. Background Worker
```bash
cargo run -p simca-worker
```

### C. Customer Frontend (`http://localhost:3000`)
```bash
./scripts/start-frontend.sh
```

### D. Private Super Admin Panel (`http://localhost:3001`)
```bash
./scripts/start-super-admin.sh
```
*(Both Next.js apps automatically pick the next available port if `3000` or `3001` is already occupied via [`scripts/dev-next.mjs`](file:///Users/apple/Desktop/COM/Simca-Mail/scripts/dev-next.mjs).)*

---

## 5. How Every Panel & Workflow Works

### 1. Public Website & Same-Page Registration (`http://localhost:3000/`)
- Visitors can register directly on the landing page (`#get-started`) or at `http://localhost:3000/register`.
- Choose **Business Email** (`Name *`, `Email *`, `Password *`, `Phone Number *`) or **Personal Email** (`Username * @simcamail.com`, `Password *`, `First Name *`, `Last Name *`, `Phone Number *`).
- Submitting creates the user, organization, owner membership, and authenticated session, then redirects to the Organization Admin setup flow.

### 2. Unified Login (`http://localhost:3000/login`)
- One shared login page for **Organization Owners**, **Organization Admins**, and **Employees**.
- The backend (`POST /api/v1/auth/login` and `GET /api/v1/auth/me`) determines `authorized_panels`, `onboarding_completed`, and `default_route`:
  - **Owner / Org Admin (incomplete setup)** → `/organization-admin/setup`
  - **Owner / Org Admin (setup complete)** → `/admin`
  - **Employee** → `/mail`

### 3. 7-Step Organization Email Setup Wizard (`/organization-admin/setup` or `/admin/setup`)

#### Step 1 — Hosting (Add Domain & Verify Ownership)
1. Enter your existing domain name (for example, `company.com`), organization name, and optional industry type, then click **Add now**.
2. In the **Domain Verification** card:
   - Click **Copy** next to **TXT Name / Host** (`_simca-verify.company.com`).
   - Click **Copy** next to **TXT Value / Content** (`simca-verify=...`).
3. Sign in to your domain DNS provider (Cloudflare, GoDaddy, Namecheap, Route53, etc.) and add the **TXT** record.
4. Return to SIMCA MAIL and click **Verify TXT Record**.
5. Once verified, you see **"You have now verified your domain ownership"** — click **Proceed to Setup Users**.

#### Step 2 — Setup Users (Create Employee Accounts & Activation Links)
1. Enter **First name**, **Last name**, and **Username** (for example, `john` → `john@company.com`), then click **Add User** (or upload a CSV for bulk creation).
2. In the **User created successfully** card:
   - Click **Copy** next to **Email Address**.
   - Click **Copy** next to **Activation Link** (`/activate?token=...`) and share it securely with the employee.
3. The employee opens the activation link, sets their password, and can then sign in at `/login` to open their `/mail` workspace.

#### Step 3 — Setup Groups (Optional)
1. Create internal team addresses such as `sales@company.com` or `support@company.com`, or click **Skip** if you do not need groups yet.

#### Step 4 — DNS Mapping (`MX`, `SPF`, `DKIM`, `DMARC`)
1. Open the **DNS Mapping** table.
2. For each row (**MX**, **SPF (TXT)**, **DKIM (TXT)**, **DMARC (TXT)**), use the **Copy** buttons on **Host** and **Value** (and enter Priority `10` for MX) in your DNS provider's settings.
3. Click **Verify all records**. When all checks pass, you will see **"All the records have been verified successfully"** and can click **Proceed to Email Migration →**.

#### Step 5 — Email Migration (Optional)
1. Select your source provider (`Google Workspace`, `Microsoft 365`, or `Other IMAP Provider`), enter the IMAP host, source email, and app password/token, and click **Queue Migration Job** (or click **Skip Migration**).

#### Step 6 — Email Access
1. Use the **Copy** buttons to copy **Incoming IMAP (`host:port`)** and **Outgoing SMTP (`host:port`)**.
2. Optionally enter a client label (e.g., `Outlook`) and click **Generate IMAP/SMTP App Password**, then click **Copy** next to the generated password.

#### Step 7 — You're All Set
1. Click **Mark Setup Complete**.
2. Click **`OPEN SIMCA MAIL`** (`/mail`) to open your webmail, or **`GO TO ADMIN DASHBOARD`** (`/admin`) to manage mailboxes.

### 4. Creating Mail After Setup (`/admin` or `/organization-admin`)
1. Open `/admin` (or click **Go to Admin Console** in the sidebar).
2. In **Create Mail & Mailboxes**:
   - Enter the **username** (e.g., `alice` or `support`).
   - Select **Personal Mailbox** (assigned to an employee) or **Shared Mailbox**.
   - Click **Create Mail** — the mailbox is provisioned on your verified domain and immediately listed below.
3. Click **Open SIMCA MAIL** in the sidebar to switch to `/mail` without signing in again.

### 5. SIMCA MAIL Workspace (`/mail` or `/user`)
- Employee & admin webmail workspace with **Compose**, folders (`Inbox`, `Sent`, `Drafts`, `Outbox`, `Starred`, `Archive`, `Spam`, `Trash`), workspace modules (`Calendar`, `Contacts`, `Tasks`, `Notes`, `Bookmarks`, `Collaboration`, `Settings`), and the **Organization Admin** switcher in the top bar (visible only to authorized admins/owners).

### 6. Private Super Admin Panel (`http://localhost:3001`)
- Separate protected interface for platform administrators (`is_super_admin = true`) to manage organizations, subscription plans, pooled storage quotas, platform roles, and global audit logs.

---

## 6. Running Tests & Quality Checks

### Backend (Rust & PostgreSQL Integration Tests)
```bash
cargo fmt --check
cargo clippy --workspace --all-targets
cargo test --workspace
```

### Customer Frontend
```bash
cd apps/frontend
npm run typecheck
npm test
npm run build
```

### Super Admin Frontend
```bash
cd apps/super-admin
npm run typecheck
npm test
npm run build
```

---

## 7. Production Mail Server Infrastructure Note
- Live SMTP/IMAP delivery and spam/malware scanning require Linux mail daemons (**Postfix**, **Dovecot**, **Rspamd**, **ClamAV**) with public DNS (`MX`, `SPF`, `DKIM`, `DMARC`) and reverse PTR records configured on a dedicated mail host.
