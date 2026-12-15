/**
 * R10-21 — Actual recovery readiness probes.
 * Evidence: FIXTURE_TESTED. Cognito default; Keycloak cutover OFF.
 * Does not invent hosted PASS. FA-12 production principal seating remains BLOCKED_FOUNDER.
 */
import { generateKeyPair, exportJWK } from 'jose';
import { describe, expect, it } from 'vitest';
import {
  defaultAdminRecoveryConfig,
  probeAuthorizedCallbackConfiguration,
  probeCanonicalIdentityMappingConsistency,
  probeClientRegistrationValidity,
  probeOidcDiscovery,
  probePreviousProviderAvailability,
  probeRollbackSnapshotIntegrity,
  probeSessionInvalidation,
  probeSigningKeyUsability,
  probeTrustedJwks,
  runRecoveryReadinessProbes,
  type ProviderConfigBody,
  type RollbackConfigSnapshot,
  type SigningKeyMaterial,
} from '../src/index.js';

const now = new Date('2026-12-14T12:00:00.000Z');

const standIn: ProviderConfigBody = {
  kind: 'cognito',
  issuer: 'http://localhost:4400',
  discoveryUrl: 'http://localhost:4400/.well-known/openid-configuration',
  jwksUrl: 'http://localhost:4400/jwks',
  audiences: ['kiorex-api'],
  adminApi: { mode: 'none' },
};

async function signingMaterial(): Promise<SigningKeyMaterial> {
  const { privateKey, publicKey } = await generateKeyPair('RS256', { extractable: true, modulusLength: 2048 });
  const privateJwk = await exportJWK(privateKey);
  const publicJwk = await exportJWK(publicKey);
  const kid = 'r10-probe-kid';
  return {
    kid,
    privateKey,
    publicJwk: { ...publicJwk, kid, alg: 'RS256', use: 'sig' },
    issuer: 'http://localhost:4400',
  };
}

function mockFetchJson(routes: Record<string, { status: number; json: unknown }>) {
  return async <T = unknown>(url: string) => {
    const hit = routes[url];
    if (!hit) return { status: 404, json: null as T | null, headers: {} as Record<string, string> };
    return {
      status: hit.status,
      json: hit.json as T,
      headers: { 'content-type': 'application/json' } as Record<string, string>,
    };
  };
}

describe('R10-21 config-shaped checks are insufficient', () => {
  it('refuses to treat kid+issuer presence alone as JWKS/signing readiness (needs probe)', async () => {
    const key = await signingMaterial();
    // Config-shaped: kid && issuer would be true — but discovery/JWKS must still be probed.
    expect(Boolean(key.kid && key.issuer)).toBe(true);
    const discovery = await probeOidcDiscovery(standIn, {
      now,
      fetchJson: mockFetchJson({}),
    });
    expect(discovery.status).toBe('fail');
    expect(discovery.observations.recordExistenceInsufficient).toBe(true);
  });

  it('does not treat mere identity row counts as mapping success', () => {
    const result = probeCanonicalIdentityMappingConsistency(
      [{ sub: 'A', status: 'active' }],
      [
        { canonicalSub: 'MISSING', issuer: 'http://localhost:4400', subject: 'x', provider: 'cognito', status: 'active' },
        { canonicalSub: 'A', issuer: 'http://localhost:4400', subject: 'x', provider: 'cognito', status: 'active' },
        { canonicalSub: 'A', issuer: 'http://localhost:4400', subject: 'x', provider: 'cognito', status: 'active' },
      ],
      { now, mode: 'COEXISTENCE' },
    );
    expect(result.status).toBe('fail');
    expect(result.observations.orphanCount).toBe(1);
    expect(result.observations.consistencyChecked).toBe(true);
  });

  it('does not treat rollback snapshot COUNT as integrity', () => {
    const bad = {
      snapshotId: 'RBK-1',
      recordedAt: now.toISOString(),
      previousOperatingMode: 'COGNITO_ONLY' as const,
      previousPrimaryProvider: 'cognito' as const,
      previousConfigSchemaVersion: 1,
      previousTrustedIssuers: ['http://localhost:4400'],
      jobId: 'job-1',
      liveCutoverClaimed: true as unknown as false,
    };
    const result = probeRollbackSnapshotIntegrity([bad], {
      now,
      mode: 'MIGRATION_IN_PROGRESS',
      allowCognitoOnlyWithoutSnapshot: false,
    });
    expect(result.status).toBe('fail');
    expect(result.observations.recordExistenceInsufficient).toBe(true);
  });
});

