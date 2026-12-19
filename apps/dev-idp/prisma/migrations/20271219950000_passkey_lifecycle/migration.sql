-- Passkey lifecycle (alternative factors, 19 Dec 2026). Additive only: nothing is dropped or rewritten, existing rows stay 'active'.
ALTER TABLE passkeys ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active';
ALTER TABLE passkeys ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
ALTER TABLE passkeys ADD COLUMN IF NOT EXISTS revoked_reason text;
ALTER TABLE passkeys ADD COLUMN IF NOT EXISTS last_used_at timestamptz;
CREATE TABLE IF NOT EXISTS passkey_attempts (key text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS passkey_attempts_key ON passkey_attempts (key, at);
