-- FINAL-R9-01: coexistence token / session / subject denylist (additive).
-- Cognito remains default; Keycloak cutover OFF. No real credentials.

CREATE TABLE IF NOT EXISTS idp_coexistence_revocations (
  id text PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('jti', 'sid', 'subject', 'issuer_subject')),
  issuer text,
  provider text CHECK (provider IS NULL OR provider IN ('cognito', 'keycloak')),
  jti text,
  sid text,
  canonical_sub text,
  provider_subject text,
  reason text,
  revoked_at timestamptz NOT NULL DEFAULT now(),
  not_before timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz
);

CREATE INDEX IF NOT EXISTS idp_coexistence_revocations_jti
  ON idp_coexistence_revocations (jti) WHERE jti IS NOT NULL;
CREATE INDEX IF NOT EXISTS idp_coexistence_revocations_sid
  ON idp_coexistence_revocations (sid) WHERE sid IS NOT NULL;
CREATE INDEX IF NOT EXISTS idp_coexistence_revocations_sub
  ON idp_coexistence_revocations (canonical_sub, not_before) WHERE canonical_sub IS NOT NULL;
CREATE INDEX IF NOT EXISTS idp_coexistence_revocations_issuer_sub
  ON idp_coexistence_revocations (issuer, provider_subject)
  WHERE issuer IS NOT NULL AND provider_subject IS NOT NULL;
