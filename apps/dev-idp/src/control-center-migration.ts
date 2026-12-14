/**
 * Control Center administrative account migration apply (R-17), with trusted approval provenance (CC-SUP-001).
 *
 * Marketplace dry-run (`GET …/migration-preview`) proposes mappings; Passport is the system of record for role grants. A mapping is applied only
 * through a **server-side MigrationApproval record** (`migration_approvals`):
 *
 * 1. A platform owner files a request: Passport validates the mappings against the dry-run rules, checks every target's current roles equal
 *    `fromRoles`, stores the exact original and proposed assignments, the permission diffs and the full canonical SHA-256 digest, bound to this
 *    environment, identity realm and policy version, with an expiry.
 * 2. A **different** `platform_owner` approves it, re-submitting the full digest they reviewed (founder allow-list in founder-only environments).
 * 3. Apply names the approval id, the full digest and the mappings. Passport loads the record, refuses anything that does not match it, and
 *    consumes it atomically (row lock + conditional update), so it executes at most once.
 *
 * The digest binds payload integrity to the record; a digest on its own (the earlier `FOUNDER-<digest>` ref) authorises nothing, because anyone
 * who can submit mappings can recompute it. Privilege expansion (minting product supers) is refused at every step.
 */
import { createHash } from 'node:crypto';
import { ulid } from 'ulid';
import type { Account } from './accounts.js';
import { HttpError, nowDate, type Ctx, type Deployment } from './services.js';
import {
  computeWorkforceAssignmentsDigest,
  proposeDraftsFromHeldRoles,
  WorkforceAssignments,
} from './workforce-assignments.js';

const PRODUCT_SUPERS = new Set(['marketplace_super_admin', 'business_super_admin']);
const BREAK_GLASS = new Set(['platform_owner', 'super_admin']);

/** Aligned with Marketplace `validateMigrationApplyRequest`. */
export const MAX_MIGRATION_APPLY_MAPPINGS = 200;

export const MIGRATION_APPROVAL_POLICY = {
  version: 'cc-mig-approval-v1',
  ttlSeconds: 24 * 3600,
  /** Maker-checker: the requester never approves their own request (also a CHECK constraint on the table). */
  selfApprovalAllowed: false,
  /** Approvers must hold this role itself; legacy `super_admin` alone may request and execute but not approve. */
  approverRole: 'platform_owner',
  /** Approver and executor must be on the founder allow-list here; with an empty list nothing executes. */
  founderOnlyEnvironments: ['pilot', 'prod', 'production'],
} as const;

export const MIGRATION_APPROVAL_ID_PATTERN = /^MAPR-[0-9A-HJKMNP-TV-Z]{26}$/;
const DIGEST_PATTERN = /^[0-9a-f]{64}$/;
const REQUEST_ID_PATTERN = /^[\w.:-]{3,128}$/;

export type MigrationMapping = {
  passportSub: string;
  fromRoles: string[];
  toRoles: string[];
};

export type PermissionDiff = { passportSub: string; added: string[]; removed: string[] };

type Refusal = { ok: false; code: string; message: string; details?: Record<string, unknown> };

export type MigrationApplyPlan =
  | { ok: true; approvalId: string; mappingsDigest: string; mappings: MigrationMapping[] }
  | Refusal;

export type MigrationRequestPlan =
  | { ok: true; mappingsDigest: string; mappings: MigrationMapping[]; permissionDiffs: PermissionDiff[] }
  | Refusal;

/** Pure actor gate: platform_owner (or legacy super_admin) may request and execute; ops_admin alone may not. */
export function actorMayApplyMigration(roles: readonly string[]): boolean {
  return roles.some((r) => BREAK_GLASS.has(r));
}

export function actorMayApproveMigration(roles: readonly string[]): boolean {
  return roles.includes(MIGRATION_APPROVAL_POLICY.approverRole);
}

export function isFounderOnlyEnvironment(environment: string): boolean {
  return (MIGRATION_APPROVAL_POLICY.founderOnlyEnvironments as readonly string[]).includes(environment);
}

