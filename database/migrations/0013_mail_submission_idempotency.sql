-- Idempotent transactional email queue submission

ALTER TABLE email_messages
    ADD COLUMN IF NOT EXISTS idempotency_key UUID;

CREATE UNIQUE INDEX IF NOT EXISTS ux_email_messages_idempotency
    ON email_messages (mailbox_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
