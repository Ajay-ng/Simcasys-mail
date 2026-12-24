-- Add optional phone_number column to users for organization owner registration
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS phone_number TEXT;