/** Dry-run proposal mirror: legacy `super_admin` → `platform_owner`; never mint product supers. */
export function proposePassportRoles(roles: readonly string[]): {
  current: string[];
  proposed: string[];
  added: string[];
  removed: string[];
  privilegeExpansion: boolean;
} {
  const current = [...roles];
  const proposed = new Set<string>();
  for (const r of current) {
    if (r === 'super_admin') {
      proposed.add('platform_owner');
      continue;
    }
    proposed.add(r);
  }
  const proposedList = [...proposed];
  const added = proposedList.filter((r) => !current.includes(r));
  const removed = current.filter((r) => !proposed.has(r));
  const privilegeExpansion = added.some((r) => PRODUCT_SUPERS.has(r));
  return { current, proposed: proposedList, added, removed, privilegeExpansion };
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
  const sa = new Set(a);
  const sb = new Set(b);
  return sa.size === sb.size && [...sb].every((x) => sa.has(x));
}

/** Stable canonical rows for digest: sorted by passportSub; roles sorted within each row. */
export function canonicalizeMigrationMappings(mappings: readonly MigrationMapping[]): MigrationMapping[] {
  return [...mappings]
    .map((m) => ({
      passportSub: m.passportSub,
      fromRoles: [...m.fromRoles].map(String).sort(),
      toRoles: [...m.toRoles].map(String).sort(),
    }))
    .sort((a, b) => (a.passportSub < b.passportSub ? -1 : a.passportSub > b.passportSub ? 1 : 0));
}

/** SHA-256 hex of canonical JSON for the mappings body. */
export function computeMigrationMappingsDigest(mappings: readonly MigrationMapping[]): string {
  const canonical = canonicalizeMigrationMappings(mappings);
  return createHash('sha256').update(JSON.stringify(canonical), 'utf8').digest('hex');
}

export function permissionDiffs(mappings: readonly MigrationMapping[]): PermissionDiff[] {
  return canonicalizeMigrationMappings(mappings).map((m) => ({
    passportSub: m.passportSub,
    added: m.toRoles.filter((r) => !m.fromRoles.includes(r)),
    removed: m.fromRoles.filter((r) => !m.toRoles.includes(r)),
  }));
}

/**
 * Structural and policy checks shared by request and apply: explicit rows, no duplicates, toRoles exactly the dry-run proposal for fromRoles
 * (`super_admin` → `platform_owner` only), never a product super, never a no-op row.
 */
export function parseMigrationMappings(raw: unknown): { ok: true; mappings: MigrationMapping[] } | Refusal {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, code: 'MAPPINGS_REQUIRED', message: 'mappings[] of explicit passportSub/fromRoles/toRoles is required' };
  }
  if (raw.length > MAX_MIGRATION_APPLY_MAPPINGS) {
    return { ok: false, code: 'MAPPINGS_TOO_LARGE', message: `at most ${MAX_MIGRATION_APPLY_MAPPINGS} mappings per apply` };
  }
  const mappings: MigrationMapping[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') {
      return { ok: false, code: 'MAPPING_INVALID', message: 'each mapping must be an object' };
    }
    const row = item as Record<string, unknown>;
    const passportSub = typeof row.passportSub === 'string' ? row.passportSub.trim() : '';
    if (!passportSub || passportSub.length > 128) {
      return { ok: false, code: 'MAPPING_INVALID', message: 'passportSub is required', details: { passportSub } };
    }
    if (seen.has(passportSub)) {
      return { ok: false, code: 'MAPPING_DUPLICATE', message: 'each passportSub may appear once', details: { passportSub } };
    }
    seen.add(passportSub);
    const fromRoles = Array.isArray(row.fromRoles) ? [...new Set(row.fromRoles.map(String))] : null;
    const toRoles = Array.isArray(row.toRoles) ? [...new Set(row.toRoles.map(String))] : null;
    if (!fromRoles || !toRoles) {
      return { ok: false, code: 'MAPPING_INVALID', message: 'fromRoles and toRoles arrays are required', details: { passportSub } };
    }
    if (toRoles.some((r) => PRODUCT_SUPERS.has(r) && !fromRoles.includes(r))) {
      return {
        ok: false,
        code: 'PRIVILEGE_EXPANSION',
        message: 'migration apply must not mint marketplace_super_admin or business_super_admin',
        details: { passportSub, toRoles },
      };
    }
    const proposed = proposePassportRoles(fromRoles);
    if (proposed.privilegeExpansion) {
      return { ok: false, code: 'PRIVILEGE_EXPANSION', message: 'proposed mapping expands product-super privileges', details: { passportSub } };
    }
    if (!sameSet(toRoles, proposed.proposed)) {
      return {
        ok: false,
        code: 'MAPPING_MISMATCH',
        message: 'toRoles must match the dry-run proposal for fromRoles (super_admin → platform_owner only)',
        details: { passportSub, expected: proposed.proposed, toRoles },
      };
    }
    if (sameSet(fromRoles, toRoles)) {
      return { ok: false, code: 'MAPPING_NO_CHANGE', message: 'a mapping must change roles; leave unchanged accounts out of the request', details: { passportSub } };
    }
    mappings.push({ passportSub, fromRoles, toRoles });
  }
  return { ok: true, mappings: canonicalizeMigrationMappings(mappings) };
}

