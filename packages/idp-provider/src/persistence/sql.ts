/**
 * Minimal SQL executor + DDL for Passport IdP operational identity tables.
 * Matches apps/dev-idp/prisma/migrations/20261214060000_idp_operational_identity.
 */

export interface SqlQueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number | null;
}

export interface SqlExecutor {
  query<T = Record<string, unknown>>(
    text: string,
    params?: readonly unknown[],
  ): Promise<SqlQueryResult<T>>;
}

/** Additive DDL — safe to re-run (IF NOT EXISTS). */
export const IDP_OPERATIONAL_IDENTITY_DDL = `
CREATE TABLE IF NOT EXISTS idp_canonical_identities (
  sub text PRIMARY KEY,
  status text NOT NULL DEFAULT 'active',
  market text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS provider_identity_bindings (
  issuer text NOT NULL,
  provider_subject text NOT NULL,
  provider text NOT NULL CHECK (provider IN ('cognito', 'keycloak')),
  canonical_sub text NOT NULL REFERENCES idp_canonical_identities(sub),
  status text NOT NULL DEFAULT 'active',
  linked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (issuer, provider_subject)
);
CREATE INDEX IF NOT EXISTS provider_identity_bindings_sub ON provider_identity_bindings (canonical_sub);

CREATE TABLE IF NOT EXISTS idp_lifecycle_state (
  provider text NOT NULL CHECK (provider IN ('cognito', 'keycloak')),
  provider_subject text NOT NULL,
  canonical_sub text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (provider, provider_subject)
);
CREATE INDEX IF NOT EXISTS idp_lifecycle_state_sub ON idp_lifecycle_state (canonical_sub);

CREATE TABLE IF NOT EXISTS idp_lifecycle_events (
  id text PRIMARY KEY,
  canonical_sub text NOT NULL REFERENCES idp_canonical_identities(sub),
  provider text NOT NULL CHECK (provider IN ('cognito', 'keycloak')),
  provider_subject text NOT NULL,
  action text NOT NULL CHECK (action IN ('activate', 'suspend', 'recover')),
  previous_status text,
  next_status text NOT NULL,
  synthetic_only boolean NOT NULL DEFAULT true,
  detail jsonb NOT NULL DEFAULT '{}',
  at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idp_lifecycle_events_sub_at ON idp_lifecycle_events (canonical_sub, at);

CREATE TABLE IF NOT EXISTS idp_migration_jobs (
  id text PRIMARY KEY,
  direction text NOT NULL,
  source_provider text NOT NULL CHECK (source_provider IN ('cognito', 'keycloak')),
  target_provider text NOT NULL CHECK (target_provider IN ('cognito', 'keycloak')),
  status text NOT NULL,
  dry_run boolean NOT NULL DEFAULT false,
  allow_real_users boolean NOT NULL DEFAULT false CHECK (allow_real_users = false),
  batch_size int NOT NULL DEFAULT 50,
  checkpoint jsonb NOT NULL,
  progress jsonb NOT NULL,
  mapr_approval_id text,
  rollback_snapshot_id text,
  items jsonb NOT NULL DEFAULT '[]',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS idp_migration_audit_events (
  seq bigserial PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  job_id text NOT NULL REFERENCES idp_migration_jobs(id) ON DELETE CASCADE,
  type text NOT NULL,
  canonical_sub text,
  detail jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idp_migration_audit_job_seq ON idp_migration_audit_events (job_id, seq);

CREATE TABLE IF NOT EXISTS idp_reenroll_workflows (
  id text PRIMARY KEY,
  canonical_sub text NOT NULL,
  target_provider text NOT NULL CHECK (target_provider IN ('cognito', 'keycloak')),
  methods jsonb NOT NULL,
  ownership_verified boolean NOT NULL DEFAULT false,
  status text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idp_reenroll_workflows_sub ON idp_reenroll_workflows (canonical_sub);

CREATE TABLE IF NOT EXISTS idp_rollback_snapshots (
  snapshot_id text PRIMARY KEY,
  recorded_at timestamptz NOT NULL,
  previous_operating_mode text NOT NULL,
  previous_primary_provider text NOT NULL,
  previous_config_schema_version int NOT NULL,
  previous_trusted_issuers jsonb NOT NULL,
  job_id text NOT NULL UNIQUE,
  live_cutover_claimed boolean NOT NULL DEFAULT false CHECK (live_cutover_claimed = false)
);
`.trim();

export async function ensureIdpOperationalIdentitySchema(db: SqlExecutor): Promise<void> {
  await db.query(IDP_OPERATIONAL_IDENTITY_DDL);
}
