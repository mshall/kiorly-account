import { describe, expect, it } from 'vitest';
import {
  PlacementDeniedError,
  loadPlacement,
  placementFromRequestHeaders,
  resolvePlacement,
} from '../scripts/lib/identity-placement.js';

const doc = loadPlacement();

describe('identity placement registry', () => {
  it('pins AWS TEST regardless of market fixture', () => {
    for (const market of ['EG', 'AE', 'SA', 'XX']) {
      const r = resolvePlacement({ env: 'test', market, doc });
      expect(r.provider).toBe('aws');
      expect(r.region).toBe('eu-central-1');
      expect(r.accountId).toBe('990597228737');
      expect(r.productionDataAllowed).toBe(false);
      expect(r.issuer).toBe(doc.issuers.testKeycloakConsumer);
    }
  });

  it('rejects TEST on Huawei and EG production on AWS', () => {
    expect(() => resolvePlacement({ env: 'test', market: 'EG', observed: { provider: 'huawei' }, doc })).toThrow(
      /Huawei/,
    );
    expect(() => resolvePlacement({ env: 'production', market: 'EG', observed: { provider: 'aws' }, doc })).toThrow(
      /Egypt production on AWS/,
    );
  });

  it('resolves Egypt production to Huawei Cairo only, apply gated', () => {
    const r = resolvePlacement({ env: 'production', market: 'EG', doc });
    expect(r.provider).toBe('huawei');
    expect(r.region).toBe('af-north-1');
    expect(r.applyAllowed).toBe(false);
    expect(r.issuer).toContain('account.eg.kiorly.com');
    expect(() =>
      resolvePlacement({ env: 'production', market: 'EG', observed: { apply: true, founderApprovalRef: 'FD-x' }, doc }),
    ).toThrow(/gated/);
  });

  it('keeps AE overlay disabled and refuses TEST account inheritance', () => {
    const r = resolvePlacement({ env: 'production', market: 'AE', doc });
    expect(r.provider).toBe('aws');
    expect(r.region).toBe('me-central-1');
    expect(r.applyAllowed).toBe(false);
    expect(r.issuer).toBeNull();
    expect(() =>
      resolvePlacement({
        env: 'production',
        market: 'AE',
        observed: { accountId: '990597228737', apply: true, founderApprovalRef: 'FD-x' },
        doc,
      }),
    ).toThrow(/TEST account/);
  });

  it('denies SA and unconfigured production markets', () => {
    expect(() => resolvePlacement({ env: 'production', market: 'SA', doc })).toThrow(/no approved provider/);
    expect(() => resolvePlacement({ env: 'production', market: 'GB', doc })).toThrow(/denied by default/);
    expect(() => resolvePlacement({ env: 'staging', market: 'EG', doc })).toThrow(/unknown environment/);
  });

  it('refuses header-driven placement', () => {
    expect(() => placementFromRequestHeaders({ 'x-kiorly-env': 'production', 'x-kiorly-market': 'EG' })).toThrow(
      PlacementDeniedError,
    );
  });

  it('does not let PROCESS env alone apply production', () => {
    const prev = process.env.KIOREX_IDENTITY_APPLY;
    process.env.KIOREX_IDENTITY_APPLY = '1';
    try {
      const r = resolvePlacement({ env: 'production', market: 'EG', doc });
      expect(r.applyAllowed).toBe(false);
    } finally {
      if (prev === undefined) delete process.env.KIOREX_IDENTITY_APPLY;
      else process.env.KIOREX_IDENTITY_APPLY = prev;
    }
  });
});