/** Validate a new approval request body (`mappings[]`). */
export function planMigrationRequest(body: Record<string, unknown>): MigrationRequestPlan {
  const parsed = parseMigrationMappings(body?.mappings);
  if (!parsed.ok) return parsed;
  return { ok: true, mappingsDigest: computeMigrationMappingsDigest(parsed.mappings), mappings: parsed.mappings, permissionDiffs: permissionDiffs(parsed.mappings) };
}

/**
 * Validate an apply body: `approvalId` (a server-issued MigrationApproval id), the full 64-hex `mappingsDigest` and the `mappings` it covers.
 * A digest-only `founderApprovalRef` is refused: it is not an approval. This is shape only; the service then checks the stored record.
 */
export function planMigrationApply(body: Record<string, unknown>): MigrationApplyPlan {
  const approvalId = typeof body?.approvalId === 'string' ? body.approvalId.trim() : '';
  if (!approvalId) {
    return {
      ok: false,
      code: 'TRUSTED_APPROVAL_REQUIRED',
      message: 'approvalId of a server-side MigrationApproval is required; a mappings digest or founderApprovalRef alone does not authorise execution',
    };
  }
  if (!MIGRATION_APPROVAL_ID_PATTERN.test(approvalId)) {
    return { ok: false, code: 'APPROVAL_UNKNOWN', message: 'approvalId is not a Passport-issued MigrationApproval id' };
  }
  const digestField = typeof body?.mappingsDigest === 'string' ? body.mappingsDigest.trim() : '';
  if (!DIGEST_PATTERN.test(digestField)) {
    return { ok: false, code: 'MAPPINGS_DIGEST_REQUIRED', message: 'mappingsDigest must be the full 64-hex SHA-256 of the canonical mappings' };
  }
  const parsed = parseMigrationMappings(body?.mappings);
  if (!parsed.ok) return parsed;
  const mappingsDigest = computeMigrationMappingsDigest(parsed.mappings);
  if (mappingsDigest !== digestField) {
    return { ok: false, code: 'APPROVAL_DIGEST_MISMATCH', message: 'mappingsDigest does not match the canonical SHA-256 of the submitted mappings' };
  }
  return { ok: true, approvalId, mappingsDigest, mappings: parsed.mappings };
}

export type ApprovalStatus = 'pending' | 'approved' | 'revoked';
export type ExecutionStatus = 'not_executed' | 'executed';

export type MigrationApprovalRow = {
  id: string;
  migration_request_id: string;
  requested_by: string;
  approved_by: string | null;
  target_subs: string[];
  mappings: MigrationMapping[];
  permission_diffs: PermissionDiff[];
  mappings_digest: string;
  target_environment: string;
  identity_realm: string;
  policy_version: string;
  note: string | null;
  approval_status: ApprovalStatus;
  execution_status: ExecutionStatus;
  created_at: Date;
  approved_at: Date | null;
  expires_at: Date;
  decision_note: string | null;
  executed_at: Date | null;
  executed_by: string | null;
  revoked_at: Date | null;
  revoked_by: string | null;
  revocation_reason: string | null;
  audit_refs: string[];
  /** FINAL-GAP-04: digest of Passport-materialised structured seats after execution (optional before). */
  structured_assignments_digest?: string | null;
};

