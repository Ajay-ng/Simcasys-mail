-- Store full DNS TXT verification value so organization admins can view and copy the complete record across sessions
ALTER TABLE domains
    ADD COLUMN IF NOT EXISTS txt_verification_value TEXT;
