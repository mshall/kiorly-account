-- R9-02/03/04: drill evidence binding columns + durable Keycloak phone OTP state.
-- Additive only.

ALTER TABLE idp_recovery_drill_evidence ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE idp_recovery_drill_evidence ADD COLUMN IF NOT EXISTS transition_from text;
ALTER TABLE idp_recovery_drill_evidence ADD COLUMN IF NOT EXISTS transition_to text;
ALTER TABLE idp_recovery_drill_evidence ADD COLUMN IF NOT EXISTS policy_version text;
ALTER TABLE idp_recovery_drill_evidence ADD COLUMN IF NOT EXISTS auth_method text;

-- Backfill expiry for legacy rows (30d from at) so NOT NULL consumers can rely on it.
UPDATE idp_recovery_drill_evidence
   SET expires_at = at + interval '30 days'
 WHERE expires_at IS NULL;

CREATE INDEX IF NOT EXISTS idp_recovery_drill_evidence_binding
  ON idp_recovery_drill_evidence (environment, market, population, provider_mode, config_digest);

CREATE TABLE IF NOT EXISTS keycloak_phone_otp_challenges (
  id text PRIMARY KEY,
  phone text NOT NULL,
  salt text NOT NULL,
  hash text NOT NULL,
  locale text NOT NULL,
  realm text NOT NULL,
  ip text NOT NULL,
  attempts int NOT NULL DEFAULT 0,
  locked boolean NOT NULL DEFAULT false,
  expires_at timestamptz NOT NULL,
  verified_at timestamptz,
  consumed_at timestamptz,
  completion_consumed_at timestamptz,
  last_sent_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL,
  purpose text NOT NULL
);
CREATE INDEX IF NOT EXISTS keycloak_phone_otp_challenges_phone
  ON keycloak_phone_otp_challenges (phone, created_at DESC);

CREATE TABLE IF NOT EXISTS keycloak_phone_otp_sends (
  id bigserial PRIMARY KEY,
  phone text NOT NULL,
  ip text NOT NULL,
  at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS keycloak_phone_otp_sends_phone_at
  ON keycloak_phone_otp_sends (phone, at DESC);
CREATE INDEX IF NOT EXISTS keycloak_phone_otp_sends_ip_at
  ON keycloak_phone_otp_sends (ip, at DESC);

CREATE TABLE IF NOT EXISTS keycloak_phone_otp_lockouts (
  phone text PRIMARY KEY,
  until_at timestamptz NOT NULL
);
