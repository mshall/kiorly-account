import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  actorMayApplyMigration,
  computeMigrationMappingsDigest,
  founderApprovalRefFromDigest,
  MAX_MIGRATION_APPLY_MAPPINGS,
  planMigrationApply,
  proposePassportRoles,
} from '../src/control-center-migration.js';
import { startHarness, login, randomPhone, call, seedOps, type Harness } from './helpers.js';

const SAMPLE_MAPPING = {
  passportSub: 'user_1',
  fromRoles: ['super_admin', 'ops_admin'],
  toRoles: ['platform_owner', 'ops_admin'],
};

describe('Control Center migration apply (pure)', () => {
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

  it('actor gate: pure platform_owner allowed; ops_admin-only refused', () => {
    expect(actorMayApplyMigration(['platform_owner'])).toBe(true);
    expect(actorMayApplyMigration(['platform_owner', 'ops_admin'])).toBe(true);
    expect(actorMayApplyMigration(['super_admin'])).toBe(true);
    expect(actorMayApplyMigration(['ops_admin'])).toBe(false);
    expect(actorMayApplyMigration(['ops_admin', 'finance'])).toBe(false);
    expect(actorMayApplyMigration(['patient'])).toBe(false);
  });

  it('refuses apply without founderApprovalRef or mappings (dry-run stays GET-only)', () => {
    expect(planMigrationApply({}).ok).toBe(false);
    expect(planMigrationApply({ founderApprovalRef: 'short', mappings: [] }).ok).toBe(false);
    expect(planMigrationApply({ founderApprovalRef: 'FOUNDER-DEADBEEFDEADBEEF', mappings: [] }).ok).toBe(false);
  });

  it('accepts digest-bound FOUNDER-<first16> approval matching canonical mappings', () => {
    const digest = computeMigrationMappingsDigest([{
      passportSub: SAMPLE_MAPPING.passportSub,
      fromRoles: [...SAMPLE_MAPPING.fromRoles],
      toRoles: [...SAMPLE_MAPPING.toRoles],
    }]);
    const r = planMigrationApply({
      founderApprovalRef: founderApprovalRefFromDigest(digest),
      mappings: [SAMPLE_MAPPING],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.founderApprovalRef).toBe(`FOUNDER-${digest.slice(0, 16)}`);
      expect(r.mappingsDigest).toBe(digest);
      expect(r.mappings[0]?.toRoles).toEqual(['platform_owner', 'ops_admin']);
    }
  });

  it('accepts opaque founderApprovalRef when mappingsDigest matches body digest', () => {
    const digest = computeMigrationMappingsDigest([{
      passportSub: SAMPLE_MAPPING.passportSub,
      fromRoles: [...SAMPLE_MAPPING.fromRoles],
      toRoles: [...SAMPLE_MAPPING.toRoles],
    }]);
    const r = planMigrationApply({
      founderApprovalRef: 'FOUNDER-TICKET-2026-12-13',
      mappingsDigest: digest,
      mappings: [SAMPLE_MAPPING],
    });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.mappingsDigest).toBe(digest);
  });

  it('rejects mismatched or modified mappings (digest binding)', () => {
    const digest = computeMigrationMappingsDigest([{
      passportSub: SAMPLE_MAPPING.passportSub,
      fromRoles: [...SAMPLE_MAPPING.fromRoles],
      toRoles: [...SAMPLE_MAPPING.toRoles],
    }]);
    expect(planMigrationApply({
      founderApprovalRef: 'FOUNDER-DEADBEEFDEADBEEF',
      mappings: [SAMPLE_MAPPING],
    })).toMatchObject({ ok: false, code: 'APPROVAL_DIGEST_MISMATCH' });
    expect(planMigrationApply({
      founderApprovalRef: 'FOUNDER-TICKET-2026-12-13',
      mappingsDigest: '0'.repeat(64),
      mappings: [SAMPLE_MAPPING],
    })).toMatchObject({ ok: false, code: 'APPROVAL_DIGEST_MISMATCH' });
    // Tampered toRoles after approval was minted for the original mapping
    expect(planMigrationApply({
      founderApprovalRef: founderApprovalRefFromDigest(digest),
      mappings: [{ passportSub: 'user_1', fromRoles: ['super_admin'], toRoles: ['platform_owner'] }],
    })).toMatchObject({ ok: false, code: 'APPROVAL_DIGEST_MISMATCH' });
  });

  it('refuses privilege expansion, mismatched toRoles, and oversized batches', () => {
    expect(planMigrationApply({
      founderApprovalRef: 'FOUNDER-DEADBEEFDEADBEEF',
      mappings: [{ passportSub: 'u1', fromRoles: ['ops_admin'], toRoles: ['ops_admin', 'marketplace_super_admin'] }],
    })).toMatchObject({ ok: false, code: 'PRIVILEGE_EXPANSION' });

    expect(planMigrationApply({
      founderApprovalRef: 'FOUNDER-DEADBEEFDEADBEEF',
      mappings: [{ passportSub: 'u1', fromRoles: ['super_admin'], toRoles: ['super_admin'] }],
    })).toMatchObject({ ok: false, code: 'MAPPING_MISMATCH' });

    const huge = Array.from({ length: MAX_MIGRATION_APPLY_MAPPINGS + 1 }, (_, i) => ({
      passportSub: `u${i}`,
      fromRoles: ['super_admin'],
      toRoles: ['platform_owner'],
    }));
    expect(planMigrationApply({
      founderApprovalRef: 'FOUNDER-DEADBEEFDEADBEEF',
      mappings: huge,
    })).toMatchObject({ ok: false, code: 'MAPPINGS_TOO_LARGE' });
  });
});

