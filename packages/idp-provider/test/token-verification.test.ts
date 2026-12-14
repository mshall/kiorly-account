import { describe, expect, it } from 'vitest';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { CoexistenceTokenVerifier } from '../src/token-verification.js';
import { CanonicalIdentityRegistry } from '../src/identity-mapping.js';

describe('CoexistenceTokenVerifier (CLOSE-013)', () => {
  it('verifies RS256 token and maps issuer+sub binding', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = await exportJWK(publicKey);
    const issuer = 'https://cognito-idp.eu-central-1.amazonaws.com/eu-central-1_POOL';
    const registry = new CanonicalIdentityRegistry();
    const identity = registry.createIdentity();
    registry.linkBinding(identity.sub, {
      issuer,
      subject: 'synth-cognito-1',
      provider: 'cognito',
      status: 'active',
    });
    const token = await new SignJWT({ client_id: 'kiorex-api', token_use: 'access' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(issuer)
      .setSubject('synth-cognito-1')
      .setAudience('kiorex-api')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
    const verifier = new CoexistenceTokenVerifier({
      mode: 'COEXISTENCE',
      bindings: registry,
      issuers: [
        {
          issuer,
          provider: 'cognito',
          audiences: ['kiorex-api'],
          getKey: async () => publicKey,
        },
      ],
    });
    const out = await verifier.verify(token, { tokenUse: 'access' });
    expect(out.canonicalSub).toBe(identity.sub);
    expect(out.provider).toBe('cognito');
  });
});