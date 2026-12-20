import { randomUUID } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { ulid } from 'ulid';
import {
  actorMayApplyMigration,
  actorMayApproveMigration,
  checkApprovalForExecution,
  computeMigrationMappingsDigest,
  MAX_MIGRATION_APPLY_MAPPINGS,
  MIGRATION_APPROVAL_POLICY,
  planMigrationApply,
  planMigrationRequest,
  proposePassportRoles,
  type MigrationApprovalRow,
  type MigrationMapping,
} from '../src/control-center-migration.js';
import { deploymentFromEnv, type Deployment } from '../src/services.js';
import { startHarness, login, call, seedOps, type Harness } from './helpers.js';

const SAMPLE_MAPPING: MigrationMapping = {
  passportSub: 'user_1',
  fromRoles: ['super_admin', 'ops_admin'],
  toRoles: ['platform_owner', 'ops_admin'],
};
const DIGEST = computeMigrationMappingsDigest([SAMPLE_MAPPING]);
const DEP: Deployment = { environment: 'local', identityRealm: 'passport:http://localhost:4400', founderApproverSubs: [] };
const NOW = new Date('2026-12-13T12:00:00Z');

function record(over: Partial<MigrationApprovalRow> = {}): MigrationApprovalRow {
  return {
    id: `MAPR-${ulid()}`, migration_request_id: 'MREQ-1', requested_by: 'maker', approved_by: 'checker',
    target_subs: ['user_1'], mappings: [SAMPLE_MAPPING], permission_diffs: [], mappings_digest: DIGEST,
    target_environment: DEP.environment, identity_realm: DEP.identityRealm, policy_version: MIGRATION_APPROVAL_POLICY.version, note: null,
    approval_status: 'approved', execution_status: 'not_executed', created_at: NOW, approved_at: NOW,
    expires_at: new Date(NOW.getTime() + 3600_000), decision_note: null, executed_at: null, executed_by: null,
    revoked_at: null, revoked_by: null, revocation_reason: null, audit_refs: [], ...over,
  };
}