type Check = { ok: true } | { ok: false; status: number; code: string; message: string };
const refuse = (status: number, code: string, message: string): Check => ({ ok: false, status, code, message });

function bindingCheck(rec: MigrationApprovalRow, deployment: Deployment, now: Date): Check {
  if (rec.target_environment !== deployment.environment) return refuse(403, 'APPROVAL_ENVIRONMENT_MISMATCH', 'approval was issued for another environment');
  if (rec.identity_realm !== deployment.identityRealm) return refuse(403, 'APPROVAL_REALM_MISMATCH', 'approval was issued for another identity realm');
  if (rec.policy_version !== MIGRATION_APPROVAL_POLICY.version) return refuse(409, 'APPROVAL_POLICY_STALE', 'approval was issued under another policy version; file a new request');
  if (rec.expires_at.getTime() <= now.getTime()) return refuse(409, 'APPROVAL_EXPIRED', 'approval has expired; file a new request');
  return { ok: true };
}

/**
 * Pure execution gate over a stored record: state (revoked, consumed, not approved), binding (environment, realm, policy, expiry), the submitted
 * digest against the approved one, maker-checker on the stored approver, and the record's own integrity (its rows re-validate and re-hash).
 */
export function checkApprovalForExecution(rec: MigrationApprovalRow, submittedDigest: string, deployment: Deployment, now: Date): Check {
  if (rec.approval_status === 'revoked') return refuse(409, 'APPROVAL_REVOKED', 'approval was revoked');
  if (rec.execution_status === 'executed') return refuse(409, 'APPROVAL_CONSUMED', 'approval was already executed; it cannot be replayed');
  if (rec.approval_status !== 'approved') return refuse(409, 'APPROVAL_NOT_APPROVED', 'approval is still pending a second platform_owner');
  const bound = bindingCheck(rec, deployment, now);
  if (!bound.ok) return bound;
  if (submittedDigest !== rec.mappings_digest) {
    return refuse(409, 'MAPPINGS_NOT_APPROVED', 'submitted mappings differ from the approved record (a recomputed digest is not an approval)');
  }
  if (!rec.approved_by) return refuse(403, 'APPROVER_UNAUTHORIZED', 'approval has no approver');
  if (!MIGRATION_APPROVAL_POLICY.selfApprovalAllowed && rec.approved_by === rec.requested_by) {
    return refuse(403, 'SELF_APPROVAL_FORBIDDEN', 'the requester cannot approve their own migration');
  }
  const reparsed = parseMigrationMappings(rec.mappings);
  if (!reparsed.ok || computeMigrationMappingsDigest(reparsed.mappings) !== rec.mappings_digest) {
    return refuse(409, 'APPROVAL_RECORD_INTEGRITY', 'stored approval does not re-validate against its digest and the migration policy');
  }
  return { ok: true };
}

export function viewApproval(r: MigrationApprovalRow, now?: Date) {
  return {
    approvalId: r.id,
    migrationRequestId: r.migration_request_id,
    requestedBy: r.requested_by,
    approvedBy: r.approved_by,
    targetAccounts: r.target_subs,
    mappings: r.mappings,
    permissionDiffs: r.permission_diffs,
    mappingsDigest: r.mappings_digest,
    targetEnvironment: r.target_environment,
    identityRealm: r.identity_realm,
    policyVersion: r.policy_version,
    note: r.note,
    approvalStatus: r.approval_status,
    executionStatus: r.execution_status,
    expired: now ? r.execution_status === 'not_executed' && r.expires_at.getTime() <= now.getTime() : undefined,
    createdAt: r.created_at,
    approvedAt: r.approved_at,
    expiresAt: r.expires_at,
    decisionNote: r.decision_note,
    executedAt: r.executed_at,
    executedBy: r.executed_by,
    revokedAt: r.revoked_at,
    revokedBy: r.revoked_by,
    revocationReason: r.revocation_reason,
    auditRefs: r.audit_refs,
    structuredAssignmentsDigest: r.structured_assignments_digest ?? null,
  };
}

type ApplyResult = { passportSub: string; status: 'applied' | 'skipped'; previous: string[]; next: string[] };
type Queryable = { query: Ctx['pool']['query'] };

const note = (v: unknown, max = 500): string | null => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

