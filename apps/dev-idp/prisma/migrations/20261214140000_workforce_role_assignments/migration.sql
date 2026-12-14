-- FINAL-GAP-04 / CLOSE-008: Passport authoritative structured workforce role assignments.
-- Additive only. Cognito remains default; no Keycloak cutover.
-- Runtime DDL is also applied by apps/dev-idp/src/db.ts migrate().

CREATE TABLE IF NOT EXISTS workforce_role_assignments (
  id text PRIMARY KEY,
  passport_sub text NOT NULL,
  role text NOT NULL,
  permission_refs jsonb NOT NULL DEFAULT '[]',
  product_scope text NOT NULL,
  countries jsonb NOT NULL,
  verticals jsonb NOT NULL DEFAULT '["*"]',
  organizations jsonb NOT NULL DEFAULT '["*"]',
  tenants jsonb NOT NULL DEFAULT '["*"]',
  facilities jsonb NOT NULL DEFAULT '["*"]',
  branches jsonb NOT NULL DEFAULT '["*"]',
  resources jsonb NOT NULL DEFAULT '["*"]',
  effective_from timestamptz,
  effective_until timestamptz,
  approval_ref text,
  assignment_version int NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'SUPERSEDED', 'REVOKED', 'EXPIRED', 'PENDING')),
  revoked_at timestamptz,
  revoked_by text,
  revoke_reason text,
  granted_by text,
  source text NOT NULL,
  policy_version text NOT NULL DEFAULT 'cc-workforce-assignment-v1',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workforce_role_assignments_sub_status
  ON workforce_role_assignments (passport_sub, status);

CREATE INDEX IF NOT EXISTS workforce_role_assignments_approval
  ON workforce_role_assignments (approval_ref)
  WHERE approval_ref IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS workforce_role_assignments_active_role
  ON workforce_role_assignments (passport_sub, role)
  WHERE status = 'ACTIVE';

ALTER TABLE migration_approvals ADD COLUMN IF NOT EXISTS structured_assignments_digest text;
