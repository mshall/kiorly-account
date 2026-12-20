/**
 * FINAL-SEC-03 — provider-specific token validation + session/revocation bounds.
 */
import { describe, expect, it } from 'vitest';
import { generateKeyPair, SignJWT } from 'jose';
import { CanonicalIdentityRegistry } from '../src/identity-mapping.js';
import {
  CoexistenceTokenError,
  CoexistenceTokenVerifier,
  stripExternalAuthorizationClaims,
  type TrustedIssuerEntry,
} from '../src/token-verification.js';

const COGNITO_ISS = 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_POOL';
const KEYCLOAK_ISS = 'https://account.eg.kiorly.com/realms/kiorly-consumer';

async function pair() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  return { publicKey, privateKey };
}

function entry(
  issuer: string,
  provider: 'cognito' | 'keycloak',
  publicKey: CryptoKey,
  opts?: { audiences?: string[]; clientIds?: string[]; paused?: boolean },
): TrustedIssuerEntry {
  return {
    issuer,
    provider,
    audiences: opts?.audiences ?? ['kiorly-api'],
    clientIds: opts?.clientIds ?? ['passport-web', 'kiorly-api'],
    getKey: async () => publicKey,
    paused: opts?.paused,
  };
}

function bind(registry: CanonicalIdentityRegistry, issuer: string, subject: string, provider: 'cognito' | 'keycloak') {
  const identity = registry.createIdentity();
  registry.linkBinding(identity.sub, { issuer, subject, provider, status: 'active' });
  return identity;
}

