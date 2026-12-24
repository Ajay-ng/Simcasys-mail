-- Phase 2: Organization Onboarding, Custom Domains, DNS Readiness, Employees, Mailboxes, Aliases, Groups & IMAP/SMTP App Credentials

-- 1. Organization Onboarding State Machine
CREATE TABLE organization_onboarding_progress (
    organization_id UUID PRIMARY KEY REFERENCES organizations(id) ON DELETE CASCADE,
    current_state TEXT NOT NULL DEFAULT 'NOT_STARTED' CHECK (
        current_state IN (
            'NOT_STARTED',
            'DOMAIN_ADDED',
            'DOMAIN_VERIFIED',
            'HOSTING_CONFIGURED',
            'USERS_SETUP',
            'GROUPS_SETUP',
            'DNS_READY',
            'PROVISIONING_ENABLED',
            'MIGRATION_PENDING',
            'MIGRATION_COMPLETED',
            'EMAIL_ACCESS_READY',
            'COMPLETED'
        )
    ),
    hosting_configured BOOLEAN NOT NULL DEFAULT FALSE,
    users_step_completed BOOLEAN NOT NULL DEFAULT FALSE,
    groups_step_completed BOOLEAN NOT NULL DEFAULT FALSE,
    migration_skipped BOOLEAN NOT NULL DEFAULT FALSE,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Custom Domains & DNS Readiness (No temporary Simca subdomains)
CREATE TABLE domains (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    domain_name TEXT NOT NULL,
    is_primary BOOLEAN NOT NULL DEFAULT FALSE,
    txt_token_hash TEXT NOT NULL,
    txt_token_hint TEXT NOT NULL DEFAULT '',
    txt_host TEXT NOT NULL,
    ownership_verified_at TIMESTAMPTZ,
    verification_attempts INTEGER NOT NULL DEFAULT 0,
    token_expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'),
    mx_ready BOOLEAN NOT NULL DEFAULT FALSE,
    spf_ready BOOLEAN NOT NULL DEFAULT FALSE,
    dkim_ready BOOLEAN NOT NULL DEFAULT FALSE,
    dmarc_ready BOOLEAN NOT NULL DEFAULT FALSE,
    mail_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    dns_status_details JSONB NOT NULL DEFAULT '{}'::jsonb,
    last_dns_check_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    UNIQUE (organization_id, id)
);

CREATE UNIQUE INDEX ux_domains_name_active ON domains (LOWER(domain_name)) WHERE deleted_at IS NULL;
CREATE INDEX ix_domains_org ON domains (organization_id, status);

-- 3. DKIM Keypairs (Private key stored encrypted at rest)
CREATE TABLE dkim_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    domain_id UUID NOT NULL,
    selector TEXT NOT NULL DEFAULT 'simca',
    public_key_txt TEXT NOT NULL,
    encrypted_private_key TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    rotated_at TIMESTAMPTZ,
    FOREIGN KEY (organization_id, domain_id)
        REFERENCES domains(organization_id, id) ON DELETE CASCADE
);

CREATE INDEX ix_dkim_keys_domain ON dkim_keys (organization_id, domain_id, is_active);

-- 4. Mailboxes (Personal: 1 per employee membership; Shared: organizational mailboxes)
CREATE TABLE mailboxes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL,
    membership_id UUID,
    mailbox_type TEXT NOT NULL CHECK (mailbox_type IN ('personal', 'shared')),
    local_part TEXT NOT NULL,
    email_address TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    storage_used_bytes BIGINT NOT NULL DEFAULT 0 CHECK (storage_used_bytes >= 0),
    storage_limit_bytes BIGINT CHECK (storage_limit_bytes IS NULL OR storage_limit_bytes >= 0),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, domain_id)
        REFERENCES domains(organization_id, id) ON DELETE RESTRICT,
    FOREIGN KEY (organization_id, membership_id)
        REFERENCES organization_memberships(organization_id, id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX ux_mailboxes_address_active ON mailboxes (LOWER(email_address)) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX ux_mailboxes_one_personal_per_member
    ON mailboxes (organization_id, membership_id)
    WHERE mailbox_type = 'personal' AND membership_id IS NOT NULL AND deleted_at IS NULL;
CREATE INDEX ix_mailboxes_org ON mailboxes (organization_id, mailbox_type, status);

-- 5. Separate Revocable IMAP/SMTP Application Credentials (Never reuse portal passwords)
CREATE TABLE imap_app_passwords (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    mailbox_id UUID NOT NULL,
    label TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, mailbox_id)
        REFERENCES mailboxes(organization_id, id) ON DELETE CASCADE
);

-- 6. Mailbox Aliases (Route to existing mailbox; limited by plan)
CREATE TABLE mailbox_aliases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    domain_id UUID NOT NULL,
    target_mailbox_id UUID NOT NULL,
    local_part TEXT NOT NULL,
    alias_address TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (organization_id, domain_id)
        REFERENCES domains(organization_id, id) ON DELETE CASCADE,
    FOREIGN KEY (organization_id, target_mailbox_id)
        REFERENCES mailboxes(organization_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX ux_mailbox_aliases_address ON mailbox_aliases (LOWER(alias_address));
CREATE INDEX ix_mailbox_aliases_org ON mailbox_aliases (organization_id, target_mailbox_id);

-- 7. Internal Distribution Groups
CREATE TABLE distribution_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    domain_id UUID NOT NULL,
    local_part TEXT NOT NULL,
    group_address TEXT NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    delivery_policy TEXT NOT NULL DEFAULT 'internal_only' CHECK (delivery_policy IN ('internal_only', 'anyone')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (organization_id, id),
    FOREIGN KEY (organization_id, domain_id)
        REFERENCES domains(organization_id, id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX ux_distribution_groups_address ON distribution_groups (LOWER(group_address));

CREATE TABLE distribution_group_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL,
    group_id UUID NOT NULL,
    membership_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (group_id, membership_id),
    FOREIGN KEY (organization_id, group_id)
        REFERENCES distribution_groups(organization_id, id) ON DELETE CASCADE,
    FOREIGN KEY (organization_id, membership_id)
        REFERENCES organization_memberships(organization_id, id) ON DELETE CASCADE
);
