-- Phase 2 Extension: Persistent 7-Step Onboarding Statuses & Email Migration Jobs

ALTER TABLE organization_onboarding_progress
    ADD COLUMN IF NOT EXISTS step_statuses JSONB NOT NULL DEFAULT '{
        "HOSTING": "NOT_STARTED",
        "SETUP_USERS": "NOT_STARTED",
        "SETUP_GROUPS": "NOT_STARTED",
        "DNS_MAPPING": "NOT_STARTED",
        "EMAIL_MIGRATION": "NOT_STARTED",
        "EMAIL_ACCESS": "NOT_STARTED",
        "YOU_ARE_ALL_SET": "BLOCKED"
    }'::jsonb;

CREATE TABLE IF NOT EXISTS migration_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('imap', 'google_workspace', 'gmail', 'microsoft_365', 'outlook')),
    source_host TEXT NOT NULL DEFAULT '',
    source_port INTEGER NOT NULL DEFAULT 993,
    source_email TEXT NOT NULL DEFAULT '',
    encrypted_credentials TEXT NOT NULL DEFAULT '',
    destination_domain_id UUID REFERENCES domains(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'paused', 'canceled')),
    total_items INTEGER NOT NULL DEFAULT 0,
    migrated_items INTEGER NOT NULL DEFAULT 0,
    failed_items INTEGER NOT NULL DEFAULT 0,
    skipped_items INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    created_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ix_migration_jobs_org ON migration_jobs (organization_id, created_at DESC);