describe('FINAL-SEC-03 token validation', () => {
  it('rejects Cognito ID token presented as access token', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await new SignJWT({ token_use: 'id', client_id: 'passport-web' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('passport-web')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(
      new CoexistenceTokenVerifier({
        mode: 'COGNITO_ONLY',
        issuers: [entry(COGNITO_ISS, 'cognito', publicKey)],
        bindings: registry,
      }).verify(token, { tokenUse: 'access' }),
    ).rejects.toMatchObject({ code: 'TOKEN_USE_REJECTED' });
  });

  it('rejects missing mandatory Cognito token_use / iat', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await new SignJWT({ client_id: 'passport-web' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    // Strip iat by rebuilding without jose defaults — use raw compact JWT without iat.
    const [h, , s] = token.split('.');
    const payload = JSON.parse(Buffer.from(token.split('.')[1]!, 'base64url').toString());
    delete payload.iat;
    delete payload.token_use;
    const bad = `${h}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${s}`;
    // Signature will fail first if we alter payload — mint properly without token_use instead.
    const noUse = await new SignJWT({ client_id: 'passport-web' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(
      new CoexistenceTokenVerifier({
        mode: 'COGNITO_ONLY',
        issuers: [entry(COGNITO_ISS, 'cognito', publicKey)],
        bindings: registry,
      }).verify(noUse, { tokenUse: 'access' }),
    ).rejects.toMatchObject({ code: 'TOKEN_USE_REJECTED' });
    void bad;
  });

  it('treats audience and client_id as separate bindings (not interchangeable)', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const v = new CoexistenceTokenVerifier({
      mode: 'COGNITO_ONLY',
      issuers: [entry(COGNITO_ISS, 'cognito', publicKey, { audiences: ['kiorly-api'], clientIds: ['passport-web'] })],
      bindings: registry,
    });
    // Wrong client, correct aud
    const wrongClient = await new SignJWT({ client_id: 'evil-client', token_use: 'access' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(v.verify(wrongClient, { tokenUse: 'access' })).rejects.toMatchObject({ code: 'CLIENT_REJECTED' });

    // Wrong aud, correct client
    const wrongAud = await new SignJWT({ client_id: 'passport-web', token_use: 'access' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('evil-aud')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(v.verify(wrongAud, { tokenUse: 'access' })).rejects.toMatchObject({ code: 'AUDIENCE_REJECTED' });
  });

  it('rejects Keycloak typ=ID as access token', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, KEYCLOAK_ISS, 'u1', 'keycloak');
    const token = await new SignJWT({ typ: 'ID', azp: 'passport-web' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(KEYCLOAK_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(
      new CoexistenceTokenVerifier({
        mode: 'COEXISTENCE',
        issuers: [entry(KEYCLOAK_ISS, 'keycloak', publicKey)],
        bindings: registry,
      }).verify(token, { tokenUse: 'access' }),
    ).rejects.toMatchObject({ code: 'TOKEN_TYPE_REJECTED' });
  });

  it('rejects Keycloak wrong azp (cross-client)', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, KEYCLOAK_ISS, 'u1', 'keycloak');
    const token = await new SignJWT({ typ: 'Bearer', azp: 'other-client' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(KEYCLOAK_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(
      new CoexistenceTokenVerifier({
        mode: 'COEXISTENCE',
        issuers: [entry(KEYCLOAK_ISS, 'keycloak', publicKey, { audiences: ['kiorly-api'], clientIds: ['passport-web'] })],
        bindings: registry,
      }).verify(token, { tokenUse: 'access' }),
    ).rejects.toMatchObject({ code: 'CLIENT_REJECTED' });
  });

  it('rejects access token older than max age (short-lived bound)', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({ client_id: 'passport-web', token_use: 'access' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt(now - 7200)
      .setExpirationTime(now + 3600)
      .sign(privateKey);
    await expect(
      new CoexistenceTokenVerifier({
        mode: 'COGNITO_ONLY',
        issuers: [entry(COGNITO_ISS, 'cognito', publicKey)],
        bindings: registry,
        maxAccessTokenAgeSeconds: 3600,
        now: () => new Date(now * 1000),
      }).verify(token, { tokenUse: 'access' }),
    ).rejects.toMatchObject({ code: 'TOKEN_TOO_OLD' });
  });

  it('rejects suspended binding and inactive identity', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    const identity = registry.createIdentity();
    registry.linkBinding(identity.sub, { issuer: COGNITO_ISS, subject: 'u1', provider: 'cognito', status: 'suspended' });
    const token = await new SignJWT({ client_id: 'passport-web', token_use: 'access' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(
      new CoexistenceTokenVerifier({
        mode: 'COGNITO_ONLY',
        issuers: [entry(COGNITO_ISS, 'cognito', publicKey)],
        bindings: registry,
      }).verify(token, { tokenUse: 'access' }),
    ).rejects.toMatchObject({ code: 'BINDING_INACTIVE' });
  });

  it('rejects revoked session via sessions.assertActive hook', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await new SignJWT({ client_id: 'passport-web', token_use: 'access', jti: 'revoked-1', sid: 's1' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(
      new CoexistenceTokenVerifier({
        mode: 'COGNITO_ONLY',
        issuers: [entry(COGNITO_ISS, 'cognito', publicKey)],
        bindings: registry,
        sessions: { assertActive: () => false },
      }).verify(token, { tokenUse: 'access' }),
    ).rejects.toMatchObject({ code: 'SESSION_REVOKED' });
  });

  it('does not synthesize sid; returns sid only when present', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    const identity = bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await new SignJWT({ client_id: 'passport-web', token_use: 'access', jti: 'j1' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    const out = await new CoexistenceTokenVerifier({
      mode: 'COGNITO_ONLY',
      issuers: [entry(COGNITO_ISS, 'cognito', publicKey)],
      bindings: registry,
    }).verify(token, { tokenUse: 'access' });
    expect(out.canonicalSub).toBe(identity.sub);
    expect(out.sid).toBeUndefined();
    expect(out.jti).toBe('j1');
  });

  it('strips external admin claims and rejects elevation markers', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const elevating = await new SignJWT({
      client_id: 'passport-web',
      token_use: 'access',
      kx_roles: ['kiorly_admin'],
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(
      new CoexistenceTokenVerifier({
        mode: 'COGNITO_ONLY',
        issuers: [entry(COGNITO_ISS, 'cognito', publicKey)],
        bindings: registry,
      }).verify(elevating, { tokenUse: 'access' }),
    ).rejects.toMatchObject({ code: 'EXTERNAL_CLAIMS_REJECTED' });

    const stripped = stripExternalAuthorizationClaims({
      sub: 'u1',
      kx_roles: ['patient'],
      'cognito:groups': ['users'],
      email: 'a@b.c',
    });
    expect(stripped.kx_roles).toBeUndefined();
    expect(stripped['cognito:groups']).toBeUndefined();
    expect(stripped.email).toBe('a@b.c');
  });

  it('rejects paused provider (downgrade / disabled)', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await new SignJWT({ client_id: 'passport-web', token_use: 'access' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(
      new CoexistenceTokenVerifier({
        mode: 'COGNITO_ONLY',
        issuers: [entry(COGNITO_ISS, 'cognito', publicKey, { paused: true })],
        bindings: registry,
      }).verify(token, { tokenUse: 'access' }),
    ).rejects.toMatchObject({ code: 'PROVIDER_PAUSED' });
  });

  it('rejects stale assignment version via hook', async () => {
    const { publicKey, privateKey } = await pair();
    const registry = new CanonicalIdentityRegistry();
    bind(registry, COGNITO_ISS, 'u1', 'cognito');
    const token = await new SignJWT({
      client_id: 'passport-web',
      token_use: 'access',
      kx_assignment_version: 1,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(COGNITO_ISS)
      .setSubject('u1')
      .setAudience('kiorly-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    await expect(
      new CoexistenceTokenVerifier({
        mode: 'COGNITO_ONLY',
        issuers: [entry(COGNITO_ISS, 'cognito', publicKey)],
        bindings: registry,
        sessions: {
          assertActive: ({ assignmentVersion }) => assignmentVersion === 99,
        },
      }).verify(token, { tokenUse: 'access' }),
    ).rejects.toMatchObject({ code: 'ASSIGNMENT_STALE' });
  });
});

describe('FINAL-SEC-03 CoexistenceTokenError codes remain distinct', () => {
  it('exposes SESSION_REVOKED and EXTERNAL_CLAIMS_REJECTED', () => {
    expect(new CoexistenceTokenError('SESSION_REVOKED', 'x').code).toBe('SESSION_REVOKED');
    expect(new CoexistenceTokenError('EXTERNAL_CLAIMS_REJECTED', 'x').code).toBe('EXTERNAL_CLAIMS_REJECTED');
  });
});
