/**
 * FINAL-GAP-04 / CLOSE-008: Passport authoritative structured workforce role assignments.
 *
 * Passport is the system of record. Marketplace durable seat rows are a *derived projection*
 * only — they must never become an independent authorization authority.
 *
 * Structured assignments are NOT merely synthesized from flat `accounts.roles` at token time.
 * Flat roles remain a compatibility summary; the durable rows below carry product / country /
 * vertical / org / tenant / facility / branch / resource / permission refs, effectivity,
 * approval provenance, assignment version, revocation and audit.
 *
 * Cognito remains the default IdP; no Keycloak cutover; no AI.
 */
import { createHash, randomUUID } from 'node:crypto';
import type { Pool } from './db.js';
import {
  countriesForSeat,
  productScopeForSeatRole,
  SEAT_CATALOG,
  SCOPE_WILDCARD,
  type RoleAssignmentClaim,
  type SeatProductScope,
} from './control-center-seats.js';
import type { Ctx } from './services.js';

export const WORKFORCE_ASSIGNMENT_POLICY_VERSION = 'cc-workforce-assignment-v1';
export const WORKFORCE_ASSIGNMENT_ID_PREFIX = 'WAS-';

export type WorkforceAssignmentStatus = 'ACTIVE' | 'SUPERSEDED' | 'REVOKED' | 'EXPIRED' | 'PENDING';

export type WorkforceAssignmentSource =
  | 'mapr_apply'
  | 'seat_reassign'
  | 'seat_offboard'
  | 'catalog_bootstrap'
  | 'manual';

/** Durable structured assignment row (Passport SoR). */
export interface WorkforceRoleAssignment {
  id: string;
  passportSub: string;
  role: string;
  permissionRefs: string[];
  productScope: SeatProductScope | typeof SCOPE_WILDCARD;
  countries: string[];
  verticals: string[];
  organizations: string[];
  tenants: string[];
  facilities: string[];
  branches: string[];
  resources: string[];
  effectiveFrom: Date | null;
  effectiveUntil: Date | null;
  approvalRef: string | null;
  assignmentVersion: number;
  status: WorkforceAssignmentStatus;
  revokedAt: Date | null;
  revokedBy: string | null;
  revokeReason: string | null;
  grantedBy: string | null;
  source: WorkforceAssignmentSource;
  policyVersion: string;
  createdAt: Date;
  updatedAt: Date;
}

/** Draft used when materialising rows (MAPR / seat / bootstrap). */
export interface WorkforceAssignmentDraft {
  passportSub: string;
  role: string;
  permissionRefs?: readonly string[];
  productScope?: SeatProductScope | typeof SCOPE_WILDCARD;
  countries?: readonly string[];
  verticals?: readonly string[];
  organizations?: readonly string[];
  tenants?: readonly string[];
  facilities?: readonly string[];
  branches?: readonly string[];
  resources?: readonly string[];
  effectiveFrom?: Date | null;
  effectiveUntil?: Date | null;
  approvalRef?: string | null;
  grantedBy?: string | null;
  source: WorkforceAssignmentSource;
}

export const WORKFORCE_ROLE_ASSIGNMENTS_DDL = `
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
  policy_version text NOT NULL DEFAULT '${WORKFORCE_ASSIGNMENT_POLICY_VERSION}',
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
`;

type Queryable = { query: Pool['query'] };

function asStringArray(v: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(v)) return fallback;
  return v.map(String).filter(Boolean);
}

function mapRow(r: Record<string, unknown>): WorkforceRoleAssignment {
  return {
    id: String(r.id),
    passportSub: String(r.passport_sub),
    role: String(r.role),
    permissionRefs: asStringArray(r.permission_refs),
    productScope: String(r.product_scope) as SeatProductScope | typeof SCOPE_WILDCARD,
    countries: asStringArray(r.countries),
    verticals: asStringArray(r.verticals, [SCOPE_WILDCARD]),
    organizations: asStringArray(r.organizations, [SCOPE_WILDCARD]),
    tenants: asStringArray(r.tenants, [SCOPE_WILDCARD]),
    facilities: asStringArray(r.facilities, [SCOPE_WILDCARD]),
    branches: asStringArray(r.branches, [SCOPE_WILDCARD]),
    resources: asStringArray(r.resources, [SCOPE_WILDCARD]),
    effectiveFrom: r.effective_from ? new Date(String(r.effective_from)) : null,
    effectiveUntil: r.effective_until ? new Date(String(r.effective_until)) : null,
    approvalRef: r.approval_ref == null ? null : String(r.approval_ref),
    assignmentVersion: Number(r.assignment_version) || 1,
    status: String(r.status) as WorkforceAssignmentStatus,
    revokedAt: r.revoked_at ? new Date(String(r.revoked_at)) : null,
    revokedBy: r.revoked_by == null ? null : String(r.revoked_by),
    revokeReason: r.revoke_reason == null ? null : String(r.revoke_reason),
    grantedBy: r.granted_by == null ? null : String(r.granted_by),
    source: String(r.source) as WorkforceAssignmentSource,
    policyVersion: String(r.policy_version ?? WORKFORCE_ASSIGNMENT_POLICY_VERSION),
    createdAt: new Date(String(r.created_at)),
    updatedAt: new Date(String(r.updated_at)),
  };
}

