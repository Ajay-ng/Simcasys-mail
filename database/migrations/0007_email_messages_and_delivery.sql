-- Phase 3+: Email Folders, Messages, Attachments, and Delivery Logs

CREATE TABLE mail_folders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    mailbox_id UUID NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    slug TEXT NOT NULL,
    folder_type TEXT NOT NULL DEFAULT 'system' CHECK (folder_type IN ('system', 'custom')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (mailbox_id, slug)
);

CREATE INDEX ix_mail_folders_mailbox ON mail_folders (organization_id, mailbox_id);

CREATE TABLE email_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    mailbox_id UUID NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    folder_id UUID NOT NULL REFERENCES mail_folders(id) ON DELETE CASCADE,
    message_id_header TEXT NOT NULL,
    in_reply_to TEXT,
    thread_id UUID NOT NULL DEFAULT gen_random_uuid(),
    direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    sender_address TEXT NOT NULL,
    sender_name TEXT NOT NULL DEFAULT '',
    to_recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
    cc_recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
    bcc_recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
    subject TEXT NOT NULL DEFAULT '',
    body_html TEXT NOT NULL DEFAULT '',
    body_text TEXT NOT NULL DEFAULT '',
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    is_starred BOOLEAN NOT NULL DEFAULT FALSE,
    is_important BOOLEAN NOT NULL DEFAULT FALSE,
    delivery_status TEXT NOT NULL DEFAULT 'draft' CHECK (
        delivery_status IN ('draft', 'queued', 'sending', 'sent', 'delivered', 'failed', 'bounced')
    ),
    smtp_code INTEGER,
    smtp_response TEXT NOT NULL DEFAULT '',
    retry_count INTEGER NOT NULL DEFAULT 0,
    next_retry_at TIMESTAMPTZ,
    sent_at TIMESTAMPTZ,
    received_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at TIMESTAMPTZ,
    UNIQUE (mailbox_id, message_id_header)
);

CREATE INDEX ix_email_messages_folder_list
    ON email_messages (organization_id, mailbox_id, folder_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX ix_email_messages_retry_queue
    ON email_messages (delivery_status, next_retry_at)
    WHERE deleted_at IS NULL AND delivery_status IN ('queued', 'failed');

CREATE TABLE email_attachments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    mailbox_id UUID NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    message_id UUID REFERENCES email_messages(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    content_type TEXT NOT NULL,
    size_bytes BIGINT NOT NULL CHECK (size_bytes >= 0 AND size_bytes <= 26214400),
    storage_key TEXT NOT NULL,
    sha256_hex TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_email_attachments_message ON email_attachments (organization_id, mailbox_id, message_id);

CREATE TABLE email_delivery_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    mailbox_id UUID NOT NULL REFERENCES mailboxes(id) ON DELETE CASCADE,
    message_id UUID REFERENCES email_messages(id) ON DELETE SET NULL,
    direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
    status TEXT NOT NULL CHECK (
        status IN ('queued', 'sending', 'sent', 'delivered', 'failed', 'bounced', 'received')
    ),
    smtp_code INTEGER,
    detail TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX ix_email_delivery_logs_org ON email_delivery_logs (organization_id, created_at DESC);