export class ControlCenterMigration {
  constructor(private readonly c: Ctx) {}

  private requireOwner(actor: Account): void {
    if (!actorMayApplyMigration(actor.roles)) throw new HttpError(403, 'platform_owner_required');
  }

  private requireFounder(sub: string, code: string): void {
    const d = this.c.deployment;
    if (isFounderOnlyEnvironment(d.environment) && !d.founderApproverSubs.includes(sub)) {
      throw new HttpError(403, code, { detail: `${d.environment} requires a founder-listed approver and executor (KX_MIGRATION_FOUNDER_APPROVER_SUBS)` });
    }
  }

  private async row(q: Queryable, id: string, lock = false): Promise<MigrationApprovalRow | undefined> {
    const r = await q.query(`SELECT * FROM migration_approvals WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [id]);
    return r.rows[0] as MigrationApprovalRow | undefined;
  }

  private async addAuditRefs(id: string, refs: string[]): Promise<void> {
    await this.c.pool.query(`UPDATE migration_approvals SET audit_refs = audit_refs || $2::jsonb WHERE id = $1`, [id, JSON.stringify(refs)]);
  }

  private async refused(actor: Account, code: string, data: Record<string, unknown>): Promise<void> {
    await this.c.audit.record('control_center.migration.apply_refused', actor.sub, { code, environment: this.c.deployment.environment, ...data });
  }

  async list(limit = 50) {
    const r = await this.c.pool.query(`SELECT * FROM migration_approvals ORDER BY created_at DESC LIMIT $1`, [limit]);
    const now = nowDate(this.c);
    return (r.rows as MigrationApprovalRow[]).map((x) => viewApproval(x, now));
  }

  async get(id: string) {
    const r = MIGRATION_APPROVAL_ID_PATTERN.test(id) ? await this.row(this.c.pool, id) : undefined;
    if (!r) throw new HttpError(404, 'APPROVAL_UNKNOWN');
    const view = viewApproval(r, nowDate(this.c));
    if (r.execution_status !== 'executed') return view;
    // FINAL-GAP-04: after execution, expose Passport SoR structured seats for marketplace projection.
    const workforce = new WorkforceAssignments(this.c);
    const rows = await workforce.listForApproval(id);
    return {
      ...view,
      authority: 'PASSPORT' as const,
      structuredAssignments: rows.map((a) => ({
        id: a.id,
        passportSub: a.passportSub,
        role: a.role,
        productScope: a.productScope,
        countries: a.countries,
        verticals: a.verticals,
        organizations: a.organizations,
        tenants: a.tenants,
        facilities: a.facilities,
        branches: a.branches,
        resources: a.resources,
        permissions: a.permissionRefs,
        permissionRefs: a.permissionRefs,
        status: a.status,
        effectiveFrom: a.effectiveFrom?.toISOString() ?? null,
        effectiveUntil: a.effectiveUntil?.toISOString() ?? null,
        approvalRef: a.approvalRef,
        assignmentVersion: a.assignmentVersion,
        grantedBy: a.grantedBy,
        source: a.source,
        policyVersion: a.policyVersion,
      })),
    };
  }

  /** Maker: snapshot current assignments, diffs and digest into a pending record bound to this environment and realm. */
  async requestApproval(actor: Account, body: Record<string, unknown>) {
    this.requireOwner(actor);
    const plan = planMigrationRequest(body);
    if (!plan.ok) throw new HttpError(400, plan.code, { detail: plan.message, ...(plan.details ?? {}) });
    const rawRequestId = typeof body.migrationRequestId === 'string' ? body.migrationRequestId.trim() : '';
    if (rawRequestId && !REQUEST_ID_PATTERN.test(rawRequestId)) throw new HttpError(400, 'MIGRATION_REQUEST_ID_INVALID', { detail: '3 to 128 of letters, digits, _ . : -' });
    const migrationRequestId = rawRequestId || `MREQ-${ulid()}`;

    const subs = plan.mappings.map((m) => m.passportSub);
    const cur = await this.c.pool.query(`SELECT sub, roles FROM accounts WHERE sub = ANY($1) AND status = 'active'`, [subs]);
    const roles = new Map((cur.rows as Array<{ sub: string; roles: string[] }>).map((a) => [a.sub, a.roles]));
    for (const m of plan.mappings) {
      const current = roles.get(m.passportSub);
      if (!current) throw new HttpError(409, 'TARGET_NOT_FOUND', { passportSub: m.passportSub });
      if (!sameSet(current, m.fromRoles)) {
        throw new HttpError(409, 'CURRENT_ASSIGNMENTS_MISMATCH', { detail: 'fromRoles must equal the account\'s current roles; refresh the dry-run', passportSub: m.passportSub, current });
      }
    }

    const now = nowDate(this.c);
    const id = `MAPR-${ulid()}`;
    const d = this.c.deployment;
    try {
      await this.c.pool.query(
        `INSERT INTO migration_approvals (id, migration_request_id, requested_by, target_subs, mappings, permission_diffs, mappings_digest,
           target_environment, identity_realm, policy_version, note, created_at, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [id, migrationRequestId, actor.sub, JSON.stringify(subs), JSON.stringify(plan.mappings), JSON.stringify(plan.permissionDiffs), plan.mappingsDigest,
          d.environment, d.identityRealm, MIGRATION_APPROVAL_POLICY.version, note(body.note), now, new Date(now.getTime() + MIGRATION_APPROVAL_POLICY.ttlSeconds * 1000)]);
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new HttpError(409, 'MIGRATION_REQUEST_EXISTS', { migrationRequestId });
      throw e;
    }
    const ref = await this.c.audit.recordRef('control_center.migration.approval.requested', actor.sub, {
      approvalId: id, migrationRequestId, mappingsDigest: plan.mappingsDigest, count: plan.mappings.length, environment: d.environment, policyVersion: MIGRATION_APPROVAL_POLICY.version,
    });
    await this.addAuditRefs(id, [ref]);
    return this.get(id);
  }

