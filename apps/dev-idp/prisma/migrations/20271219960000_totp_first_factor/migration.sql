-- TOTP as a first factor (alternative factors, 19 Dec 2026). Additive only: nothing is dropped or rewritten; every existing credential stays NOT enabled for sign-in.
ALTER TABLE totp_credentials ADD COLUMN IF NOT EXISTS first_factor_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE totp_credentials ADD COLUMN IF NOT EXISTS first_factor_enabled_at timestamptz;
CREATE TABLE IF NOT EXISTS totp_first_attempts (key text NOT NULL, kind text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS totp_first_attempts_key ON totp_first_attempts (key, kind, at);
