-- Phase 2 Foundation: Centralized Dynamic Plans, Storage, Subscriptions, and Super Admin Custom Roles

-- 1. Super Admin Custom Platform Roles (for granular monitoring & administration)
CREATE TABLE platform_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_system BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Super Admin Role Assignments
CREATE TABLE platform_admin_assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    platform_role_id UUID NOT NULL REFERENCES platform_roles(id) ON DELETE RESTRICT,
    assigned_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Centralized Subscription Plans (Single source of truth for pricing, storage & entitlements)
CREATE TABLE subscription_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    monthly_price_cents BIGINT NOT NULL DEFAULT 0 CHECK (monthly_price_cents >= 0),
    yearly_price_cents BIGINT NOT NULL DEFAULT 0 CHECK (yearly_price_cents >= 0),
    per_user_pricing BOOLEAN NOT NULL DEFAULT TRUE,
    max_mailboxes INTEGER NOT NULL DEFAULT 10 CHECK (max_mailboxes >= 0),
    pooled_storage_bytes BIGINT NOT NULL DEFAULT 107374182400 CHECK (pooled_storage_bytes >= 0),
    per_mailbox_storage_bytes BIGINT CHECK (per_mailbox_storage_bytes IS NULL OR per_mailbox_storage_bytes >= 0),
    max_aliases_per_mailbox INTEGER NOT NULL DEFAULT 5 CHECK (max_aliases_per_mailbox >= 0),
    max_distribution_groups INTEGER NOT NULL DEFAULT 5 CHECK (max_distribution_groups >= 0),
    max_employees INTEGER NOT NULL DEFAULT 10 CHECK (max_employees >= 0),
    migration_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    support_tier TEXT NOT NULL DEFAULT 'standard',
    features JSONB NOT NULL DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_public BOOLEAN NOT NULL DEFAULT TRUE,
    trial_days INTEGER NOT NULL DEFAULT 14 CHECK (trial_days >= 0),
    version BIGINT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Organization Subscriptions (Separates agreed price from catalog version)
CREATE TABLE organization_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
    plan_id UUID NOT NULL REFERENCES subscription_plans(id) ON DELETE RESTRICT,
    agreed_monthly_cents BIGINT NOT NULL DEFAULT 0,
    agreed_yearly_cents BIGINT NOT NULL DEFAULT 0,
    billing_cycle TEXT NOT NULL DEFAULT 'monthly' CHECK (billing_cycle IN ('monthly', 'yearly')),
    status TEXT NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing', 'active', 'past_due', 'restricted', 'suspended', 'canceled')),
    effective_pooled_storage_bytes BIGINT NOT NULL,
    effective_per_mailbox_storage_bytes BIGINT,
    current_period_end TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '14 days'),
    grace_ends_at TIMESTAMPTZ,
    retention_ends_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed default system Platform Owner role
INSERT INTO platform_roles (name, description, permissions, is_system)
VALUES (
    'Platform Owner',
    'Full unrestricted Super Admin access across platform monitoring, plans, roles, and organizations.',
    '[
        "platform_dashboard_view",
        "organizations_manage",
        "domains_monitor",
        "mailboxes_monitor",
        "plans_manage",
        "storage_configure",
        "subscriptions_manage",
        "migrations_monitor",
        "mail_delivery_monitor",
        "infrastructure_monitor",
        "abuse_manage",
        "audit_logs_view",
        "platform_roles_manage"
    ]'::jsonb,
    TRUE
);

-- Seed default configurable plans (Super Admin can edit/deactivate/add via /admin)
INSERT INTO subscription_plans (
    code, name, description, monthly_price_cents, yearly_price_cents, per_user_pricing,
    max_mailboxes, pooled_storage_bytes, per_mailbox_storage_bytes,
    max_aliases_per_mailbox, max_distribution_groups, max_employees,
    migration_enabled, support_tier, features, is_active, is_public, trial_days
)
VALUES
(
    'mail-starter',
    'Mail Starter',
    'Custom-domain business email for small teams getting started.',
    0, 0, TRUE,
    10, 107374182400, 5368709120, -- 100 GB pooled, 5 GB per mailbox
    5, 5, 10,
    FALSE, 'standard',
    '["Custom domain verification", "SPF, DKIM & DMARC readiness", "Webmail & IMAP/SMTP access", "Spam & malware filtering"]'::jsonb,
    TRUE, TRUE, 14
),
(
    'mail-professional',
    'Mail Professional',
    'Expanded storage, email migration, and team collaboration.',
    0, 0, TRUE,
    50, 536870912000, 26843545600, -- 500 GB pooled, 25 GB per mailbox
    15, 20, 50,
    TRUE, 'priority',
    '["Everything in Starter", "Guided email migration", "Calendar, Contacts, Tasks & Notes", "Aliases & internal groups"]'::jsonb,
    TRUE, TRUE, 14
),
(
    'business-workspace',
    'Business Workspace',
    'Complete business email, productivity suite, and pooled storage.',
    0, 0, TRUE,
    250, 1099511627776, 53687091200, -- 1 TB pooled, 50 GB per mailbox
    30, 100, 250,
    TRUE, 'priority',
    '["Everything in Professional", "1 TB pooled organization storage", "Custom organization roles", "Full audit logs & compliance controls"]'::jsonb,
    TRUE, TRUE, 14
),
(
    'business-enterprise',
    'Business Enterprise',
    'Tailored capacity, custom governance, and dedicated onboarding.',
    0, 0, TRUE,
    1000, 5497558138880, 107374182400, -- 5 TB pooled, 100 GB per mailbox
    50, 500, 1000,
    TRUE, 'dedicated',
    '["Everything in Business Workspace", "Custom storage & mailbox limits", "Dedicated onboarding support", "Advanced audit & retention controls"]'::jsonb,
    TRUE, TRUE, 30
);
