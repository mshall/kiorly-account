import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  PlacementDeniedError,
  assertIssuerHostAllowed,
  loadPlacement,
  placementFromRequestHeaders,
  resolvePlacement,
} from '../scripts/lib/identity-placement.ts';

const doc = loadPlacement();

describe('identity placement contract', () => {
  it('pins AWS TEST eu-central-1 for every market including post-deploy', () => {
    for (const env of ['test', 'aws-test', 'kx-test', 'post-deploy'] as const) {
      for (const market of ['EG', 'AE', 'SA', 'XX']) {
        const r = resolvePlacement({ env, market, doc });
        assert.equal(r.provider, 'aws');
        assert.equal(r.region, 'eu-central-1');
        assert.equal(r.accountId, '990597228737');
        assert.equal(r.productionDataAllowed, false);
      }
    }
  });

  it('keeps Egypt production on Huawei Cairo, apply locked', () => {
    const r = resolvePlacement({ env: 'production', market: 'EG', doc });
    assert.equal(r.provider, 'huawei');
    assert.equal(r.region, 'af-north-1');
    assert.equal(r.applyAllowed, false);
    assert.throws(
      () => resolvePlacement({ env: 'production', market: 'EG', observed: { apply: true, founderApprovalRef: 'FD-x' }, doc }),
      /locked/,
    );
  });

  it('keeps AE overlay disabled on me-central-1', () => {
    const r = resolvePlacement({ env: 'production', market: 'AE', doc });
    assert.equal(r.provider, 'aws');
    assert.equal(r.region, 'me-central-1');
    assert.equal(r.applyAllowed, false);
  });

  it('denies SA production until approved', () => {
    assert.throws(() => resolvePlacement({ env: 'production', market: 'SA', doc }), /no approved provider/);
    assert.throws(() => resolvePlacement({ env: 'production', market: 'GB', doc }), /denied by default/);
  });

  it('distinguishes pilot from production', () => {
    const p = resolvePlacement({ env: 'pilot', market: 'EG', doc });
    assert.equal(p.env, 'pilot');
    assert.equal(p.provider, 'aws');
    assert.equal(p.applyAllowed, false);
    assert.throws(() => resolvePlacement({ env: 'pilot', market: 'EG', observed: { apply: true }, doc }), /locked/);
    const prod = resolvePlacement({ env: 'production', market: 'EG', doc });
    assert.equal(prod.env, 'production');
    assert.equal(prod.provider, 'huawei');
  });

  it('rejects TEST on Huawei, EG production on AWS, and forbidden TEST fallback', () => {
    assert.throws(() => resolvePlacement({ env: 'test', market: 'EG', observed: { provider: 'huawei' }, doc }), /Huawei/);
    assert.throws(() => resolvePlacement({ env: 'production', market: 'EG', observed: { provider: 'aws' }, doc }), /Egypt production on AWS/);
    assert.throws(
      () => resolvePlacement({ env: 'production', market: 'EG', observed: { fallbackToTest: true }, doc }),
      /forbidden fallback/,
    );
  });

  it('rejects crossed accounts (AE prod inheriting TEST account; EG prod using TEST account)', () => {
    assert.throws(
      () =>
        resolvePlacement({
          env: 'production',
          market: 'AE',
          observed: { accountId: '990597228737' },
          doc,
        }),
      /TEST account/,
    );
    assert.throws(
      () =>
        resolvePlacement({
          env: 'production',
          market: 'EG',
          observed: { accountId: '990597228737' },
          doc,
        }),
      /crossed accounts/,
    );
  });

  it('refuses lookalike issuer hosts', () => {
    for (const host of [
      'passport.test.kiorex.com',
      'kiorly.co',
      'account.ki0rex.com',
      'passport.test.kiorly.com.attacker.test',
      'account.kiorly.com.evil.example',
    ]) {
      assert.throws(() => assertIssuerHostAllowed(host, doc), PlacementDeniedError);
    }
    assert.doesNotThrow(() => assertIssuerHostAllowed('passport.test.kiorly.com', doc));
    assert.doesNotThrow(() => assertIssuerHostAllowed('localhost', doc));
  });

  it('fails closed on missing or malformed placement config', () => {
    const dir = mkdtempSync(join(tmpdir(), 'place-'));
    assert.throws(() => loadPlacement(join(dir, 'missing.json')), /missing/);
    const bad = join(dir, 'bad.json');
    writeFileSync(bad, '{');
    assert.throws(() => loadPlacement(bad), /malformed/);
    const empty = join(dir, 'empty.json');
    writeFileSync(empty, '{}');
    assert.throws(() => loadPlacement(empty), /malformed/);
  });

  it('refuses header-driven placement and PROCESS env apply', () => {
    assert.throws(
      () => placementFromRequestHeaders({ 'x-kiorly-env': 'production', 'x-kiorly-market': 'EG' }),
      PlacementDeniedError,
    );
    const prev = process.env.KIOREX_IDENTITY_APPLY;
    process.env.KIOREX_IDENTITY_APPLY = '1';
    try {
      const r = resolvePlacement({ env: 'production', market: 'EG', doc });
      assert.equal(r.applyAllowed, false);
    } finally {
      if (prev === undefined) delete process.env.KIOREX_IDENTITY_APPLY;
      else process.env.KIOREX_IDENTITY_APPLY = prev;
    }
  });
});
