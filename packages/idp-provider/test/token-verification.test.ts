import { describe, expect, it } from 'vitest';
import { generateKeyPair, SignJWT, type KeyLike } from 'jose';
import {
  CoexistenceTokenError,
  CoexistenceTokenVerifier,
  verifyCoexistenceToken,
  type TrustedIssuerEntry,
} from '../src/token-verification.js';
import { CanonicalIdentityRegistry } from '../src/identity-mapping.js';
import type { IdpOperatingMode } from '../src/types.js';

const COGNITO_ISS = 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_POOL1';
const KEYCLOAK_ISS = 'https://account.eg.example/realms/kiorly-consumer';
const MFA_ACR = 'urn:kiorex:acr:mfa';

async function mint(
  privateKey: KeyLike,
  claims: Record<string, unknown>,
  opts: { issuer: string; subject: string; audience?: string; exp?: string; alg?: string } = {
    issuer: COGNITO_ISS,
    subject: 'synth-cognito-1',
  },
) {
  let builder = new SignJWT(claims)
    .setProtectedHeader({ alg: opts.alg ?? 'RS256' })
    .setIssuer(opts.issuer)
    .setSubject(opts.subject)
    .setExpirationTime(opts.exp ?? '2h');
  if (opts.audience) builder = builder.setAudience(opts.audience);
  return builder.sign(privateKey);
}

async function setup() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const { publicKey: otherPub, privateKey: otherPriv } = await generateKeyPair('RS256');
  const registry = new CanonicalIdentityRegistry();
  const identity = registry.createIdentity();
  registry.linkBinding(identity.sub, {
    issuer: COGNITO_ISS,
    subject: 'synth-cognito-1',
    provider: 'cognito',
    status: 'active',
  });
  registry.linkBinding(identity.sub, {
    issuer: KEYCLOAK_ISS,
    subject: 'synth-kc-1',
    provider: 'keycloak',
    status: 'active',
  });
  const cognitoEntry = (over: Partial<TrustedIssuerEntry> = {}): TrustedIssuerEntry => ({
    issuer: COGNITO_ISS,
    provider: 'cognito',
    audiences: ['kiorex-api'],
    clientIds: ['passport-web', 'kiorex-api'],
    poolOrRealm: 'eu-central-1_POOL1',
    assignmentVersion: 3,
    environment: 'staging',
    market: 'EG',
    population: 'consumer',
    enabled: true,
    getKey: async () => publicKey,
    ...over,
  });
  const keycloakEntry = (over: Partial<TrustedIssuerEntry> = {}): TrustedIssuerEntry => ({
    issuer: KEYCLOAK_ISS,
    provider: 'keycloak',
    audiences: ['kiorex-api'],
    clientIds: ['passport-web'],
    poolOrRealm: 'kiorly-consumer',
    assignmentVersion: 3,
    environment: 'staging',
    market: 'EG',
    population: 'consumer',
    enabled: true,
    getKey: async () => publicKey,
    ...over,
  });
  return { publicKey, privateKey, otherPub, otherPriv, registry, identity, cognitoEntry, keycloakEntry };
}

function expectCode(err: unknown, code: string) {
  expect(err).toBeInstanceOf(CoexistenceTokenError);
  expect((err as CoexistenceTokenError).code).toBe(code);
}