describe('R10-21 non-destructive probe suite', () => {
  it('OIDC discovery + JWKS require reachable documents and issuer equality', async () => {
    const fetchJson = mockFetchJson({
      'http://localhost:4400/.well-known/openid-configuration': {
        status: 200,
        json: {
          issuer: 'http://localhost:4400',
          authorization_endpoint: 'http://localhost:4400/auth',
          token_endpoint: 'http://localhost:4400/token',
          jwks_uri: 'http://localhost:4400/jwks',
        },
      },
      'http://localhost:4400/jwks': {
        status: 200,
        json: { keys: [{ kid: 'r10-probe-kid', kty: 'RSA', alg: 'RS256', use: 'sig', n: 'x', e: 'AQAB' }] },
      },
    });
    const discovery = await probeOidcDiscovery(standIn, { fetchJson, now, provider: 'cognito' });
    expect(discovery.status).toBe('pass');
    const jwks = await probeTrustedJwks(standIn, {
      fetchJson,
      now,
      expectedKid: 'r10-probe-kid',
      jwksUriOverride: 'http://localhost:4400/jwks',
    });
    expect(jwks.status).toBe('pass');
    expect(jwks.observations.usableKeyCount).toBe(1);
  });

  it('signing-key usability signs and verifies a probe JWT without destructive ops', async () => {
    const key = await signingMaterial();
    const result = await probeSigningKeyUsability(key, { now });
    expect(result.status).toBe('pass');
    expect(result.observations.destructive).toBe(false);
  });

  it('client registration + authorized callbacks validate real redirect URIs', () => {
    const clients = [
      {
        clientId: 'kiorex-web',
        redirectUris: [],
        environments: {
          local: {
            redirectUris: ['http://localhost:5180/auth/callback'],
            postLogoutRedirectUris: ['http://localhost:5180/'],
          },
        },
      },
      {
        clientId: 'kiorex-mobile',
        grantTypes: ['authorization_code', 'refresh_token'],
        redirectUris: [],
        environments: {
          local: {
            redirectUris: ['kiorex://auth/callback', 'http://localhost:8081/auth/callback'],
            postLogoutRedirectUris: ['kiorex://auth/logout'],
          },
        },
      },
      {
        clientId: 'kiorly',
        grantTypes: ['authorization_code', 'refresh_token'],
        redirectUris: [],
        environments: {
          local: {
            redirectUris: ['kiorly://auth/callback', 'exp+kiorly://auth/callback'],
            postLogoutRedirectUris: ['kiorly://auth/logout'],
          },
        },
      },
    ];
    const reg = probeClientRegistrationValidity(clients, 'local', { now, allowInsecureLoopback: true });
    expect(reg.status).toBe('pass');
    const cb = probeAuthorizedCallbackConfiguration(clients, 'local', { now, allowInsecureLoopback: true });
    expect(cb.status).toBe('pass');

    const bad = probeAuthorizedCallbackConfiguration(
      [{ clientId: 'x', redirectUris: ['http://evil.example/callback'] }],
      'local',
      { now, allowInsecureLoopback: false },
    );
    expect(bad.status).toBe('fail');
  });

  it('isolated loopback stand-in falls back to in-process discovery/JWKS when HTTP self-probe fails', async () => {
    const key = await signingMaterial();
    const report = await runRecoveryReadinessProbes({
      binding: {
        configurationRevision: null,
        configurationDigest: null,
        provider: 'cognito',
        environment: 'local',
        market: 'EG',
        population: 'all',
        scope: { kind: 'environment', key: 'local' },
        recoveryPrincipal: '01RECOVERYPRINCIPAL000000001',
        transition: { from: null, to: 'COGNITO_ONLY' },
      },
      isolation: {
        deploymentEnvironment: 'local',
        processEnv: { KX_IDP_ISOLATED_ENV: '1', KX_IDP_SYNTHETIC_DATASET: '1' },
        keycloakCutover: 'off',
      },
      mode: 'COGNITO_ONLY',
      recovery: defaultAdminRecoveryConfig(),
      clients: [
        {
          clientId: 'kiorex-web',
          redirectUris: ['http://localhost:5180/auth/callback'],
          environments: {
            local: { redirectUris: ['http://localhost:5180/auth/callback'], postLogoutRedirectUris: ['http://localhost:5180/'] },
          },
        },
        {
          clientId: 'kiorex-mobile',
          grantTypes: ['authorization_code'],
          redirectUris: ['kiorex://auth/callback'],
          environments: { local: { redirectUris: ['kiorex://auth/callback'] } },
        },
      ],
      clientEnvironment: 'local',
      identities: [],
      bindings: [],
      rollbackSnapshots: [],
      signingKey: key,
      // Simulate CI self-probe failure (localhost → ::1 while process binds 127.0.0.1).
      fetchJson: mockFetchJson({}),
      revokeSessionsSynthetic: async () => ({ ok: true }),
      outboundPolicy: { allowHttp: true, allowPrivateHosts: ['localhost', '127.0.0.1'] },
      now,
    });
    expect(report.probes.find((p) => p.id === 'oidc_discovery')?.status).toBe('pass');
    expect(report.probes.find((p) => p.id === 'trusted_jwks_availability')?.status).toBe('pass');
    expect(report.probes.find((p) => p.id === 'oidc_discovery')?.observations.inProcessLocalStandIn).toBe(true);
    expect(report.probes.find((p) => p.id === 'client_registration_validity')?.status).toBe('pass');
    expect(report.probes.find((p) => p.id === 'authorized_callback_configuration')?.status).toBe('pass');
    expect(report.readiness.signingKeysAndClientsReady).toBe(true);
    expect(report.readiness.sessionInvalidationReady).toBe(true);
    expect(report.ok).toBe(true);
    expect(report.liveCutoverClaimed).toBe(false);
    expect(report.residuals.hostedPassClaimed).toBe(false);
  });

  it('session invalidation is blocked outside isolation and exercises synthetic revoke inside', async () => {
    const blocked = await probeSessionInvalidation({ isolationOk: false, now });
    expect(blocked.status).toBe('blocked');

    let called = false;
    const pass = await probeSessionInvalidation({
      isolationOk: true,
      now,
      revokeSessionsSynthetic: async () => {
        called = true;
        return { ok: true };
      },
    });
    expect(pass.status).toBe('pass');
    expect(called).toBe(true);
  });

  it('previous provider availability probes discovery, not row existence', async () => {
    const fetchJson = mockFetchJson({
      'http://localhost:4400/.well-known/openid-configuration': {
        status: 200,
        json: {
          issuer: 'http://localhost:4400',
          authorization_endpoint: 'http://localhost:4400/auth',
          token_endpoint: 'http://localhost:4400/token',
          jwks_uri: 'http://localhost:4400/jwks',
        },
      },
    });
    const result = await probePreviousProviderAvailability(
      [
        {
          id: 'IDPCFG-01PREVIOUSPROVIDERCFG00001',
          provider: 'cognito',
          revision: 1,
          state: 'SUPERSEDED',
          configDigest: 'abc',
          config: standIn,
        },
      ],
      {
        fetchJson,
        now,
        mode: 'COEXISTENCE',
        isolationOk: true,
      },
    );
    expect(result.status).toBe('pass');
    expect(result.observations.recordExistenceInsufficient).toBe(true);
  });

  it('runRecoveryReadinessProbes binds evidence and keeps FA-12 residual', async () => {
    const key = await signingMaterial();
    const fetchJson = mockFetchJson({
      'http://localhost:4400/.well-known/openid-configuration': {
        status: 200,
        json: {
          issuer: 'http://localhost:4400',
          authorization_endpoint: 'http://localhost:4400/auth',
          token_endpoint: 'http://localhost:4400/token',
          jwks_uri: 'http://localhost:4400/jwks',
        },
      },
      'http://localhost:4400/jwks': {
        status: 200,
        json: { keys: [{ ...key.publicJwk, kid: key.kid }] },
      },
    });
    const snap: RollbackConfigSnapshot = {
      snapshotId: 'RBK-ok',
      recordedAt: now.toISOString(),
      previousOperatingMode: 'COGNITO_ONLY',
      previousPrimaryProvider: 'cognito',
      previousConfigSchemaVersion: 1,
      previousTrustedIssuers: ['http://localhost:4400'],
      jobId: 'job-ok',
      liveCutoverClaimed: false,
    };
    const report = await runRecoveryReadinessProbes({
      binding: {
        configurationRevision: '3',
        configurationDigest: 'digest-r10',
        provider: 'cognito',
        environment: 'local',
        market: 'EG',
        population: 'all',
        scope: { kind: 'environment', key: 'local' },
        recoveryPrincipal: '01RECOVERYPRINCIPAL000000001',
        transition: { from: 'COGNITO_ONLY', to: 'COEXISTENCE' },
      },
      isolation: {
        deploymentEnvironment: 'local',
        processEnv: {
          KX_IDP_ISOLATED_ENV: '1',
          KX_IDP_SYNTHETIC_DATASET: '1',
        },
        keycloakCutover: 'off',
        liveRealUserMigration: false,
      },
      activeProvider: {
        id: 'IDPCFG-01ACTIVEPROVIDERCFG0000001',
        provider: 'cognito',
        revision: 3,
        state: 'ACTIVE',
        configDigest: 'digest-r10',
        config: standIn,
      },
      previousProviders: [],
      mode: 'COGNITO_ONLY',
      previousMode: null,
      recovery: defaultAdminRecoveryConfig(),
      clients: [
        {
          clientId: 'kiorex-web',
          redirectUris: ['http://localhost:5180/auth/callback'],
          environments: {
            local: { redirectUris: ['http://localhost:5180/auth/callback'], postLogoutRedirectUris: ['http://localhost:5180/'] },
          },
        },
      ],
      clientEnvironment: 'local',
      identities: [],
      bindings: [],
      rollbackSnapshots: [snap],
      signingKey: key,
      fetchJson,
      revokeSessionsSynthetic: async () => ({ ok: true }),
      outboundPolicy: { allowHttp: true, allowPrivateHosts: ['localhost', '127.0.0.1'] },
      now,
    });

    expect(report.liveCutoverClaimed).toBe(false);
    expect(report.realUserMigration).toBe(false);
    expect(report.residuals.fa12RecoveryPrincipalSeating).toBe('BLOCKED_FOUNDER');
    expect(report.residuals.hostedPassClaimed).toBe(false);
    expect(report.residuals.keycloakCutover).toBe('off');
    expect(report.binding.configurationDigest).toBe('digest-r10');
    expect(report.binding.policyRevision).toBe('r10-21-recovery-probes-v1');
    expect(report.binding.environment).toBe('local');
    expect(report.binding.market).toBe('EG');
    expect(report.binding.population).toBe('all');
    expect(report.binding.recoveryPrincipal).toBe('01RECOVERYPRINCIPAL000000001');
    expect(report.binding.timestamp).toBe(now.toISOString());
    expect(Date.parse(report.binding.expiration)).toBeGreaterThan(now.getTime());
    expect(report.probes.map((p) => p.id)).toEqual(
      expect.arrayContaining([
        'oidc_discovery',
        'trusted_jwks_availability',
        'signing_key_usability',
        'previous_provider_availability',
        'client_registration_validity',
        'authorized_callback_configuration',
        'canonical_identity_mapping_consistency',
        'rollback_snapshot_integrity',
        'session_invalidation',
        'recovery_principal_access',
        'authenticator_readiness',
        'workflow_viability',
      ]),
    );
    expect(report.ok).toBe(true);
    expect(report.readiness.signingKeysAndClientsReady).toBe(true);
    expect(report.readiness.sessionInvalidationReady).toBe(true);
  });

  it('fails closed when synthetic bootstrap flags are missing in shared/prod-like envs', async () => {
    const key = await signingMaterial();
    const report = await runRecoveryReadinessProbes({
      binding: {
        configurationRevision: null,
        configurationDigest: null,
        provider: 'cognito',
        environment: 'shared-test',
        market: 'EG',
        population: 'all',
        scope: { kind: 'environment', key: 'shared-test' },
        recoveryPrincipal: null,
        transition: { from: null, to: null },
      },
      isolation: {
        deploymentEnvironment: 'shared-test',
        processEnv: {},
        keycloakCutover: 'off',
      },
      mode: 'COGNITO_ONLY',
      recovery: defaultAdminRecoveryConfig(),
      clients: [{ clientId: 'x', redirectUris: ['https://example.com/cb'] }],
      clientEnvironment: 'production',
      identities: [],
      bindings: [],
      rollbackSnapshots: [],
      signingKey: key,
      fetchJson: mockFetchJson({}),
      now,
    });
    expect(report.isolationOk).toBe(false);
    expect(report.ok).toBe(false);
    expect(report.probes.find((p) => p.id === 'session_invalidation')?.status).toBe('blocked');
    expect(report.residuals.fa12RecoveryPrincipalSeating).toBe('BLOCKED_FOUNDER');
  });
});