/** Permission refs for a Control Center seat role (stable strings; not a second auth kernel). */
export function permissionRefsForRole(role: string): string[] {
  return [`role:${role}`, `seat:${productScopeForSeatRole(role)}`];
}

/**
 * Propose a structured draft from the seat catalog for one held role.
 * Catalog proposals seed the SoR — they are not a live token-time derivation authority.
 */
export function proposeDraftFromCatalog(
  passportSub: string,
  role: string,
  opts: { source: WorkforceAssignmentSource; approvalRef?: string | null; grantedBy?: string | null } = {
    source: 'catalog_bootstrap',
  },
): WorkforceAssignmentDraft | null {
  for (const seat of SEAT_CATALOG) {
    if (!seat.roles.includes(role)) continue;
    return {
      passportSub,
      role,
      permissionRefs: permissionRefsForRole(role),
      productScope: productScopeForSeatRole(role),
      countries: countriesForSeat(seat),
      verticals: [SCOPE_WILDCARD],
      organizations: [SCOPE_WILDCARD],
      tenants: [SCOPE_WILDCARD],
      facilities: [SCOPE_WILDCARD],
      branches: [SCOPE_WILDCARD],
      resources: [SCOPE_WILDCARD],
      effectiveFrom: null,
      effectiveUntil: null,
      approvalRef: opts.approvalRef ?? null,
      grantedBy: opts.grantedBy ?? null,
      source: opts.source,
    };
  }
  return null;
}

/** Build catalog drafts for every held Control Center seat role (one atomic tuple per role). */
export function proposeDraftsFromHeldRoles(
  passportSub: string,
  roles: readonly string[],
  opts: { source: WorkforceAssignmentSource; approvalRef?: string | null; grantedBy?: string | null },
): WorkforceAssignmentDraft[] {
  const out: WorkforceAssignmentDraft[] = [];
  const seen = new Set<string>();
  for (const role of roles) {
    if (!role || seen.has(role)) continue;
    seen.add(role);
    const d = proposeDraftFromCatalog(passportSub, role, opts);
    if (d) out.push(d);
  }
  return out;
}

export function isAssignmentInForce(a: Pick<WorkforceRoleAssignment, 'status' | 'effectiveFrom' | 'effectiveUntil'>, now = new Date()): boolean {
  if (a.status !== 'ACTIVE') return false;
  if (a.effectiveFrom && a.effectiveFrom.getTime() > now.getTime()) return false;
  if (a.effectiveUntil && a.effectiveUntil.getTime() <= now.getTime()) return false;
  return true;
}

/** JWT claim shape expected by Marketplace `parseRoleAssignmentClaims` (extended dimensions optional). */
export function claimFromAssignment(a: WorkforceRoleAssignment): RoleAssignmentClaim & Record<string, unknown> {
  return {
    id: a.id,
    role: a.role,
    productScope: a.productScope,
    countries: a.countries,
    verticals: a.verticals,
    organizations: a.organizations,
    tenants: a.tenants,
    facilities: a.facilities,
    branches: a.branches,
    resources: a.resources,
    permissionRefs: a.permissionRefs,
    status: a.status === 'ACTIVE' ? 'ACTIVE' : a.status,
    effectiveFrom: a.effectiveFrom?.toISOString() ?? null,
    effectiveUntil: a.effectiveUntil?.toISOString() ?? null,
    approvalRef: a.approvalRef,
    assignmentVersion: a.assignmentVersion,
    grantedBy: a.grantedBy,
    source: 'claim',
  };
}

