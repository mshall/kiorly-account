import { describe, expect, it, vi } from 'vitest';
import {
  createCognitoIsolatedAdminClient,
  createKeycloakIsolatedAdminClient,
  REAL_USER_MIGRATION_GATE,
} from '../src/adapters/admin/index.js';
import { MigrationEngine } from '../src/migration/engine.js';

const COGNITO_ISSUER = 'http://localhost:4400';
const KEYCLOAK_ISSUER = 'http://127.0.0.1:8088/realms/kiorly-consumer';

type FetchFn = typeof fetch;

describe('Isolated env Admin API paths (synthetic only)', () => {
  it('calls Cognito AdminCreateUser shape without transferring credentials', async () => {
    const fetchImpl = vi.fn<FetchFn>(async () => new Response(null, { status: 200 }));
    const client = createCognitoIsolatedAdminClient({
      isolatedEnv: true,
      adminBaseUrl: 'https://cognito-idp.eu-central-1.amazonaws.com',
      adminTokenRef: 'env:KX_COGNITO_ADMIN_TOKEN',
      userPoolId: 'eu-central-1_TESTPOOL',
      resolveSecretRef: async () => 'test-token',
      fetchImpl,
    });

    const result = await client.provisionSynthetic({
      canonicalSub: 'syn-admin-1',
      providerSubjectHint: 'synth-cognito-syn-admin-1',
      email: 'synth@example.test',
    });
    expect(result.credentialsTransferred).toBe(false);
    expect(result.providerSubject).toBe('synth-cognito-syn-admin-1');
    expect(fetchImpl).toHaveBeenCalledOnce();
    const init = fetchImpl.mock.calls[0]?.[1];
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(String(headers['x-amz-target'])).toContain('AdminCreateUser');
    expect(String(init?.body ?? '')).not.toMatch(/TemporaryPassword|Password|Secret/i);
  });

  it('calls Keycloak Admin createUser shape without credentials array', async () => {
    const fetchImpl = vi.fn<FetchFn>(
      async () =>
        new Response(null, {
          status: 201,
          headers: { location: 'http://127.0.0.1:8088/admin/realms/kiorly-consumer/users/synth-kc-1' },
        }),
    );
    const client = createKeycloakIsolatedAdminClient({
      isolatedEnv: true,
      adminBaseUrl: 'http://127.0.0.1:8088',
      realm: 'kiorly-consumer',
      adminTokenRef: 'env:KX_KEYCLOAK_ADMIN_TOKEN',
      resolveSecretRef: async () => 'test-token',
      fetchImpl,
    });
    const result = await client.provisionSynthetic({
      canonicalSub: 'syn-kc-1',
      providerSubjectHint: 'synth-keycloak-syn-kc-1',
    });
    expect(result.providerSubject).toBe('synth-kc-1');
    expect(result.credentialsTransferred).toBe(false);
    const body = String(fetchImpl.mock.calls[0]?.[1]?.body ?? '');
    expect(body).not.toContain('"credentials"');
  });

  it('refuses real-user admin provision (BLOCKED_FOUNDER)', async () => {
    const client = createCognitoIsolatedAdminClient({
      isolatedEnv: true,
      adminBaseUrl: 'https://cognito-idp.eu-central-1.amazonaws.com',
      adminTokenRef: 'env:KX_COGNITO_ADMIN_TOKEN',
      userPoolId: 'eu-central-1_TESTPOOL',
      resolveSecretRef: async () => 'test-token',
      fetchImpl: (async () => new Response(null, { status: 200 })) as FetchFn,
    });
    await expect(
      client.provisionSynthetic({
        canonicalSub: 'person-1',
        providerSubjectHint: 'real-user-sub',
        isRealUser: true,
      }),
    ).rejects.toThrow(new RegExp(REAL_USER_MIGRATION_GATE));
  });

  it('wires isolated admin client into MigrationEngine for synthetic provision', async () => {
    const fetchImpl = vi.fn<FetchFn>(async () => new Response(null, { status: 200 }));
    const admin = createKeycloakIsolatedAdminClient({
      isolatedEnv: true,
      adminBaseUrl: 'http://127.0.0.1:8088',
      realm: 'kiorly-consumer',
      adminTokenRef: 'env:KX_KEYCLOAK_ADMIN_TOKEN',
      resolveSecretRef: async () => 'test-token',
      fetchImpl,
    });
    const eng = new MigrationEngine({
      targetIssuers: { cognito: COGNITO_ISSUER, keycloak: KEYCLOAK_ISSUER },
      targetAdminClient: admin,
    });
    const accounts = [
      {
        canonicalSub: 'syn-wired-1',
        kind: 'federated' as const,
        sourceProvider: 'cognito' as const,
        sourceIssuer: COGNITO_ISSUER,
        sourceSubject: 'synth-cognito-syn-wired-1',
        hasPassword: false,
        hasTotp: false,
        hasPasskey: false,
        isRealUser: false,
      },
    ];
    const job = await eng.createJob({
      sourceProvider: 'cognito',
      targetProvider: 'keycloak',
      accounts,
    });
    const done = await eng.runBatch(job.id, accounts);
    expect(done.items[0]?.status).toBe('migrated');
    expect(fetchImpl).toHaveBeenCalled();
    expect(
      (await eng.lifecycle.getState('keycloak', done.items[0]!.targetSubject!))?.status,
    ).toBe('active');
  });
});