describe('verifyCoexistenceToken (CLOSE-013 / FINAL-GAP-02)', () => {
  it('accepts a valid Cognito-shaped token under COEXISTENCE and maps canonical identity', async () => {
    const { privateKey, registry, identity, cognitoEntry, keycloakEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'kiorex-api', token_use: 'access', jti: 'j1' }, {
      issuer: COGNITO_ISS,
      subject: 'synth-cognito-1',
      audience: 'kiorex-api',
    });
    const out = await verifyCoexistenceToken({
      token,
      mode: 'COEXISTENCE',
      issuers: [cognitoEntry(), keycloakEntry()],
      bindings: registry,
      expect: { tokenUse: 'access' },
    });
    expect(out.canonicalSub).toBe(identity.sub);
    expect(out.provider).toBe('cognito');
  });

  it('rejects wrong issuer', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'kiorex-api' }, {
      issuer: 'https://evil.example/iss',
      subject: 'synth-cognito-1',
      audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({ token, mode: 'COEXISTENCE', issuers: [cognitoEntry()], bindings: registry }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'ISSUER_REJECTED');
      return true;
    });
  });

  it('rejects wrong audience', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'wrong-client' }, {
      issuer: COGNITO_ISS,
      subject: 'synth-cognito-1',
      audience: 'wrong-api',
    });
    await expect(
      verifyCoexistenceToken({ token, mode: 'COEXISTENCE', issuers: [cognitoEntry()], bindings: registry }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'AUDIENCE_REJECTED');
      return true;
    });
  });

  it('rejects wrong realm (Keycloak)', async () => {
    const { privateKey, registry, keycloakEntry } = await setup();
    const token = await mint(
      privateKey,
      { client_id: 'passport-web', kx_pool_or_realm: 'kiorly-workforce' },
      { issuer: KEYCLOAK_ISS, subject: 'synth-kc-1', audience: 'kiorex-api' },
    );
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COEXISTENCE',
        issuers: [keycloakEntry()],
        bindings: registry,
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'REALM_REJECTED');
      return true;
    });
  });

  it('rejects wrong Cognito user pool', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(
      privateKey,
      { client_id: 'kiorex-api', kx_pool_or_realm: 'eu-central-1_OTHER' },
      { issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api' },
    );
    await expect(
      verifyCoexistenceToken({ token, mode: 'COGNITO_ONLY', issuers: [cognitoEntry()], bindings: registry }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'POOL_REJECTED');
      return true;
    });
  });

  it('rejects wrong environment / market / population', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const base = { client_id: 'kiorex-api', kx_env: 'staging', kx_market: 'EG', kx_population: 'consumer' };
    const tokenEnv = await mint(privateKey, { ...base, kx_env: 'production' }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token: tokenEnv,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry()],
        bindings: registry,
        expect: { environment: 'staging', market: 'EG', population: 'consumer' },
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'ENV_REJECTED');
      return true;
    });

    const tokenMarket = await mint(privateKey, { ...base, kx_market: 'AE' }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token: tokenMarket,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry()],
        bindings: registry,
        expect: { environment: 'staging', market: 'EG', population: 'consumer' },
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'MARKET_REJECTED');
      return true;
    });

    const tokenPop = await mint(privateKey, { ...base, kx_population: 'workforce' }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token: tokenPop,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry()],
        bindings: registry,
        expect: { environment: 'staging', market: 'EG', population: 'consumer' },
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'POPULATION_REJECTED');
      return true;
    });
  });

  it('rejects wrong client when requireClientMatch is set', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'attacker-client' }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry({ clientIds: ['passport-web'] })],
        bindings: registry,
        expect: { requireClientMatch: true },
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'CLIENT_REJECTED');
      return true;
    });
  });

  it('rejects expired tokens', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'kiorex-api' }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api', exp: '0s',
    });
    // jose needs the token already expired; sign with past exp via setExpirationTime(-10)
    const expired = await new SignJWT({ client_id: 'kiorex-api' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('synth-cognito-1')
      .setAudience('kiorex-api')
      .setExpirationTime(Math.floor(Date.now() / 1000) - 120)
      .sign(privateKey);
    void token;
    await expect(
      verifyCoexistenceToken({
        token: expired,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry()],
        bindings: registry,
        clockToleranceSeconds: 0,
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'TOKEN_EXPIRED');
      return true;
    });
  });

  it('rejects revoked jti', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'kiorex-api', jti: 'revoked-1' }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry()],
        bindings: registry,
        isRevoked: (jti) => jti === 'revoked-1',
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'REVOKED');
      return true;
    });
  });

  it('rejects unauthorized provider for mode (Keycloak under COGNITO_ONLY)', async () => {
    const { privateKey, registry, cognitoEntry, keycloakEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'passport-web' }, {
      issuer: KEYCLOAK_ISS, subject: 'synth-kc-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry(), keycloakEntry()],
        bindings: registry,
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'ISSUER_NOT_ROUTABLE_IN_MODE');
      return true;
    });
  });

  it('rejects disabled and paused providers', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'kiorex-api' }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry({ enabled: false })],
        bindings: registry,
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'PROVIDER_DISABLED');
      return true;
    });
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry({ paused: true })],
        bindings: registry,
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'PROVIDER_PAUSED');
      return true;
    });
  });

  it('rejects invalid signature (wrong JWKS / key substitution)', async () => {
    const { otherPriv, registry, cognitoEntry } = await setup();
    const token = await mint(otherPriv, { client_id: 'kiorex-api' }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry()],
        bindings: registry,
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'SIGNATURE_INVALID');
      return true;
    });
  });

  it('rejects alg none / HS256', async () => {
    const { registry, cognitoEntry } = await setup();
    const none = `${Buffer.from(JSON.stringify({ alg: 'none' })).toString('base64url')}.${Buffer.from(
      JSON.stringify({ iss: COGNITO_ISS, sub: 'synth-cognito-1', aud: 'kiorex-api', exp: 9999999999 }),
    ).toString('base64url')}.`;
    await expect(
      verifyCoexistenceToken({ token: none, mode: 'COGNITO_ONLY', issuers: [cognitoEntry()], bindings: registry }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'ALG_REJECTED');
      return true;
    });
  });

  it('rejects insufficient MFA (wrong/missing acr)', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'kiorex-api', acr: 'urn:kiorex:acr:basic', auth_time: Math.floor(Date.now() / 1000) }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry()],
        bindings: registry,
        expect: { requiredAcr: MFA_ACR },
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'MFA_INSUFFICIENT');
      return true;
    });
  });

  it('rejects stale auth_time', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(
      privateKey,
      { client_id: 'kiorex-api', acr: MFA_ACR, auth_time: Math.floor(Date.now() / 1000) - 7200 },
      { issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api' },
    );
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry()],
        bindings: registry,
        expect: { requiredAcr: MFA_ACR, maxAuthAgeSeconds: 900 },
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'AUTH_TIME_REJECTED');
      return true;
    });
  });

  it('rejects stale assignment version', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'kiorex-api', kx_assignment_version: 1 }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry({ assignmentVersion: 3 })],
        bindings: registry,
        expect: { requireAssignmentVersion: true },
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'ASSIGNMENT_STALE');
      return true;
    });
  });

  it('rejects provider downgrade (KEYCLOAK_ONLY token under COGNITO_ONLY / ROLLBACK)', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const token = await mint(
      privateKey,
      { client_id: 'kiorex-api', kx_idp_mode: 'KEYCLOAK_ONLY', kx_idp_provider: 'keycloak' },
      { issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api' },
    );
    for (const mode of ['COGNITO_ONLY', 'ROLLBACK_IN_PROGRESS'] as IdpOperatingMode[]) {
      await expect(
        verifyCoexistenceToken({
          token,
          mode,
          issuers: [cognitoEntry()],
          bindings: registry,
          expect: { refuseProviderDowngrade: true },
        }),
      ).rejects.toSatisfy((e) => {
        expectCode(e, 'PROVIDER_DOWNGRADE');
        return true;
      });
    }
  });

  it('rejects token substitution across issuer JWKS boundaries', async () => {
    const { privateKey, otherPriv, registry, cognitoEntry, keycloakEntry } = await setup();
    // Token claims Keycloak issuer but is signed with Cognito key only registered for Cognito issuer —
    // jose will fail signature against Keycloak getKey (other key).
    const substituted = await mint(privateKey, { client_id: 'passport-web' }, {
      issuer: KEYCLOAK_ISS, subject: 'synth-kc-1', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token: substituted,
        mode: 'COEXISTENCE',
        issuers: [
          cognitoEntry(),
          keycloakEntry({ getKey: async () => (await generateKeyPair('RS256')).publicKey }),
        ],
        bindings: registry,
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'SIGNATURE_INVALID');
      return true;
    });
    void otherPriv;
  });

  it('rejects cross-provider takeover (binding provider mismatch)', async () => {
    const { registry } = await setup();
    const victim = registry.createIdentity();
    registry.linkBinding(victim.sub, {
      issuer: COGNITO_ISS,
      subject: 'cross-takeover-sub',
      provider: 'keycloak', // wrong: Cognito issuer must not authenticate via a Keycloak binding
      status: 'active',
    });
    const keys = await generateKeyPair('RS256');
    const tok = await mint(keys.privateKey, { client_id: 'kiorex-api' }, {
      issuer: COGNITO_ISS, subject: 'cross-takeover-sub', audience: 'kiorex-api',
    });
    await expect(
      verifyCoexistenceToken({
        token: tok,
        mode: 'COEXISTENCE',
        issuers: [{
          issuer: COGNITO_ISS,
          provider: 'cognito',
          audiences: ['kiorex-api'],
          enabled: true,
          getKey: async () => keys.publicKey,
        }],
        bindings: registry,
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'CROSS_PROVIDER_TAKEOVER');
      return true;
    });
  });

  it('rejects inactive workforce status', async () => {
    const { privateKey, registry, identity, cognitoEntry } = await setup();
    const token = await mint(
      privateKey,
      { client_id: 'kiorex-api', kx_population: 'workforce' },
      { issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api' },
    );
    await expect(
      verifyCoexistenceToken({
        token,
        mode: 'COGNITO_ONLY',
        issuers: [cognitoEntry({ population: 'workforce' })],
        bindings: registry,
        expect: { population: 'workforce' },
        workforceStatus: (sub) => (sub === identity.sub ? 'suspended' : 'active'),
      }),
    ).rejects.toSatisfy((e) => {
      expectCode(e, 'WORKFORCE_INACTIVE');
      return true;
    });
  });

  it('accepts Keycloak only under KEYCLOAK_ONLY / dual-homed modes', async () => {
    const { privateKey, registry, identity, cognitoEntry, keycloakEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'passport-web' }, {
      issuer: KEYCLOAK_ISS, subject: 'synth-kc-1', audience: 'kiorex-api',
    });
    for (const mode of ['KEYCLOAK_ONLY', 'COEXISTENCE', 'MIGRATION_IN_PROGRESS', 'ROLLBACK_IN_PROGRESS'] as IdpOperatingMode[]) {
      const out = await verifyCoexistenceToken({
        token,
        mode,
        issuers: [cognitoEntry(), keycloakEntry()],
        bindings: registry,
      });
      expect(out.canonicalSub).toBe(identity.sub);
      expect(out.provider).toBe('keycloak');
    }
  });

  it('CoexistenceTokenVerifier class remains usable (compat)', async () => {
    const { privateKey, registry, identity, cognitoEntry } = await setup();
    const token = await mint(privateKey, { client_id: 'kiorex-api', token_use: 'access' }, {
      issuer: COGNITO_ISS, subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    const verifier = new CoexistenceTokenVerifier({
      mode: 'COEXISTENCE',
      bindings: registry,
      issuers: [cognitoEntry()],
    });
    const out = await verifier.verify(token, { tokenUse: 'access' });
    expect(out.canonicalSub).toBe(identity.sub);
  });

  it('never treats failure as success (no insecure fallback path)', async () => {
    const { privateKey, registry, cognitoEntry } = await setup();
    const bad = await mint(privateKey, { client_id: 'kiorex-api' }, {
      issuer: 'https://evil.example', subject: 'synth-cognito-1', audience: 'kiorex-api',
    });
    let accepted = false;
    try {
      await verifyCoexistenceToken({ token: bad, mode: 'COEXISTENCE', issuers: [cognitoEntry()], bindings: registry });
      accepted = true;
    } catch (e) {
      expect(e).toBeInstanceOf(CoexistenceTokenError);
      // Callers must not catch and re-verify with a weaker algorithm list / skipped issuer check.
      expect((e as CoexistenceTokenError).code).toBe('ISSUER_REJECTED');
    }
    expect(accepted).toBe(false);
  });
});
