/**
 * FINAL-GAP-02: Passport live OIDC path uses verifyCoexistenceToken (no weaker fallback).
 */
import { describe, expect, it } from 'vitest';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import {
  acceptPassportBearerToken,
  createPassportBindingLookup,
  CoexistenceTokenError,
} from '../src/coexistence-token-auth.js';
import type { Accounts, Account } from '../src/accounts.js';
import type { SigningKey } from '../src/keys.js';
import type { Deployment } from '../src/services.js';

describe('Passport coexistence bearer acceptance', () => {
  it('accepts a Passport-native Cognito-stand-in token and maps canonical sub', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
    const pub = await exportJWK(publicKey);
    const priv = await exportJWK(privateKey);
    const key = { kid: 't1', publicJwk: pub, privateJwk: priv, alg: 'RS256' } as unknown as SigningKey;
    const issuer = 'http://127.0.0.1:4400';
    const sub = '01TESTCANONICALSUB000000001';
    const account: Account = {
      sub, phone: '+201000000001', phone_verified: true, name: 'Test', locale: 'en',
      roles: ['patient'], status: 'active', kind: 'person', dob: null, market: 'EG', merged_into: null,
    };
    const accounts = {
      findAnyBySub: async (s: string) => (s === sub ? account : undefined),
      findBySub: async (s: string) => (s === sub ? account : undefined),
    } as unknown as Accounts;

    const token = await new SignJWT({ client_id: 'kiorex-api', jti: 'j1', sid: 's1' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(issuer)
      .setSubject(sub)
      .setAudience('kiorex-api')
      .setExpirationTime('1h')
      .sign(privateKey);

    const out = await acceptPassportBearerToken(
      {
        issuer,
        audience: 'kiorex-api',
        key,
        accounts,
        deployment: { environment: 'local', identityRealm: `passport:${issuer}`, founderApproverSubs: [] } satisfies Deployment,
        now: () => Math.floor(Date.now() / 1000),
      },
      token,
    );
    expect(out.canonicalSub).toBe(sub);
    expect(out.provider).toBe('cognito');
    expect(out.mode).toBe('COGNITO_ONLY');
  });

  it('refuses Keycloak issuer under default COGNITO_ONLY (no insecure fallback)', async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256', { extractable: true });
    const pub = await exportJWK(publicKey);
    const priv = await exportJWK(privateKey);
    const key = { kid: 't1', publicJwk: pub, privateJwk: priv, alg: 'RS256' } as unknown as SigningKey;
    const issuer = 'http://127.0.0.1:4400';
    const accounts = {
      findAnyBySub: async () => undefined,
      findBySub: async () => undefined,
    } as unknown as Accounts;

    const token = await new SignJWT({ client_id: 'kiorex-api' })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer('http://127.0.0.1:8088/realms/kiorly-consumer')
      .setSubject('kc-1')
      .setAudience('kiorex-api')
      .setExpirationTime('1h')
      .sign(privateKey);

    await expect(
      acceptPassportBearerToken(
        {
          issuer,
          audience: 'kiorex-api',
          key,
          accounts,
          deployment: { environment: 'local', identityRealm: `passport:${issuer}`, founderApproverSubs: [] },
          now: () => Math.floor(Date.now() / 1000),
        },
        token,
      ),
    ).rejects.toBeInstanceOf(CoexistenceTokenError);
  });

  it('binding lookup treats Passport-native sub as canonical cognito binding', async () => {
    const accounts = {
      findAnyBySub: async (s: string) =>
        s === 'S1'
          ? ({
              sub: 'S1', status: 'active', market: 'EG', phone: null, phone_verified: false, name: null,
              locale: 'en', roles: [], kind: 'person', dob: null, merged_into: null,
            } satisfies Account)
          : undefined,
    } as unknown as Accounts;
    const lookup = createPassportBindingLookup({ passportIssuer: 'http://localhost:4400', accounts });
    const id = await lookup.findByBinding('http://localhost:4400', 'S1');
    expect(id?.sub).toBe('S1');
    expect(id?.bindings[0]?.provider).toBe('cognito');
  });
});