export function claimsFromAssignments(rows: readonly WorkforceRoleAssignment[], now = new Date()): Array<RoleAssignmentClaim & Record<string, unknown>> {
  return rows.filter((r) => isAssignmentInForce(r, now)).map(claimFromAssignment);
}

/** Canonical digest over structured seats (marketplace projection reconcile). */
export function computeWorkforceAssignmentsDigest(
  rows: ReadonlyArray<Pick<WorkforceRoleAssignment, 'passportSub' | 'role' | 'productScope' | 'countries' | 'verticals' | 'organizations' | 'tenants' | 'facilities' | 'branches' | 'resources' | 'permissionRefs' | 'assignmentVersion' | 'status'>>,
): string {
  const norm = [...rows]
    .map((a) => ({
      passportSub: a.passportSub,
      role: a.role,
      productScope: a.productScope,
      countries: [...a.countries].sort(),
      verticals: [...a.verticals].sort(),
      organizations: [...a.organizations].sort(),
      tenants: [...a.tenants].sort(),
      facilities: [...a.facilities].sort(),
      branches: [...a.branches].sort(),
      resources: [...a.resources].sort(),
      permissionRefs: [...a.permissionRefs].sort(),
      assignmentVersion: a.assignmentVersion,
      status: a.status,
    }))
    .sort((x, y) => `${x.passportSub}:${x.role}`.localeCompare(`${y.passportSub}:${y.role}`));
  return createHash('sha256').update(JSON.stringify(norm), 'utf8').digest('hex');
}

/**
 * Security-sensitive reconcile: projection must not expand beyond Passport authority.
 * - Missing Passport snapshot / sync unavailable → fail closed.
 * - Projection role set broader than Passport → fail closed (stale expanded permissions).
 * - Matching or subset → ok (projection may lag safely by being narrower after revoke).
 */
export function reconcileProjectionAgainstPassport(input: {
  passport: ReadonlyArray<{ role: string; assignmentVersion?: number; status?: string }>;
  projection: ReadonlyArray<{ role: string; assignmentVersion?: number; status?: string }>;
  passportAvailable: boolean;
}): { ok: true; authority: 'PASSPORT' } | { ok: false; code: string; message: string } {
  if (!input.passportAvailable) {
    return {
      ok: false,
      code: 'PASSPORT_SYNC_UNAVAILABLE',
      message: 'Passport structured assignments unavailable; security-sensitive authz must not continue on a local projection',
    };
  }
  const passportActive = new Map(
    input.passport
      .filter((r) => !r.status || r.status === 'ACTIVE')
      .map((r) => [r.role, r.assignmentVersion ?? 0] as const),
  );
  for (const row of input.projection) {
    if (row.status && row.status !== 'ACTIVE') continue;
    const pv = passportActive.get(row.role);
    if (pv === undefined) {
      return {
        ok: false,
        code: 'PROJECTION_EXPANDS_PASSPORT',
        message: `Projection role ${row.role} is not ACTIVE in Passport — refusing stale expanded permissions`,
      };
    }
    if ((row.assignmentVersion ?? 0) > pv) {
      return {
        ok: false,
        code: 'PROJECTION_AHEAD_OF_PASSPORT',
        message: `Projection assignmentVersion for ${row.role} is ahead of Passport — local mutation refused`,
      };
    }
  }
  return { ok: true, authority: 'PASSPORT' };
}

export class WorkforceAssignments {
  constructor(private readonly c: Pick<Ctx, 'pool'> & Partial<Pick<Ctx, 'audit' | 'now'>>) {}

  async listActive(passportSub: string): Promise<WorkforceRoleAssignment[]> {
    const r = await this.c.pool.query(
      `SELECT * FROM workforce_role_assignments WHERE passport_sub = $1 AND status = 'ACTIVE' ORDER BY role ASC`,
      [passportSub],
    );
    return (r.rows as Record<string, unknown>[]).map(mapRow);
  }

  async listForApproval(approvalRef: string): Promise<WorkforceRoleAssignment[]> {
    const r = await this.c.pool.query(
      `SELECT * FROM workforce_role_assignments WHERE approval_ref = $1 ORDER BY passport_sub ASC, role ASC`,
      [approvalRef],
    );
    return (r.rows as Record<string, unknown>[]).map(mapRow);
  }

