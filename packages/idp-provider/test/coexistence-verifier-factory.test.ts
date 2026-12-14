import { describe, expect, it } from 'vitest';
import { generateKeyPair } from 'jose';
import { CanonicalIdentityRegistry } from '../src/identity-mapping.js';
import { defaultMultiProviderConfig, parseMultiProviderConfig } from '../src/config.js';
import {
  buildCoexistenceVerifier,
  trustedIssuerEntriesForScope,
  verifyCoexistenceToken,
} from '../src/coexistence-verifier-factory.js';
import { SignJWT } from 'jose';

describe('buildCoexistenceVerifier / verifyCoexistenceToken', () => {
  it('omits disabled Keycloak from trusted entries (cutover OFF)', () => {
    const cfg = defaultMultiProviderConfig();
    const local = cfg.scopes.find((s) => s.key === 'local')!;
    const entries = trustedIssuerEntriesForScope(cfg, local, () => async () => {
      throw new Error('unused');
    });
    expect(entries.every((e) => e.provider === 'cognito')).toBe(true);
    expect(entries.some((e) => e.issuer.includes('realms/'))).toBe(false);
  });

  it('includes Keycloak only when enabled and on allow-list', () => {
    const cfg = parseMultiProviderConfig({
      schemaVersion: 1,
      defaultOperatingMode: 'COEXISTENCE',
      globalTrustedIssuers: { issuers: [], audiences: ['kiorex-api'] },
      scopes: [
        {
          scope: 'environment',
          key: 'local',
          operatingMode: 'COEXISTENCE',
          providers: [
            { kind: 'cognito', issuer: 'http://localhost:4400', enabled: true, jwksUrl: 'http://localhost:4400/jwks' },
            {
              kind: 'keycloak',
              issuer: 'http://127.0.0.1:8088/realms/kiorly-consumer',
              poolOrRealm: 'kiorly-consumer',
              enabled: true,
              jwksUrl: 'http://127.0.0.1:8088/realms/kiorly-consumer/protocol/openid-connect/certs',
            },
          ],
          trustedIssuers: {
            issuers: ['http://localhost:4400', 'http://127.0.0.1:8088/realms/kiorly-consumer'],
            audiences: ['kiorex-api'],
          },
        },
      ],
    });
    const scope = cfg.scopes[0]!;
    const entries = trustedIssuerEntriesForScope(cfg, scope, () => async () => {
      throw new Error('unused');
    });
    expect(entries.map((e) => e.provider).sort()).toEqual(['cognito', 'keycloak']);
  });

  it('verifyCoexistenceToken maps binding under COEXISTENCE', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const registry = new CanonicalIdentityRegistry();
    const identity = registry.createIdentity();
    const issuer = 'http://localhost:4400';
    registry.linkBinding(identity.sub, { issuer, subject: 'upstream-1', provider: 'cognito', status: 'active' });
    const token = await new SignJWT({ client_id: 'kiorex-api', token_use: 'access' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(issuer)
      .setSubject('upstream-1')
      .setAudience('kiorex-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    const out = await verifyCoexistenceToken(
      token,
      {
        mode: 'COEXISTENCE',
        cfg: defaultMultiProviderConfig(),
        environment: 'local',
        bindings: registry,
        getKeyForIssuer: () => async () => publicKey,
      },
      { tokenUse: 'access' },
    );
    expect(out.canonicalSub).toBe(identity.sub);
    expect(buildCoexistenceVerifier({
      mode: 'COGNITO_ONLY',
      cfg: defaultMultiProviderConfig(),
      environment: 'local',
      bindings: registry,
      getKeyForIssuer: () => async () => publicKey,
    })).toBeTruthy();
  });
});