describe('Control Center migration approval (pure)', () => {
  it('proposes super_admin → platform_owner and never mints product supers', () => {
    expect(proposePassportRoles(['super_admin', 'ops_admin'])).toEqual({
      current: ['super_admin', 'ops_admin'],
      proposed: ['platform_owner', 'ops_admin'],
      added: ['platform_owner'],
      removed: ['super_admin'],
      privilegeExpansion: false,
    });
    expect(proposePassportRoles(['ops_admin']).privilegeExpansion).toBe(false);
  });

  it('actor gates: platform_owner or super_admin request/execute; only platform_owner approves; ops_admin neither', () => {
    expect(actorMayApplyMigration(['platform_owner'])).toBe(true);
    expect(actorMayApplyMigration(['super_admin'])).toBe(true);
    expect(actorMayApplyMigration(['ops_admin', 'finance'])).toBe(false);
    expect(actorMayApproveMigration(['platform_owner'])).toBe(true);
    expect(actorMayApproveMigration(['super_admin'])).toBe(false);
    expect(actorMayApproveMigration(['ops_admin'])).toBe(false);
  });

  it('CC-SUP-SEC-001: a digest-bound FOUNDER-<digest> ref alone is refused (digest is not approval)', () => {
    expect(planMigrationApply({ founderApprovalRef: `FOUNDER-${DIGEST.slice(0, 16)}`, mappings: [SAMPLE_MAPPING] }))
      .toMatchObject({ ok: false, code: 'TRUSTED_APPROVAL_REQUIRED' });
    expect(planMigrationApply({ founderApprovalRef: 'FOUNDER-TICKET-2026-12-13', mappingsDigest: DIGEST, mappings: [SAMPLE_MAPPING] }))
      .toMatchObject({ ok: false, code: 'TRUSTED_APPROVAL_REQUIRED' });
    expect(planMigrationApply({ approvalId: `FOUNDER-${DIGEST.slice(0, 16)}`, mappingsDigest: DIGEST, mappings: [SAMPLE_MAPPING] }))
      .toMatchObject({ ok: false, code: 'APPROVAL_UNKNOWN' });
  });

  it('apply shape: full 64-hex digest required and must match the submitted mappings', () => {
    const approvalId = `MAPR-${ulid()}`;
    expect(planMigrationApply({ approvalId, mappingsDigest: DIGEST.slice(0, 16), mappings: [SAMPLE_MAPPING] }))
      .toMatchObject({ ok: false, code: 'MAPPINGS_DIGEST_REQUIRED' });
    expect(planMigrationApply({ approvalId, mappingsDigest: DIGEST, mappings: [{ ...SAMPLE_MAPPING, passportSub: 'user_2' }] }))
      .toMatchObject({ ok: false, code: 'APPROVAL_DIGEST_MISMATCH' });
    expect(planMigrationApply({ approvalId, mappingsDigest: DIGEST, mappings: [SAMPLE_MAPPING] })).toMatchObject({ ok: true, approvalId, mappingsDigest: DIGEST });
  });

  it('refuses privilege expansion, mismatched or no-op rows, duplicates and oversized batches', () => {
    expect(planMigrationRequest({ mappings: [{ passportSub: 'u1', fromRoles: ['ops_admin'], toRoles: ['ops_admin', 'marketplace_super_admin'] }] }))
      .toMatchObject({ ok: false, code: 'PRIVILEGE_EXPANSION' });
    expect(planMigrationRequest({ mappings: [{ passportSub: 'u1', fromRoles: ['super_admin'], toRoles: ['super_admin'] }] }))
      .toMatchObject({ ok: false, code: 'MAPPING_MISMATCH' });
    expect(planMigrationRequest({ mappings: [{ passportSub: 'u1', fromRoles: ['ops_admin'], toRoles: ['ops_admin'] }] }))
      .toMatchObject({ ok: false, code: 'MAPPING_NO_CHANGE' });
    expect(planMigrationRequest({ mappings: [SAMPLE_MAPPING, SAMPLE_MAPPING] })).toMatchObject({ ok: false, code: 'MAPPING_DUPLICATE' });
    const huge = Array.from({ length: MAX_MIGRATION_APPLY_MAPPINGS + 1 }, (_, i) => ({ passportSub: `u${i}`, fromRoles: ['super_admin'], toRoles: ['platform_owner'] }));
    expect(planMigrationRequest({ mappings: huge })).toMatchObject({ ok: false, code: 'MAPPINGS_TOO_LARGE' });
    expect(planMigrationRequest({ mappings: [SAMPLE_MAPPING] })).toMatchObject({
      ok: true, mappingsDigest: DIGEST, permissionDiffs: [{ passportSub: 'user_1', added: ['platform_owner'], removed: ['super_admin'] }],
    });
  });

  it('execution gate over the stored record', () => {
    const gate = (r: MigrationApprovalRow, digest = DIGEST, dep = DEP) => {
      const c = checkApprovalForExecution(r, digest, dep, NOW);
      return c.ok ? 'OK' : c.code;
    };
    expect(gate(record())).toBe('OK');
    expect(gate(record({ approval_status: 'pending', approved_by: null }))).toBe('APPROVAL_NOT_APPROVED');
    expect(gate(record({ approval_status: 'revoked' }))).toBe('APPROVAL_REVOKED');
    expect(gate(record({ execution_status: 'executed' }))).toBe('APPROVAL_CONSUMED');
    expect(gate(record({ target_environment: 'pilot' }))).toBe('APPROVAL_ENVIRONMENT_MISMATCH');
    expect(gate(record(), DIGEST, { ...DEP, environment: 'test' })).toBe('APPROVAL_ENVIRONMENT_MISMATCH');
    expect(gate(record({ identity_realm: 'passport:https://other' }))).toBe('APPROVAL_REALM_MISMATCH');
    expect(gate(record({ policy_version: 'cc-mig-approval-v0' }))).toBe('APPROVAL_POLICY_STALE');
    expect(gate(record({ expires_at: NOW }))).toBe('APPROVAL_EXPIRED');
    expect(gate(record(), computeMigrationMappingsDigest([{ ...SAMPLE_MAPPING, passportSub: 'user_2' }]))).toBe('MAPPINGS_NOT_APPROVED');
    expect(gate(record({ approved_by: 'maker' }))).toBe('SELF_APPROVAL_FORBIDDEN');
    expect(gate(record({ approved_by: null }))).toBe('APPROVER_UNAUTHORIZED');
    // a stored row edited to mint a product super, digest recomputed to match: still refused
    const tampered: MigrationMapping[] = [{ passportSub: 'user_1', fromRoles: ['ops_admin'], toRoles: ['ops_admin', 'marketplace_super_admin'] }];
    const td = computeMigrationMappingsDigest(tampered);
    expect(gate(record({ mappings: tampered, mappings_digest: td }), td)).toBe('APPROVAL_RECORD_INTEGRITY');
  });

  it('deployment binding comes from the declared environment and the issuer', () => {
    expect(deploymentFromEnv({}, 'http://localhost:4400')).toEqual({ environment: 'local', identityRealm: 'passport:http://localhost:4400', founderApproverSubs: [] });
    expect(deploymentFromEnv({ ENV_TAG: 'kx-test' }, 'https://passport.test.kiorex.com').environment).toBe('test');
    expect(deploymentFromEnv({ KX_ENV: 'pro', KX_MIGRATION_FOUNDER_APPROVER_SUBS: ' a , b ' }, 'x')).toMatchObject({ environment: 'prod', founderApproverSubs: ['a', 'b'] });
  });
});

