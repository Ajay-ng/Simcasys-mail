-- Add message pinning and mail tags support

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS ix_email_messages_pinned
    ON email_messages (organization_id, mailbox_id, folder_id, created_at DESC)
    WHERE deleted_at IS NULL AND is_pinned = TRUE;

CREATE TABLE IF NOT EXISTS mail_tags (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    mailbox_id UUID NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#2563eb',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (mailbox_id, name)
);

CREATE TABLE IF NOT EXISTS email_message_tags (
    message_id UUID NOT NULL REFERENCES email_messages(id) ON DELETE CASCADE,
    tag_id UUID NOT NULL REFERENCES mail_tags(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (message_id, tag_id)
);