  private async nextVersion(q: Queryable, passportSub: string, role: string): Promise<number> {
    const r = await q.query(
      `SELECT COALESCE(MAX(assignment_version), 0)::int AS v FROM workforce_role_assignments WHERE passport_sub = $1 AND role = $2`,
      [passportSub, role],
    );
    return (r.rows[0]?.v as number) + 1;
  }

  /**
   * Replace ACTIVE rows for the subject with the given drafts (atomic per subject).
   * Prior ACTIVE rows are SUPERSEDED (revocation trail preserved). Idempotent when the
   * active set already matches role + scope dimensions (version unchanged).
   */
  async replaceActiveForSubject(
    q: Queryable,
    passportSub: string,
    drafts: readonly WorkforceAssignmentDraft[],
    actorSub: string | null,
  ): Promise<{ written: WorkforceRoleAssignment[]; superseded: number }> {
    const existing = await q.query(
      `SELECT * FROM workforce_role_assignments WHERE passport_sub = $1 AND status = 'ACTIVE' FOR UPDATE`,
      [passportSub],
    );
    const current = (existing.rows as Record<string, unknown>[]).map(mapRow);
    const wantRoles = new Set(drafts.map((d) => d.role));

    let superseded = 0;
    for (const row of current) {
      if (!wantRoles.has(row.role)) {
        await q.query(
          `UPDATE workforce_role_assignments SET status = 'SUPERSEDED', updated_at = now(),
             revoked_at = now(), revoked_by = $2, revoke_reason = 'replaced'
           WHERE id = $1 AND status = 'ACTIVE'`,
          [row.id, actorSub],
        );
        superseded += 1;
      }
    }

    const written: WorkforceRoleAssignment[] = [];
    for (const d of drafts) {
      const match = current.find(
        (c) =>
          c.role === d.role &&
          c.productScope === (d.productScope ?? productScopeForSeatRole(d.role)) &&
          JSON.stringify(c.countries) === JSON.stringify([...(d.countries ?? ['EG'])]) &&
          JSON.stringify(c.verticals) === JSON.stringify([...(d.verticals ?? [SCOPE_WILDCARD])]) &&
          JSON.stringify(c.organizations) === JSON.stringify([...(d.organizations ?? [SCOPE_WILDCARD])]) &&
          JSON.stringify(c.tenants) === JSON.stringify([...(d.tenants ?? [SCOPE_WILDCARD])]) &&
          JSON.stringify(c.facilities) === JSON.stringify([...(d.facilities ?? [SCOPE_WILDCARD])]) &&
          JSON.stringify(c.branches) === JSON.stringify([...(d.branches ?? [SCOPE_WILDCARD])]) &&
          JSON.stringify(c.resources) === JSON.stringify([...(d.resources ?? [SCOPE_WILDCARD])]) &&
          JSON.stringify(c.permissionRefs) === JSON.stringify([...(d.permissionRefs ?? permissionRefsForRole(d.role))]) &&
          (c.approvalRef ?? null) === (d.approvalRef ?? null),
      );
      if (match) {
        written.push(match);
        continue;
      }
      if (current.some((c) => c.role === d.role)) {
        await q.query(
          `UPDATE workforce_role_assignments SET status = 'SUPERSEDED', updated_at = now(),
             revoked_at = now(), revoked_by = $2, revoke_reason = 'versioned_replace'
           WHERE passport_sub = $1 AND role = $3 AND status = 'ACTIVE'`,
          [passportSub, actorSub, d.role],
        );
        superseded += 1;
      }
      const version = await this.nextVersion(q, passportSub, d.role);
      const id = `${WORKFORCE_ASSIGNMENT_ID_PREFIX}${randomUUID().replace(/-/g, '').slice(0, 26).toUpperCase()}`;
      const ins = await q.query(
        `INSERT INTO workforce_role_assignments (
           id, passport_sub, role, permission_refs, product_scope, countries, verticals,
           organizations, tenants, facilities, branches, resources,
           effective_from, effective_until, approval_ref, assignment_version, status,
           granted_by, source, policy_version
         ) VALUES (
           $1,$2,$3,$4::jsonb,$5,$6::jsonb,$7::jsonb,$8::jsonb,$9::jsonb,$10::jsonb,$11::jsonb,$12::jsonb,
           $13,$14,$15,$16,'ACTIVE',$17,$18,$19
         ) RETURNING *`,
        [
          id,
          passportSub,
          d.role,
          JSON.stringify([...(d.permissionRefs ?? permissionRefsForRole(d.role))]),
          d.productScope ?? productScopeForSeatRole(d.role),
          JSON.stringify([...(d.countries ?? ['EG'])]),
          JSON.stringify([...(d.verticals ?? [SCOPE_WILDCARD])]),
          JSON.stringify([...(d.organizations ?? [SCOPE_WILDCARD])]),
          JSON.stringify([...(d.tenants ?? [SCOPE_WILDCARD])]),
          JSON.stringify([...(d.facilities ?? [SCOPE_WILDCARD])]),
          JSON.stringify([...(d.branches ?? [SCOPE_WILDCARD])]),
          JSON.stringify([...(d.resources ?? [SCOPE_WILDCARD])]),
          d.effectiveFrom ?? null,
          d.effectiveUntil ?? null,
          d.approvalRef ?? null,
          version,
          d.grantedBy ?? actorSub,
          d.source,
          WORKFORCE_ASSIGNMENT_POLICY_VERSION,
        ],
      );
      written.push(mapRow(ins.rows[0] as Record<string, unknown>));
    }
    return { written, superseded };
  }