const API = '/api/ops/control-center-migration';
const REQUESTER_SUB = '01HZKX00000000000000000099';
const APPROVER_SUB = '01HZKXD0000000000000009001';

describe('Control Center migration apply with trusted approval (dev IdP HTTP)', () => {
  let h: Harness;
  let requester: string;
  let approver: string;
  const q = (sql: string, args: unknown[] = []) => h.idp.pool.query(sql, args);
  const roles = async (sub: string) => ((await q(`SELECT roles FROM accounts WHERE sub=$1`, [sub])).rows[0]?.roles ?? null) as string[] | null;
  const setRoles = (sub: string, r: string[]) => q(`UPDATE accounts SET roles=$2::jsonb WHERE sub=$1`, [sub, JSON.stringify(r)]);
  let phoneN = 0;
  async function target(r: string[] = ['super_admin', 'ops_admin']): Promise<string> {
    const sub = `T${randomUUID().replace(/-/g, '').slice(0, 24).toUpperCase()}`;
    await q(`INSERT INTO accounts (sub, phone, roles) VALUES ($1,$2,$3::jsonb)`, [sub, `+2015${String(process.pid % 1000).padStart(3, '0')}${String(phoneN++).padStart(5, '0')}`, JSON.stringify(r)]);
    return sub;
  }
  const mapFor = (sub: string): MigrationMapping => ({ passportSub: sub, fromRoles: ['super_admin', 'ops_admin'], toRoles: ['platform_owner', 'ops_admin'] });
  const request = (mappings: MigrationMapping[], extra: Record<string, unknown> = {}) => call(h, requester, 'POST', `${API}/approvals`, { mappings, ...extra });
  async function approved(mappings: MigrationMapping[]) {
    const r = await request(mappings);
    expect(r.status).toBe(201);
    const a = await call(h, approver, 'POST', `${API}/approvals/${r.json.approvalId}/approve`, { mappingsDigest: r.json.mappingsDigest });
    expect(a.status).toBe(200);
    return { id: r.json.approvalId as string, digest: r.json.mappingsDigest as string };
  }
  const apply = (token: string, body: Record<string, unknown>) => call(h, token, 'POST', `${API}/apply`, body);
  const auditOf = async (type: string, approvalId: string) =>
    (await q(`SELECT seq, sub, data FROM audit_events WHERE type=$1 AND data->>'approvalId'=$2 ORDER BY seq`, [type, approvalId])).rows as Array<{ seq: string; sub: string; data: Record<string, unknown> }>;

  beforeAll(async () => {
    h = await startHarness();
    const glass = seedOps(h);
    await setRoles(REQUESTER_SUB, ['platform_owner']);
    await setRoles(APPROVER_SUB, ['platform_owner']);
    requester = (await login(h, { phone: glass.phone, clientId: 'kiorly-ops', code: '000000', totpSecret: glass.totpSecret })).tokens.access_token;
    const second = h.idp.seedUsers.find((u) => u.sub === APPROVER_SUB)!;
    approver = (await login(h, { phone: second.phone, clientId: 'kiorly-ops', code: '000000', totpSecret: second.totpSecret })).tokens.access_token;
  });
  beforeEach(async () => {
    h.clock.offset = 0;
    h.idp.ctx.deployment.environment = 'local';
    h.idp.ctx.deployment.founderApproverSubs = [];
    await setRoles(APPROVER_SUB, ['platform_owner']);
  });
  afterAll(async () => { await h.stop(); });

  it('happy path: request → second-person approve → apply executes once, audited and linked to the record', async () => {
    const sub = await target();
    const r = await request([mapFor(sub)], { migrationRequestId: 'MKT-PREVIEW-2026-12-13', note: 'R-17 dry-run reviewed' });
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({
      migrationRequestId: 'MKT-PREVIEW-2026-12-13', requestedBy: REQUESTER_SUB, approvedBy: null, targetAccounts: [sub],
      mappings: [{ passportSub: sub, fromRoles: ['ops_admin', 'super_admin'], toRoles: ['ops_admin', 'platform_owner'] }],
      permissionDiffs: [{ passportSub: sub, added: ['platform_owner'], removed: ['super_admin'] }],
      mappingsDigest: computeMigrationMappingsDigest([mapFor(sub)]), targetEnvironment: 'local', identityRealm: `passport:${h.issuer}`,
      policyVersion: MIGRATION_APPROVAL_POLICY.version, approvalStatus: 'pending', executionStatus: 'not_executed',
    });
    expect(r.json.approvalId).toMatch(/^MAPR-/);
    const id = r.json.approvalId as string; const digest = r.json.mappingsDigest as string;

    expect((await apply(requester, { approvalId: id, mappingsDigest: digest, mappings: [mapFor(sub)] })).json.error).toBe('APPROVAL_NOT_APPROVED');
    const self = await call(h, requester, 'POST', `${API}/approvals/${id}/approve`, { mappingsDigest: digest });
    expect(self.status).toBe(403);
    expect(self.json.error).toBe('SELF_APPROVAL_FORBIDDEN');
    expect((await call(h, approver, 'POST', `${API}/approvals/${id}/approve`, { mappingsDigest: '0'.repeat(64) })).json.error).toBe('APPROVAL_DIGEST_MISMATCH');
    const ok = await call(h, approver, 'POST', `${API}/approvals/${id}/approve`, { mappingsDigest: digest, note: 'checked' });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ approvalStatus: 'approved', approvedBy: APPROVER_SUB });

    const done = await apply(requester, { approvalId: id, mappingsDigest: digest, mappings: [mapFor(sub)] });
    expect(done.status).toBe(200);
    expect(done.json).toMatchObject({ approvalId: id, migrationRequestId: 'MKT-PREVIEW-2026-12-13', mappingsDigest: digest, applied: 1, skipped: 0 });
    expect((await roles(sub))?.sort()).toEqual(['ops_admin', 'platform_owner']);

    const rec = (await call(h, requester, 'GET', `${API}/approvals/${id}`)).json;
    expect(rec).toMatchObject({ executionStatus: 'executed', executedBy: REQUESTER_SUB });
    expect(rec.executedAt).toBeTruthy();
    const types = (await q(`SELECT type FROM audit_events WHERE seq = ANY($1::bigint[]) ORDER BY seq`, [rec.auditRefs])).rows.map((x) => x.type);
    expect(types).toEqual([
      'control_center.migration.approval.requested', 'control_center.migration.approval.approved',
      'control_center.migration.applied', 'control_center.migration.apply_batch',
    ]);
    const batch = await auditOf('control_center.migration.apply_batch', id);
    expect(batch[0]?.data).toMatchObject({ requestedBy: REQUESTER_SUB, approvedBy: APPROVER_SUB, mappingsDigest: digest, environment: 'local', applied: 1 });
    const list = await call(h, requester, 'GET', `${API}/approvals`);
    expect(list.json.policy.version).toBe(MIGRATION_APPROVAL_POLICY.version);
    expect(list.json.approvals.some((a: { approvalId: string }) => a.approvalId === id)).toBe(true);

    // CC-SUP-SEC-003 replay of a consumed approval
    const replay = await apply(requester, { approvalId: id, mappingsDigest: digest, mappings: [mapFor(sub)] });
    expect(replay.status).toBe(409);
    expect(replay.json.error).toBe('APPROVAL_CONSUMED');
    expect((await call(h, requester, 'POST', `${API}/approvals/${id}/revoke`, { reason: 'too late' })).json.error).toBe('APPROVAL_CONSUMED');
  });

  it('CC-SUP-SEC-001: digest without a trusted record is refused (FOUNDER-<digest>, fabricated or unknown approval ids)', async () => {
    const sub = await target();
    const mappings = [mapFor(sub)];
    const digest = computeMigrationMappingsDigest(mappings);
    const legacy = await apply(requester, { founderApprovalRef: `FOUNDER-${digest.slice(0, 16)}`, mappingsDigest: digest, mappings });
    expect(legacy.status).toBe(400);
    expect(legacy.json.error).toBe('TRUSTED_APPROVAL_REQUIRED');
    const forged = await apply(requester, { approvalId: `MAPR-${ulid()}`, mappingsDigest: digest, mappings });
    expect(forged.status).toBe(403);
    expect(forged.json.error).toBe('APPROVAL_UNKNOWN');
    const caller = await apply(requester, { approvalId: `FOUNDER-${digest}`, mappingsDigest: digest, mappings });
    expect(caller.status).toBe(403);
    expect(caller.json.error).toBe('APPROVAL_UNKNOWN');
    expect(await roles(sub)).toEqual(['super_admin', 'ops_admin']);
    const refused = (await q(`SELECT data FROM audit_events WHERE type='control_center.migration.apply_refused' AND sub=$1 ORDER BY seq DESC LIMIT 3`, [REQUESTER_SUB])).rows.map((x) => x.data.code);
    expect(refused).toEqual(['APPROVAL_UNKNOWN', 'APPROVAL_UNKNOWN', 'TRUSTED_APPROVAL_REQUIRED']);
  });

  it('CC-SUP-SEC-002: modified mappings, recomputed digests and privilege expansion are refused against the approved record', async () => {
    const a = await target(); const b = await target();
    const { id, digest } = await approved([mapFor(a)]);
    const widened = [mapFor(a), mapFor(b)];
    const r1 = await apply(requester, { approvalId: id, mappingsDigest: computeMigrationMappingsDigest(widened), mappings: widened });
    expect(r1.status).toBe(409);
    expect(r1.json.error).toBe('MAPPINGS_NOT_APPROVED');
    const r2 = await apply(requester, { approvalId: id, mappingsDigest: digest, mappings: [mapFor(b)] });
    expect(r2.json.error).toBe('APPROVAL_DIGEST_MISMATCH');
    const r3 = await apply(requester, { approvalId: id, mappingsDigest: digest, mappings: [{ passportSub: a, fromRoles: ['super_admin', 'ops_admin'], toRoles: ['platform_owner', 'ops_admin', 'marketplace_super_admin'] }] });
    expect(r3.json.error).toBe('PRIVILEGE_EXPANSION');
    expect(await roles(a)).toEqual(['super_admin', 'ops_admin']);
    expect(await roles(b)).toEqual(['super_admin', 'ops_admin']);
    // the record is untouched and still executes with the exact approved payload
    expect((await apply(requester, { approvalId: id, mappingsDigest: digest, mappings: [mapFor(a)] })).status).toBe(200);
  });

  it('CC-SUP-SEC-003: expired and revoked approvals are refused', async () => {
    const s1 = await target();
    const e = await approved([mapFor(s1)]);
    await q(`UPDATE migration_approvals SET expires_at = now() - interval '1 minute' WHERE id=$1`, [e.id]);
    const exp = await apply(requester, { approvalId: e.id, mappingsDigest: e.digest, mappings: [mapFor(s1)] });
    expect(exp.status).toBe(409);
    expect(exp.json.error).toBe('APPROVAL_EXPIRED');

    const s2 = await target();
    const pending = await request([mapFor(s2)]);
    await q(`UPDATE migration_approvals SET expires_at = now() - interval '1 minute' WHERE id=$1`, [pending.json.approvalId]);
    expect((await call(h, approver, 'POST', `${API}/approvals/${pending.json.approvalId}/approve`, { mappingsDigest: pending.json.mappingsDigest })).json.error).toBe('APPROVAL_EXPIRED');

    const s3 = await target();
    const rv = await approved([mapFor(s3)]);
    expect((await call(h, requester, 'POST', `${API}/approvals/${rv.id}/revoke`, { reason: 'holder changed' })).json).toMatchObject({ approvalStatus: 'revoked', revokedBy: REQUESTER_SUB, revocationReason: 'holder changed' });
    const rr = await apply(requester, { approvalId: rv.id, mappingsDigest: rv.digest, mappings: [mapFor(s3)] });
    expect(rr.status).toBe(409);
    expect(rr.json.error).toBe('APPROVAL_REVOKED');
    expect(await roles(s1)).toEqual(['super_admin', 'ops_admin']);
    expect(await roles(s3)).toEqual(['super_admin', 'ops_admin']);
  });

  it('CC-SUP-SEC-004: cross-environment and cross-realm approvals are refused', async () => {
    const s1 = await target();
    const carried = await approved([mapFor(s1)]);
    await q(`UPDATE migration_approvals SET target_environment='pilot' WHERE id=$1`, [carried.id]);
    const env = await apply(requester, { approvalId: carried.id, mappingsDigest: carried.digest, mappings: [mapFor(s1)] });
    expect(env.status).toBe(403);
    expect(env.json.error).toBe('APPROVAL_ENVIRONMENT_MISMATCH');

    const s2 = await target();
    const local = await approved([mapFor(s2)]);
    h.idp.ctx.deployment.environment = 'test';
    expect((await apply(requester, { approvalId: local.id, mappingsDigest: local.digest, mappings: [mapFor(s2)] })).json.error).toBe('APPROVAL_ENVIRONMENT_MISMATCH');
    h.idp.ctx.deployment.environment = 'local';

    await q(`UPDATE migration_approvals SET identity_realm='passport:https://passport.pilot.kiorex.com' WHERE id=$1`, [local.id]);
    const realm = await apply(requester, { approvalId: local.id, mappingsDigest: local.digest, mappings: [mapFor(s2)] });
    expect(realm.status).toBe(403);
    expect(realm.json.error).toBe('APPROVAL_REALM_MISMATCH');
    expect(await roles(s1)).toEqual(['super_admin', 'ops_admin']);
    expect(await roles(s2)).toEqual(['super_admin', 'ops_admin']);
  });

  it('CC-SUP-SEC-005: unauthorized approvers are refused (legacy super_admin, ops_admin, demoted, forged row, self-approval at the database)', async () => {
    const s1 = await target();
    const r = await request([mapFor(s1)]);
    const approve = () => call(h, approver, 'POST', `${API}/approvals/${r.json.approvalId}/approve`, { mappingsDigest: r.json.mappingsDigest });
    await setRoles(APPROVER_SUB, ['super_admin']);
    const legacy = await approve();
    expect(legacy.status).toBe(403);
    expect(legacy.json.error).toBe('APPROVER_UNAUTHORIZED');
    await setRoles(APPROVER_SUB, ['ops_admin']);
    const ops = await approve();
    expect(ops.status).toBe(403);
    expect(ops.json.error).toBe('platform_owner_required');
    await setRoles(APPROVER_SUB, ['platform_owner']);

    const s2 = await target();
    const d = await approved([mapFor(s2)]);
    await setRoles(APPROVER_SUB, ['ops_admin']);
    const demoted = await apply(requester, { approvalId: d.id, mappingsDigest: d.digest, mappings: [mapFor(s2)] });
    expect(demoted.status).toBe(403);
    expect(demoted.json.error).toBe('APPROVER_UNAUTHORIZED');
    await setRoles(APPROVER_SUB, ['platform_owner']);

    const s3 = await target(); const patient = await target(['patient']);
    const mappings = [mapFor(s3)];
    const digest = computeMigrationMappingsDigest(mappings);
    const forgedId = `MAPR-${ulid()}`;
    await q(`INSERT INTO migration_approvals (id, migration_request_id, requested_by, approved_by, target_subs, mappings, permission_diffs, mappings_digest,
      target_environment, identity_realm, policy_version, approval_status, created_at, approved_at, expires_at)
      VALUES ($1,'FORGED',$2,$3,$4,$5,'[]',$6,'local',$7,$8,'approved',now(),now(),now() + interval '1 hour')`,
    [forgedId, REQUESTER_SUB, patient, JSON.stringify([s3]), JSON.stringify(mappings), digest, `passport:${h.issuer}`, MIGRATION_APPROVAL_POLICY.version]);
    const forged = await apply(requester, { approvalId: forgedId, mappingsDigest: digest, mappings });
    expect(forged.status).toBe(403);
    expect(forged.json.error).toBe('APPROVER_UNAUTHORIZED');
    await expect(q(`UPDATE migration_approvals SET approved_by = requested_by WHERE id=$1`, [forgedId])).rejects.toThrow(/check constraint/);
    expect(await roles(s2)).toEqual(['super_admin', 'ops_admin']);
    expect(await roles(s3)).toEqual(['super_admin', 'ops_admin']);
  });

  it('founder-only environment: approver and executor must be founder-listed; empty list refuses', async () => {
    h.idp.ctx.deployment.environment = 'pilot';
    const s1 = await target();
    const r = await request([mapFor(s1)]);
    expect(r.json.targetEnvironment).toBe('pilot');
    const approve = () => call(h, approver, 'POST', `${API}/approvals/${r.json.approvalId}/approve`, { mappingsDigest: r.json.mappingsDigest });
    expect((await approve()).json.error).toBe('FOUNDER_APPROVER_REQUIRED');
    h.idp.ctx.deployment.founderApproverSubs = [APPROVER_SUB];
    expect((await approve()).status).toBe(200);
    const exec = await apply(requester, { approvalId: r.json.approvalId, mappingsDigest: r.json.mappingsDigest, mappings: [mapFor(s1)] });
    expect(exec.status).toBe(403);
    expect(exec.json.error).toBe('FOUNDER_EXECUTOR_REQUIRED');
    expect(await roles(s1)).toEqual(['super_admin', 'ops_admin']);
  });

  it('concurrent double-consume executes exactly once', async () => {
    const s1 = await target();
    const { id, digest } = await approved([mapFor(s1)]);
    const body = { approvalId: id, mappingsDigest: digest, mappings: [mapFor(s1)] };
    const both = await Promise.all([apply(requester, body), apply(requester, body), apply(approver, body)]);
    const statuses = both.map((x) => x.status).sort();
    expect(statuses).toEqual([200, 409, 409]);
    expect(both.filter((x) => x.status === 409).every((x) => x.json.error === 'APPROVAL_CONSUMED')).toBe(true);
    expect((await auditOf('control_center.migration.apply_batch', id)).length).toBe(1);
    expect((await auditOf('control_center.migration.applied', id)).length).toBe(1);
  });

  it('unexpected current assignments are refused at request and at execution (record stays unconsumed)', async () => {
    const s1 = await target(['ops_admin']);
    const wrong = await request([mapFor(s1)]);
    expect(wrong.status).toBe(409);
    expect(wrong.json.error).toBe('CURRENT_ASSIGNMENTS_MISMATCH');
    expect((await request([mapFor(`T${randomUUID().slice(0, 8)}`)])).json.error).toBe('TARGET_NOT_FOUND');

    const s2 = await target();
    const { id, digest } = await approved([mapFor(s2)]);
    await setRoles(s2, ['super_admin', 'ops_admin', 'finance']);
    const drift = await apply(requester, { approvalId: id, mappingsDigest: digest, mappings: [mapFor(s2)] });
    expect(drift.status).toBe(409);
    expect(drift.json.error).toBe('CURRENT_ASSIGNMENTS_CHANGED');
    expect(await roles(s2)).toEqual(['super_admin', 'ops_admin', 'finance']);
    expect((await call(h, requester, 'GET', `${API}/approvals/${id}`)).json.executionStatus).toBe('not_executed');
  });

  it('StepUp still required, and ops_admin-only is refused at the route', async () => {
    h.clock.offset = 301;
    const stale = await call(h, requester, 'GET', `${API}/approvals`);
    expect(stale.status).toBe(403);
    expect(stale.json.error).toBe('step_up_required');
    h.clock.offset = 0;
    await setRoles(APPROVER_SUB, ['ops_admin']);
    const ops = await apply(approver, { approvalId: `MAPR-${ulid()}`, mappingsDigest: DIGEST, mappings: [SAMPLE_MAPPING] });
    expect(ops.status).toBe(403);
    expect(ops.json.error).toBe('platform_owner_required');
  });
});
