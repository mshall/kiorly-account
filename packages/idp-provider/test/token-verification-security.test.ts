/**
 * CLOSE-013 / FINAL-GAP-02 / IDP-I — token confusion prevention.
 * Wrong issuer / audience / realm / env / client / expired / unauthorized provider / signature must deny.
 * Do not weaken these assertions.
 */
import { describe, expect, it } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { CanonicalIdentityRegistry } from '../src/identity-mapping.js';
import {
  CoexistenceTokenError,
  CoexistenceTokenVerifier,
  type TrustedIssuerEntry,
} from '../src/token-verification.js';
import { verifyCoexistenceToken } from '../src/coexistence-verifier-factory.js';
import { defaultMultiProviderConfig } from '../src/config.js';
import type { IdpOperatingMode } from '../src/types.js';

type CryptoKeyPairKeys = Awaited<ReturnType<typeof generateKeyPair>>;

const COGNITO_ISS = 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_POOL';
const KEYCLOAK_ISS = 'https://account.eg.kiorly.com/realms/kiorly-consumer';
const OTHER_REALM_ISS = 'https://account.eg.kiorly.com/realms/other-realm';
const STAGING_COGNITO_ISS = 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_STAGING';

async function pair() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  return { publicKey, privateKey, jwk: await exportJWK(publicKey) };
}

function entry(
  issuer: string,
  provider: 'cognito' | 'keycloak',
  publicKey: CryptoKeyPairKeys['publicKey'],
  audiences = ['kiorex-api'],
  paused = false,
): TrustedIssuerEntry {
  return { issuer, provider, audiences, getKey: async () => publicKey, paused };
}

async function mint(
  privateKey: CryptoKeyPairKeys['privateKey'],
  claims: Record<string, unknown>,
  opts: { iss: string; sub: string; aud?: string | string[]; exp?: string | number; alg?: string },
) {
  let jwt = new SignJWT(claims)
    .setProtectedHeader({ alg: opts.alg ?? 'RS256' })
    .setIssuer(opts.iss)
    .setSubject(opts.sub)
    .setIssuedAt();
  if (opts.aud !== undefined) jwt = jwt.setAudience(opts.aud);
  return jwt.setExpirationTime(opts.exp ?? '1h').sign(privateKey);
}

function bind(registry: CanonicalIdentityRegistry, issuer: string, subject: string, provider: 'cognito' | 'keycloak') {
  const identity = registry.createIdentity();
  registry.linkBinding(identity.sub, { issuer, subject, provider, status: 'active' });
  return identity;
}

function verifier(mode: IdpOperatingMode, issuers: TrustedIssuerEntry[], registry: CanonicalIdentityRegistry) {
  return new CoexistenceTokenVerifier({ mode, issuers, bindings: registry });
}