describe('Control Center migration apply (dev IdP actor gate)', () => {
  let h: Harness;
  beforeAll(async () => { h = await startHarness(); });
  beforeEach(async () => { h.clock.offset = 0; h.clock.totpOffset += 30; await fetch(`${h.issuer}/dev/reset-rate-limits`, { method: 'POST' }); });
  afterAll(async () => { await h.stop(); });

  it('platform_owner-only with StepUp can call apply; ops_admin-only is refused', async () => {
    // Reuse seeded TOTP holder; strip to pure platform_owner (R-17 gate must not require ops_admin).
    const glass = seedOps(h);
    await h.idp.pool.query(`UPDATE accounts SET roles='["platform_owner"]'::jsonb WHERE phone=$1`, [glass.phone]);
    const owner = await login(h, {
      phone: glass.phone,
      clientId: 'kiorex-ops',
      code: '000000',
      totpSecret: glass.totpSecret,
    });

    const targetPhone = randomPhone();
    await login(h, { phone: targetPhone });
    const target = (await h.idp.pool.query(`SELECT sub FROM accounts WHERE phone=$1`, [targetPhone])).rows[0] as { sub: string };
    await h.idp.pool.query(`UPDATE accounts SET roles='["super_admin","ops_admin"]'::jsonb WHERE sub=$1`, [target.sub]);

    const mappings = [{
      passportSub: target.sub,
      fromRoles: ['super_admin', 'ops_admin'],
      toRoles: ['platform_owner', 'ops_admin'],
    }];
    const digest = computeMigrationMappingsDigest(mappings);
    const okApply = await call(h, owner.tokens.access_token, 'POST', '/api/ops/control-center-migration/apply', {
      founderApprovalRef: founderApprovalRefFromDigest(digest),
      mappings,
    });
    expect(okApply.status).toBe(200);
    expect(okApply.json).toMatchObject({ applied: 1, mappingsDigest: digest });

    const opsSeed = h.idp.seedUsers.find(
      (u) => u.phone === '+201000009001' && u.roles.includes('ops_admin') && !u.roles.includes('super_admin') && !u.roles.includes('platform_owner'),
    );
    expect(opsSeed?.totpSecret).toBeTruthy();
    const ops = await login(h, {
      phone: '+201000009001',
      clientId: 'kiorex-ops',
      code: '000000',
      totpSecret: opsSeed!.totpSecret,
    });
    const refused = await call(h, ops.tokens.access_token, 'POST', '/api/ops/control-center-migration/apply', {
      founderApprovalRef: founderApprovalRefFromDigest(digest),
      mappings,
    });
    expect(refused.status).toBe(403);
    expect(refused.json.error).toBe('platform_owner_required');
  });
});
