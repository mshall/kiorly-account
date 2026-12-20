/**
 * FINAL-SEC-02 — approved durable revisions govern effective auth config.
 */
import { describe, expect, it } from 'vitest';
import { defaultMultiProviderConfig, parseMultiProviderConfig } from '../src/config.js';
import {
  EFFECTIVE_CONFIG_PRECEDENCE,
  EffectiveConfigCache,
  EffectiveConfigError,
  isIssuerRejectedByEffectiveConfig,
  resolveEffectiveConfig,
  type DurableProviderRevision,
} from '../src/effective-config.js';
import type { ProviderConfigBody } from '../src/control-plane/provider-config.js';

const COGNITO_BODY: ProviderConfigBody = {
  kind: 'cognito',
  issuer: 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_ACTIVE',
  region: 'eu-central-1',
  poolOrRealm: 'eu-central-1_ACTIVE',
  clientId: 'passport-web',
  audiences: ['kiorly-api'],
  adminApi: { mode: 'none' },
};

function durable(partial: Partial<DurableProviderRevision> & Pick<DurableProviderRevision, 'id' | 'state'>): DurableProviderRevision {
  return {
    provider: 'cognito',
    revision: 3,
    scopeKind: 'environment',
    scopeKey: 'local',
    config: COGNITO_BODY,
    ...partial,
  };
}