describe('CoexistenceTokenVerifier security matrix (FINAL-GAP-02)', () => {
  it('rejects wrong issuer (not on trusted allow-list)', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await mint(privateKey, { client_id: 'kiorex-api', token_use: 'access' }, { iss: STAGING_COGNITO_ISS, sub: 'u1', aud: 'kiorex-api' });
    await expect(verifier('COEXISTENCE', [entry(COGNITO_ISS, 'cognito', publicKey)], registry).verify(token)).rejects.toMatchObject({
      code: 'ISSUER_REJECTED',
    });
  });

  it('rejects wrong audience / client', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await mint(privateKey, { client_id: 'evil-client', token_use: 'access' }, { iss: COGNITO_ISS, sub: 'u1', aud: 'evil-aud' });
    // FINAL-SEC-03: client_id and aud are separate — wrong client fails closed as CLIENT_REJECTED.
    await expect(verifier('COEXISTENCE', [entry(COGNITO_ISS, 'cognito', publicKey)], registry).verify(token)).rejects.toMatchObject({
      code: 'CLIENT_REJECTED',
    });
  });

  it('rejects wrong Keycloak realm (issuer path differs)', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, KEYCLOAK_ISS, 'u1', 'keycloak');
    const token = await mint(privateKey, {}, { iss: OTHER_REALM_ISS, sub: 'u1', aud: 'kiorex-api' });
    await expect(
      verifier('COEXISTENCE', [entry(KEYCLOAK_ISS, 'keycloak', publicKey), entry(COGNITO_ISS, 'cognito', publicKey)], registry).verify(token),
    ).rejects.toMatchObject({ code: 'ISSUER_REJECTED' });
  });

  it('rejects cross-environment issuer even when signature would verify under another env key', async () => {
    const a = await pair();
    const b = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, STAGING_COGNITO_ISS, 'u1', 'cognito');
    // Token minted for staging issuer; production-only allow-list must refuse.
    const token = await mint(b.privateKey, { client_id: 'kiorex-api', token_use: 'access' }, { iss: STAGING_COGNITO_ISS, sub: 'u1', aud: 'kiorex-api' });
    await expect(verifier('COGNITO_ONLY', [entry(COGNITO_ISS, 'cognito', a.publicKey)], registry).verify(token)).rejects.toMatchObject({
      code: 'ISSUER_REJECTED',
    });
  });

  it('rejects expired tokens', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await mint(
      privateKey,
      { client_id: 'kiorex-api', token_use: 'access' },
      { iss: COGNITO_ISS, sub: 'u1', aud: 'kiorex-api', exp: Math.floor(Date.now() / 1000) - 120 },
    );
    await expect(verifier('COGNITO_ONLY', [entry(COGNITO_ISS, 'cognito', publicKey)], registry).verify(token)).rejects.toMatchObject({
      code: 'TOKEN_EXPIRED',
    });
  });

  it('rejects unauthorized provider for operating mode (Keycloak under COGNITO_ONLY)', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, KEYCLOAK_ISS, 'u1', 'keycloak');
    const token = await mint(privateKey, {}, { iss: KEYCLOAK_ISS, sub: 'u1', aud: 'kiorex-api' });
    await expect(
      verifier('COGNITO_ONLY', [entry(KEYCLOAK_ISS, 'keycloak', publicKey), entry(COGNITO_ISS, 'cognito', publicKey)], registry).verify(token),
    ).rejects.toMatchObject({ code: 'ISSUER_NOT_ROUTABLE_IN_MODE' });
  });

  it('rejects Cognito under KEYCLOAK_ONLY (no insecure fallback)', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await mint(privateKey, { client_id: 'kiorex-api', token_use: 'access' }, { iss: COGNITO_ISS, sub: 'u1', aud: 'kiorex-api' });
    await expect(
      verifier('KEYCLOAK_ONLY', [entry(KEYCLOAK_ISS, 'keycloak', publicKey), entry(COGNITO_ISS, 'cognito', publicKey)], registry).verify(token),
    ).rejects.toMatchObject({ code: 'ISSUER_NOT_ROUTABLE_IN_MODE' });
  });

  it('rejects bad signature (wrong JWKS key for trusted issuer)', async () => {
    const trusted = await pair();
    const attacker = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await mint(attacker.privateKey, { client_id: 'kiorex-api', token_use: 'access' }, { iss: COGNITO_ISS, sub: 'u1', aud: 'kiorex-api' });
    await expect(verifier('COGNITO_ONLY', [entry(COGNITO_ISS, 'cognito', trusted.publicKey)], registry).verify(token)).rejects.toMatchObject({
      code: 'SIGNATURE_INVALID',
    });
  });

  it('rejects alg none / HS256', async () => {
    const { publicKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    // Compact JWS with alg=none (header.payload.)
    const header = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const payload = Buffer.from(
      JSON.stringify({ iss: COGNITO_ISS, sub: 'u1', aud: 'kiorex-api', exp: Math.floor(Date.now() / 1000) + 3600 }),
    ).toString('base64url');
    const noneToken = `${header}.${payload}.`;
    await expect(verifier('COGNITO_ONLY', [entry(COGNITO_ISS, 'cognito', publicKey)], registry).verify(noneToken)).rejects.toMatchObject({
      code: 'ALG_REJECTED',
    });
  });

  it('accepts Cognito under COGNITO_ONLY and both under COEXISTENCE', async () => {
    const cog = await pair();
    const kc = await pair();
    const registry = new CanonicalIdentityRegistry();
    const cId = bind(registry, COGNITO_ISS, 'cog-1', 'cognito');
    const kId = bind(registry, KEYCLOAK_ISS, 'kc-1', 'keycloak');
    const cognitoTok = await mint(cog.privateKey, { client_id: 'kiorex-api', token_use: 'access' }, { iss: COGNITO_ISS, sub: 'cog-1', aud: 'kiorex-api' });
    const kcTok = await mint(kc.privateKey, {}, { iss: KEYCLOAK_ISS, sub: 'kc-1', aud: 'kiorex-api' });
    const issuers = [entry(COGNITO_ISS, 'cognito', cog.publicKey), entry(KEYCLOAK_ISS, 'keycloak', kc.publicKey)];
    const onlyCog = await verifier('COGNITO_ONLY', issuers, registry).verify(cognitoTok, { tokenUse: 'access' });
    expect(onlyCog.canonicalSub).toBe(cId.sub);
    await expect(verifier('COGNITO_ONLY', issuers, registry).verify(kcTok)).rejects.toBeInstanceOf(CoexistenceTokenError);
    const both = await verifier('COEXISTENCE', issuers, registry).verify(kcTok);
    expect(both.canonicalSub).toBe(kId.sub);
  });

  it('verifyCoexistenceToken factory respects mode + disabled Keycloak (cutover OFF)', async () => {
    const cog = await pair();
    const registry = new CanonicalIdentityRegistry();
    const identity = bind(registry, 'http://localhost:4400', 'local-1', 'cognito');
    const cfg = defaultMultiProviderConfig();
    const token = await mint(
      cog.privateKey,
      { client_id: 'kiorex-api', token_use: 'access' },
      { iss: 'http://localhost:4400', sub: 'local-1', aud: 'kiorex-api' },
    );
    const out = await verifyCoexistenceToken(
      token,
      {
        mode: 'COGNITO_ONLY',
        cfg,
        environment: 'local',
        bindings: registry,
        getKeyForIssuer: () => async () => cog.publicKey,
      },
      { tokenUse: 'access' },
    );
    expect(out.canonicalSub).toBe(identity.sub);
    expect(out.provider).toBe('cognito');
    // Keycloak issuer is registered but disabled in default config — not trusted via factory.
    const kc = await pair();
    const kcTok = await mint(kc.privateKey, {}, { iss: 'http://127.0.0.1:8088/realms/kiorly-consumer', sub: 'x', aud: 'kiorex-api' });
    await expect(
      verifyCoexistenceToken(kcTok, {
        mode: 'COEXISTENCE',
        cfg,
        environment: 'local',
        bindings: registry,
        getKeyForIssuer: () => async () => kc.publicKey,
      }),
    ).rejects.toMatchObject({ code: 'ISSUER_REJECTED' });
  });

  it('does not silently fall over to another provider after failure', async () => {
    const cog = await pair();
    const kc = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    bind(registry, KEYCLOAK_ISS, 'u1', 'keycloak');
    // Bad Cognito signature under COEXISTENCE — must throw, not accept a Keycloak token instead.
    const bad = await mint(kc.privateKey, { client_id: 'kiorex-api', token_use: 'access' }, { iss: COGNITO_ISS, sub: 'u1', aud: 'kiorex-api' });
    await expect(
      verifier('COEXISTENCE', [entry(COGNITO_ISS, 'cognito', cog.publicKey), entry(KEYCLOAK_ISS, 'keycloak', kc.publicKey)], registry).verify(bad),
    ).rejects.toMatchObject({ code: 'SIGNATURE_INVALID' });
  });
});
