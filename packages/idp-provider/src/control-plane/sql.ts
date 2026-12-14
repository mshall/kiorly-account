/**
 * Control-plane DDL (CLOSE-009/010): versioned provider configs, operating modes, trusted approvals, synthetic cohorts.
 * Additive; safe to re-run (IF NOT EXISTS).
 */
import type { SqlExecutor } from '../persistence/sql.js';
import { IDP_RECOVERY_EVIDENCE_DDL } from '../recovery/drill-store.js';

export const IDP_CONTROL_PLANE_DDL = `
CREATE TABLE IF NOT EXISTS idp_provider_configs (
  id text PRIMARY KEY,
  scope_kind text NOT NULL CHECK (scope_kind IN ('environment', 'market', 'population')),
  scope_key text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('cognito', 'keycloak')),
  revision int NOT NULL,
  state text NOT NULL,
  config jsonb NOT NULL,
  config_digest text NOT NULL,
  maker_sub text,
  checker_sub text,
  connectivity jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (scope_kind, scope_key, provider, revision)
);
CREATE UNIQUE INDEX IF NOT EXISTS idp_provider_configs_one_active
  ON idp_provider_configs (scope_kind, scope_key, provider)
  WHERE state IN ('ACTIVE', 'PAUSED');
CREATE INDEX IF NOT EXISTS idp_provider_configs_scope ON idp_provider_configs (scope_kind, scope_key, updated_at DESC);

CREATE TABLE IF NOT EXISTS idp_operating_modes (
  scope_kind text NOT NULL CHECK (scope_kind IN ('environment', 'market', 'population')),
  scope_key text NOT NULL,
  mode text NOT NULL,
  previous_mode text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text,
  break_glass boolean NOT NULL DEFAULT false,
  row_version int NOT NULL DEFAULT 1,
  PRIMARY KEY (scope_kind, scope_key)
);

CREATE TABLE IF NOT EXISTS idp_change_approvals (
  id text PRIMARY KEY,
  kind text NOT NULL,
  subject_ref text NOT NULL,
  payload_digest text NOT NULL,
  requested_by text NOT NULL,
  approved_by text,
  status text NOT NULL DEFAULT 'pending',
  execution_status text NOT NULL DEFAULT 'not_executed',
  target_environment text NOT NULL,
  identity_realm text NOT NULL,
  policy_version text NOT NULL,
  expires_at timestamptz NOT NULL,
  decided_at timestamptz,
  executed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  audit_refs jsonb NOT NULL DEFAULT '[]',
  CHECK (approved_by IS NULL OR approved_by <> requested_by)
);
CREATE INDEX IF NOT EXISTS idp_change_approvals_status ON idp_change_approvals (status, expires_at);

CREATE TABLE IF NOT EXISTS idp_synthetic_cohorts (
  id text PRIMARY KEY,
  label text NOT NULL,
  source_provider text NOT NULL CHECK (source_provider IN ('cognito', 'keycloak')),
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS idp_synthetic_cohort_accounts (
  cohort_id text NOT NULL REFERENCES idp_synthetic_cohorts(id) ON DELETE CASCADE,
  canonical_sub text NOT NULL,
  source_issuer text NOT NULL,
  source_subject text NOT NULL,
  profile jsonb NOT NULL DEFAULT '{}',
  PRIMARY KEY (cohort_id, canonical_sub)
);
CREATE INDEX IF NOT EXISTS idp_synthetic_cohort_accounts_cohort ON idp_synthetic_cohort_accounts (cohort_id);

CREATE TABLE IF NOT EXISTS idp_migration_job_links (
  job_id text PRIMARY KEY REFERENCES idp_migration_jobs(id) ON DELETE CASCADE,
  cohort_id text REFERENCES idp_synthetic_cohorts(id),
  approval_id text REFERENCES idp_change_approvals(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
`.trim();

/** Control-plane DDL plus FINAL-SEC-01 durable recovery evidence tables. */
export const IDP_CONTROL_PLANE_WITH_RECOVERY_DDL = `${IDP_CONTROL_PLANE_DDL}\n${IDP_RECOVERY_EVIDENCE_DDL}`;

export async function ensureIdpControlPlaneSchema(db: SqlExecutor): Promise<void> {
  await db.query(IDP_CONTROL_PLANE_WITH_RECOVERY_DDL);
}