-- Phase 3 Performance: Justified partial and composite indexes for fast inbox, unread counts, starred views, and threads

CREATE INDEX IF NOT EXISTS ix_email_messages_unread_folder
    ON email_messages (organization_id, mailbox_id, folder_id)
    WHERE deleted_at IS NULL AND is_read = FALSE;

CREATE INDEX IF NOT EXISTS ix_email_messages_starred
    ON email_messages (organization_id, mailbox_id, created_at DESC)
    WHERE deleted_at IS NULL AND is_starred = TRUE;

CREATE INDEX IF NOT EXISTS ix_email_messages_thread
    ON email_messages (organization_id, mailbox_id, thread_id, created_at ASC)
    WHERE deleted_at IS NULL;
