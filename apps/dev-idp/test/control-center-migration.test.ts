import { describe, it, expect } from 'vitest';
import { planMigrationApply, proposePassportRoles } from '../src/control-center-migration.js';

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

  it('refuses apply without founderApprovalRef or mappings (dry-run stays GET-only)', () => {
    expect(planMigrationApply({}).ok).toBe(false);
    expect(planMigrationApply({ founderApprovalRef: 'short', mappings: [] }).ok).toBe(false);
    expect(planMigrationApply({ founderApprovalRef: 'FOUNDER-DEC-2026-12-13', mappings: [] }).ok).toBe(false);
  });

  it('accepts an explicit founder-approved mapping that matches the dry-run proposal', () => {
    const r = planMigrationApply({
      founderApprovalRef: 'FOUNDER-DEC-2026-12-13',
      mappings: [{
        passportSub: 'user_1',
        fromRoles: ['super_admin', 'ops_admin'],
        toRoles: ['platform_owner', 'ops_admin'],
      }],
    });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.founderApprovalRef).toBe('FOUNDER-DEC-2026-12-13');
      expect(r.mappings[0]?.toRoles).toEqual(['platform_owner', 'ops_admin']);
    }
  });

  it('refuses privilege expansion and mismatched toRoles', () => {
    expect(planMigrationApply({
      founderApprovalRef: 'FOUNDER-DEC-2026-12-13',
      mappings: [{ passportSub: 'u1', fromRoles: ['ops_admin'], toRoles: ['ops_admin', 'marketplace_super_admin'] }],
    })).toMatchObject({ ok: false, code: 'PRIVILEGE_EXPANSION' });
    expect(planMigrationApply({
      founderApprovalRef: 'FOUNDER-DEC-2026-12-13',
      mappings: [{ passportSub: 'u1', fromRoles: ['super_admin'], toRoles: ['super_admin'] }],
    })).toMatchObject({ ok: false, code: 'MAPPING_MISMATCH' });
  });
});