describe('resolveEffectiveConfig (FINAL-SEC-02)', () => {
  it('documents precedence order', () => {
    expect(EFFECTIVE_CONFIG_PRECEDENCE).toEqual([
      'bootstrap',
      'env',
      'market',
      'region',
      'population',
      'client',
      'approved_durable_revision',
      'emergency_restrictions',
    ]);
  });

  it('approved ACTIVE revision governs issuer (bootstrap does not override)', () => {
    const bootstrap = defaultMultiProviderConfig();
    const effective = resolveEffectiveConfig({
      bootstrap,
      environment: 'local',
      durableRevisions: [durable({ id: 'IDPCFG-01ACTIVE00000000000000001', state: 'ACTIVE' })],
    });
    expect(effective.durableRevisionIds).toContain('IDPCFG-01ACTIVE00000000000000001');
    expect(effective.trustedIssuers.issuers).toContain(COGNITO_BODY.issuer);
    // Bootstrap localhost must not re-expand once durable ACTIVE cognito revision is present
    // unless a separate bootstrap-only provider remains — cognito issuer is durable's.
    const cognito = effective.providers.find((p) => p.kind === 'cognito')!;
    expect(cognito.source).toBe('approved_durable_revision');
    expect(cognito.issuer).toBe(COGNITO_BODY.issuer);
    expect(cognito.enabled).toBe(true);
  });

  it('disabled / paused issuer is rejected', () => {
    const bootstrap = defaultMultiProviderConfig();
    const effective = resolveEffectiveConfig({
      bootstrap,
      environment: 'local',
      durableRevisions: [durable({ id: 'IDPCFG-01PAUSED000000000000000001', state: 'PAUSED' })],
    });
    const cognito = effective.providers.find((p) => p.kind === 'cognito')!;
    expect(cognito.paused).toBe(true);
    expect(cognito.enabled).toBe(false);
    expect(isIssuerRejectedByEffectiveConfig(effective, COGNITO_BODY.issuer)).toBe(true);
  });

  it('emergency restrictions are intersect-only (listing extra issuers cannot expand trust)', () => {
    const bootstrap = defaultMultiProviderConfig();
    const effective = resolveEffectiveConfig({
      bootstrap,
      environment: 'local',
      emergency: { issuerAllowList: ['http://localhost:4400', 'https://evil.example/issuer'] },
    });
    expect(effective.trustedIssuers.issuers).toEqual(['http://localhost:4400']);
    expect(effective.trustedIssuers.issuers).not.toContain('https://evil.example/issuer');
    expect(isIssuerRejectedByEffectiveConfig(effective, 'https://evil.example/issuer')).toBe(true);
  });

  it('emergency can narrow issuers', () => {
    const bootstrap = parseMultiProviderConfig({
      schemaVersion: 1,
      defaultOperatingMode: 'COGNITO_ONLY',
      globalTrustedIssuers: {
        issuers: ['http://localhost:4400', 'https://account.kiorly.com'],
        audiences: ['kiorly-api'],
      },
      scopes: [
        {
          scope: 'environment',
          key: 'local',
          operatingMode: 'COGNITO_ONLY',
          providers: [
            { kind: 'cognito', issuer: 'http://localhost:4400', enabled: true },
            { kind: 'keycloak', issuer: 'http://127.0.0.1:8088/realms/kiorly-consumer', enabled: false },
          ],
          trustedIssuers: {
            issuers: ['http://localhost:4400', 'https://account.kiorly.com'],
            audiences: ['kiorly-api'],
          },
        },
      ],
    });
    const effective = resolveEffectiveConfig({
      bootstrap,
      environment: 'local',
      emergency: { issuerAllowList: ['http://localhost:4400'] },
    });
    expect(effective.trustedIssuers.issuers).toEqual(['http://localhost:4400']);
    expect(effective.layersApplied).toContain('emergency_restrictions');
  });

  it('rollback to prior SUPERSEDED is not auto-applied; only ACTIVE/PAUSED govern', () => {
    const bootstrap = defaultMultiProviderConfig();
    const effective = resolveEffectiveConfig({
      bootstrap,
      environment: 'local',
      durableRevisions: [
        durable({
          id: 'IDPCFG-01SUPERSEDED0000000000001',
          state: 'SUPERSEDED',
          revision: 1,
          config: { ...COGNITO_BODY, issuer: 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_OLD' },
        }),
        durable({ id: 'IDPCFG-01ACTIVE00000000000000002', state: 'ACTIVE', revision: 2 }),
      ],
    });
    expect(effective.providers.find((p) => p.kind === 'cognito')!.issuer).toBe(COGNITO_BODY.issuer);
    expect(effective.durableRevisionIds).not.toContain('IDPCFG-01SUPERSEDED0000000000001');
  });

  it('unauthorized client overlay is denied', () => {
    const bootstrap = defaultMultiProviderConfig();
    expect(() =>
      resolveEffectiveConfig({
        bootstrap,
        environment: 'local',
        clientId: 'not-a-trusted-client',
      }),
    ).toThrow(/not trusted/);
  });

  it('stale cache does not expand access after invalidation', () => {
    const cache = new EffectiveConfigCache();
    const bootstrap = defaultMultiProviderConfig();
    const first = cache.resolve({
      bootstrap,
      environment: 'local',
      durableRevisions: [durable({ id: 'IDPCFG-01ACTIVE00000000000000003', state: 'ACTIVE' })],
    });
    expect(first.providers.find((p) => p.kind === 'cognito')!.issuer).toBe(COGNITO_BODY.issuer);

    // Activate a narrower revision (fewer audiences) and invalidate.
    const narrower: ProviderConfigBody = { ...COGNITO_BODY, audiences: ['kiorly-api-narrow'] };
    cache.invalidate('test-rollback');
    const second = cache.resolve({
      bootstrap,
      environment: 'local',
      durableRevisions: [
        durable({ id: 'IDPCFG-01ACTIVE00000000000000004', state: 'ACTIVE', revision: 4, config: narrower }),
      ],
    });
    expect(second.trustedIssuers.audiences).toEqual(['kiorly-api-narrow']);
    expect(second.trustedIssuers.audiences).not.toContain('kiorly-api');
    // Prior cache key must not resurrect broader audiences.
    expect(cache.getGeneration()).toBeGreaterThan(1);
  });

  it('invalid durable revision fails closed (no less-restrictive bootstrap fallback for that provider)', () => {
    const bootstrap = defaultMultiProviderConfig();
    expect(() =>
      resolveEffectiveConfig({
        bootstrap,
        environment: 'local',
        durableRevisions: [
          durable({
            id: 'IDPCFG-01BAD00000000000000000001',
            state: 'ACTIVE',
            config: { ...COGNITO_BODY, issuer: '', audiences: [] },
          }),
        ],
        failClosed: true,
      }),
    ).toThrow(EffectiveConfigError);
  });
});