  async revokeAllForSubject(
    q: Queryable,
    passportSub: string,
    actorSub: string | null,
    reason: string,
  ): Promise<number> {
    const r = await q.query(
      `UPDATE workforce_role_assignments SET status = 'REVOKED', updated_at = now(),
         revoked_at = now(), revoked_by = $2, revoke_reason = $3
       WHERE passport_sub = $1 AND status = 'ACTIVE'`,
      [passportSub, actorSub, reason.slice(0, 300)],
    );
    return r.rowCount ?? 0;
  }

  /**
   * Ensure ACTIVE structured rows exist for held Control Center roles.
   * Materialises catalog drafts into the SoR once — subsequent tokens read the store only.
   * Never invents SA/AE; never Cartesian-expands product×country across seats.
   */
  async ensureMaterialised(passportSub: string, heldRoles: readonly string[]): Promise<WorkforceRoleAssignment[]> {
    const active = await this.listActive(passportSub);
    const heldSeatRoles = proposeDraftsFromHeldRoles(passportSub, heldRoles, { source: 'catalog_bootstrap' }).map((d) => d.role);
    if (!heldSeatRoles.length) {
      // No CC seats → structured claim absent (LEGACY_ABSENT for patients).
      if (active.length) {
        const client = await this.c.pool.connect();
        try {
          await client.query('BEGIN');
          await this.revokeAllForSubject(client, passportSub, null, 'no_cc_roles');
          await client.query('COMMIT');
        } catch (e) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw e;
        } finally {
          client.release();
        }
      }
      return [];
    }
    const activeRoles = new Set(active.map((a) => a.role));
    const missing = heldSeatRoles.filter((r) => !activeRoles.has(r));
    const extras = active.filter((a) => !heldSeatRoles.includes(a.role));
    if (!missing.length && !extras.length) return active;

    const drafts = proposeDraftsFromHeldRoles(passportSub, heldRoles, { source: 'catalog_bootstrap' });
    const client = await this.c.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [`workforce_assign:${passportSub}`]);
      const { written } = await this.replaceActiveForSubject(client, passportSub, drafts, null);
      await client.query('COMMIT');
      await this.c.audit?.record('workforce.assignment.bootstrap', passportSub, {
        passportSub,
        roles: written.map((w) => w.role),
        versions: written.map((w) => w.assignmentVersion),
        policyVersion: WORKFORCE_ASSIGNMENT_POLICY_VERSION,
      });
      return written;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }

  /** Token-path: load SoR rows (bootstrap catalog into store if empty for CC holders). */
  async claimsForToken(passportSub: string, heldRoles: readonly string[]): Promise<Array<RoleAssignmentClaim & Record<string, unknown>> | undefined> {
    const rows = await this.ensureMaterialised(passportSub, heldRoles);
    const claims = claimsFromAssignments(rows);
    return claims.length ? claims : undefined;
  }
}

/** Attach structured claim from Passport SoR rows (mutates + returns bag). */
export function applyWorkforceAssignmentClaims(
  claims: Record<string, unknown>,
  assignments: Array<RoleAssignmentClaim & Record<string, unknown>> | undefined,
): Record<string, unknown> {
  if (assignments?.length) claims.kx_role_assignments = assignments;
  else delete claims.kx_role_assignments;
  return claims;
}