  /** Checker: a second platform_owner approves the exact digest they reviewed. */
  async approve(actor: Account, id: string, body: Record<string, unknown>) {
    if (!actorMayApproveMigration(actor.roles)) throw new HttpError(403, 'APPROVER_UNAUTHORIZED', { detail: `approver must hold ${MIGRATION_APPROVAL_POLICY.approverRole}` });
    this.requireFounder(actor.sub, 'FOUNDER_APPROVER_REQUIRED');
    const digest = typeof body.mappingsDigest === 'string' ? body.mappingsDigest.trim() : '';
    if (!DIGEST_PATTERN.test(digest)) throw new HttpError(400, 'MAPPINGS_DIGEST_REQUIRED', { detail: 'approve with the full 64-hex digest you reviewed' });
    if (!MIGRATION_APPROVAL_ID_PATTERN.test(id)) throw new HttpError(404, 'APPROVAL_UNKNOWN');

    const client = await this.c.pool.connect();
    try {
      await client.query('BEGIN');
      const rec = await this.row(client, id, true);
      if (!rec) throw new HttpError(404, 'APPROVAL_UNKNOWN');
      if (rec.approval_status !== 'pending') throw new HttpError(409, 'APPROVAL_NOT_PENDING', { approvalStatus: rec.approval_status });
      const bound = bindingCheck(rec, this.c.deployment, nowDate(this.c));
      if (!bound.ok) throw new HttpError(bound.status, bound.code, { detail: bound.message });
      if (!MIGRATION_APPROVAL_POLICY.selfApprovalAllowed && rec.requested_by === actor.sub) throw new HttpError(403, 'SELF_APPROVAL_FORBIDDEN');
      if (digest !== rec.mappings_digest) throw new HttpError(409, 'APPROVAL_DIGEST_MISMATCH', { detail: 'digest differs from the stored request' });
      await client.query(
        `UPDATE migration_approvals SET approval_status = 'approved', approved_by = $2, approved_at = $3, decision_note = $4 WHERE id = $1 AND approval_status = 'pending'`,
        [id, actor.sub, nowDate(this.c), note(body.note)]);
      await client.query('COMMIT');
    } catch (e) { await client.query('ROLLBACK').catch(() => undefined); throw e; } finally { client.release(); }

    const ref = await this.c.audit.recordRef('control_center.migration.approval.approved', actor.sub, { approvalId: id, mappingsDigest: digest, environment: this.c.deployment.environment });
    await this.addAuditRefs(id, [ref]);
    return this.get(id);
  }

