-- FINAL-SEC-01: durable recovery drill evidence + server-minted infra console attestations.
-- Additive; mirrors packages/idp-provider/src/recovery/drill-store.ts IDP_RECOVERY_EVIDENCE_DDL.

CREATE TABLE IF NOT EXISTS idp_recovery_drill_evidence (
  drill_id text PRIMARY KEY,
  at timestamptz NOT NULL,
  environment text NOT NULL,
  market text NOT NULL,
  population text NOT NULL,
  provider_mode text NOT NULL,
  config_version text,
  config_digest text,
  principal_sub text NOT NULL,
  authenticator text,
  steps jsonb NOT NULL DEFAULT '[]',
  result text NOT NULL CHECK (result IN ('pass', 'fail')),
  audit_ref text NOT NULL,
  isolated_env boolean NOT NULL DEFAULT true,
  synthetic_only boolean NOT NULL DEFAULT true CHECK (synthetic_only = true),
  live_cutover_claimed boolean NOT NULL DEFAULT false CHECK (live_cutover_claimed = false),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idp_recovery_drill_evidence_env_at
  ON idp_recovery_drill_evidence (environment, at DESC);
CREATE INDEX IF NOT EXISTS idp_recovery_drill_evidence_principal
  ON idp_recovery_drill_evidence (principal_sub, at DESC);

CREATE TABLE IF NOT EXISTS idp_recovery_infra_attestations (
  id text PRIMARY KEY,
  principal_sub text NOT NULL,
  environment text NOT NULL,
  scope_kind text NOT NULL,
  scope_key text NOT NULL,
  issued_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  digest text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idp_recovery_infra_attestations_principal
  ON idp_recovery_infra_attestations (principal_sub, expires_at DESC);
