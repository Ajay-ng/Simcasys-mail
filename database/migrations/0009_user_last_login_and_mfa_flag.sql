-- Add last_login_at and mfa_enabled columns to users for Admin Console visibility and TFA status tracking

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE users u
SET last_login_at = COALESCE(
    u.last_login_at,
    (SELECT MAX(s.created_at) FROM sessions s WHERE s.user_id = u.id)
);

UPDATE users u
SET mfa_enabled = TRUE
FROM mfa_secrets ms
WHERE ms.user_id = u.id
  AND ms.enabled_at IS NOT NULL;