  /** Withdraw a pending or approved (not yet executed) approval. */
  async revoke(actor: Account, id: string, body: Record<string, unknown>) {
    this.requireOwner(actor);
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (reason.length < 3 || reason.length > 300) throw new HttpError(400, 'REVOCATION_REASON_REQUIRED', { detail: 'reason of 3 to 300 characters' });
    if (!MIGRATION_APPROVAL_ID_PATTERN.test(id)) throw new HttpError(404, 'APPROVAL_UNKNOWN');
    const r = await this.c.pool.query(
      `UPDATE migration_approvals SET approval_status = 'revoked', revoked_at = $2, revoked_by = $3, revocation_reason = $4
        WHERE id = $1 AND approval_status <> 'revoked' AND execution_status = 'not_executed' RETURNING id`,
      [id, nowDate(this.c), actor.sub, reason]);
    if (!r.rowCount) {
      const rec = await this.row(this.c.pool, id);
      if (!rec) throw new HttpError(404, 'APPROVAL_UNKNOWN');
      throw new HttpError(409, rec.execution_status === 'executed' ? 'APPROVAL_CONSUMED' : 'APPROVAL_REVOKED');
    }
    const ref = await this.c.audit.recordRef('control_center.migration.approval.revoked', actor.sub, { approvalId: id, reason });
    await this.addAuditRefs(id, [ref]);
    return this.get(id);
  }

  /**
   * Execute an approved record. Everything is checked against the stored row inside one transaction holding the row lock, current roles must still
   * equal the approved fromRoles (or already equal toRoles), and the record is consumed with a conditional update, so a replay or a concurrent second
   * call is refused. Sessions are revoked after a role change so tokens refresh with the new set.
   */
  async apply(actor: Account, body: Record<string, unknown>): Promise<{
    approvalId: string;
    migrationRequestId: string;
    mappingsDigest: string;
    structuredAssignmentsDigest: string | null;
    applied: number;
    skipped: number;
    results: ApplyResult[];
  }> {
    this.requireOwner(actor);
    const plan = planMigrationApply(body);
    if (!plan.ok) {
      await this.refused(actor, plan.code, { approvalId: typeof body?.approvalId === 'string' ? body.approvalId.slice(0, 64) : null });
      throw new HttpError(plan.code === 'APPROVAL_UNKNOWN' ? 403 : 400, plan.code, { detail: plan.message, ...(plan.details ?? {}) });
    }
    try {
      this.requireFounder(actor.sub, 'FOUNDER_EXECUTOR_REQUIRED');
    } catch (e) {
      await this.refused(actor, 'FOUNDER_EXECUTOR_REQUIRED', { approvalId: plan.approvalId });
      throw e;
    }

    const now = nowDate(this.c);
    const results: ApplyResult[] = [];
    let rec: MigrationApprovalRow;
    const client = await this.c.pool.connect();
    try {
      await client.query('BEGIN');
      const found = await this.row(client, plan.approvalId, true);
      if (!found) throw new HttpError(403, 'APPROVAL_UNKNOWN', { detail: 'no MigrationApproval with this id in this Passport' });
      rec = found;
      const check = checkApprovalForExecution(rec, plan.mappingsDigest, this.c.deployment, now);
      if (!check.ok) throw new HttpError(check.status, check.code, { detail: check.message });

      const approver = await client.query(`SELECT roles FROM accounts WHERE sub = $1 AND status = 'active'`, [rec.approved_by]);
      const approverRoles = (approver.rows[0]?.roles ?? []) as string[];
      const founderOk = !isFounderOnlyEnvironment(this.c.deployment.environment) || this.c.deployment.founderApproverSubs.includes(rec.approved_by!);
      if (!actorMayApproveMigration(approverRoles) || !founderOk) {
        throw new HttpError(403, 'APPROVER_UNAUTHORIZED', { detail: 'the recorded approver is not (or no longer) an authorised approver' });
      }

      const subs = rec.mappings.map((m) => m.passportSub);
      const locked = await client.query(`SELECT sub, roles FROM accounts WHERE sub = ANY($1) AND status = 'active' ORDER BY sub FOR UPDATE`, [subs]);
      const current = new Map((locked.rows as Array<{ sub: string; roles: string[] }>).map((a) => [a.sub, a.roles]));
      const drift: Array<{ passportSub: string; current: string[] | null }> = [];
      for (const m of rec.mappings) {
        const roles = current.get(m.passportSub);
        if (!roles || !(sameSet(roles, m.fromRoles) || sameSet(roles, m.toRoles))) drift.push({ passportSub: m.passportSub, current: roles ?? null });
      }
      if (drift.length) throw new HttpError(409, 'CURRENT_ASSIGNMENTS_CHANGED', { detail: 'current roles differ from the approved fromRoles; file a new request', drift });

      const workforce = new WorkforceAssignments(this.c);
      const structuredWritten = [];
      for (const m of rec.mappings) {
        const roles = current.get(m.passportSub)!;
        if (sameSet(roles, m.toRoles)) {
          results.push({ passportSub: m.passportSub, status: 'skipped', previous: roles, next: roles });
          // Still refresh structured SoR so projection consumers see Passport authority.
          const drafts = proposeDraftsFromHeldRoles(m.passportSub, m.toRoles, {
            source: 'mapr_apply',
            approvalRef: rec.id,
            grantedBy: actor.sub,
          });
          const { written } = await workforce.replaceActiveForSubject(client, m.passportSub, drafts, actor.sub);
          structuredWritten.push(...written);
          continue;
        }
        await client.query(`UPDATE accounts SET roles = $2::jsonb WHERE sub = $1`, [m.passportSub, JSON.stringify(m.toRoles)]);
        const drafts = proposeDraftsFromHeldRoles(m.passportSub, m.toRoles, {
          source: 'mapr_apply',
          approvalRef: rec.id,
          grantedBy: actor.sub,
        });
        const { written } = await workforce.replaceActiveForSubject(client, m.passportSub, drafts, actor.sub);
        structuredWritten.push(...written);
        results.push({ passportSub: m.passportSub, status: 'applied', previous: roles, next: m.toRoles });
      }
      const structuredDigest = computeWorkforceAssignmentsDigest(structuredWritten);
      const consumed = await client.query(
        `UPDATE migration_approvals SET execution_status = 'executed', executed_at = $2, executed_by = $3,
           structured_assignments_digest = $4
          WHERE id = $1 AND approval_status = 'approved' AND execution_status = 'not_executed' AND expires_at > $2`,
        [rec.id, now, actor.sub, structuredDigest]);
      if (consumed.rowCount !== 1) throw new HttpError(409, 'APPROVAL_CONSUMED');
      await client.query('COMMIT');
      rec.structured_assignments_digest = structuredDigest;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (e instanceof HttpError) await this.refused(actor, e.code, { approvalId: plan.approvalId, mappingsDigest: plan.mappingsDigest });
      throw e;
    } finally { client.release(); }

    const refs: string[] = [];
    for (const r of results) {
      if (r.status !== 'applied') continue;
      await this.c.hooks.revokeSessions(r.passportSub);
      refs.push(await this.c.audit.recordRef('control_center.migration.applied', actor.sub, {
        approvalId: rec.id, migrationRequestId: rec.migration_request_id, mappingsDigest: rec.mappings_digest, target: r.passportSub, previous: r.previous, next: r.next,
      }));
    }
    const applied = results.filter((r) => r.status === 'applied').length;
    const skipped = results.length - applied;
    refs.push(await this.c.audit.recordRef('control_center.migration.apply_batch', actor.sub, {
      approvalId: rec.id, migrationRequestId: rec.migration_request_id, mappingsDigest: rec.mappings_digest, requestedBy: rec.requested_by, approvedBy: rec.approved_by,
      environment: rec.target_environment, applied, skipped, count: rec.mappings.length,
      structuredAssignmentsDigest: rec.structured_assignments_digest ?? null,
    }));
    await this.addAuditRefs(rec.id, refs);

    return {
      approvalId: rec.id,
      migrationRequestId: rec.migration_request_id,
      mappingsDigest: rec.mappings_digest,
      structuredAssignmentsDigest: rec.structured_assignments_digest ?? null,
      applied,
      skipped,
      results,
    };
  }
}
