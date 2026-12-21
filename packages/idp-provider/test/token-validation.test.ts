import { describe, expect, it } from 'vitest';
import {
  assertTrustedAudience,
  assertTrustedIssuer,
  rejectUntrustedTokenClaims,
} from '../src/token-validation.js';
import { CognitoAdapter } from '../src/adapters/cognito.js';
import { TokenTrustError } from '../src/types.js';

function fakeJwt(payload: Record<string, unknown>): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `hdr.${body}.sig`;
}

describe('token issuer/audience rejection helpers', () => {
  it('rejects untrusted issuers', () => {
    expect(() => assertTrustedIssuer('https://evil.example', ['https://account.kiorly.com'])).toThrow(
      TokenTrustError,
    );
    expect(assertTrustedIssuer('https://account.kiorly.com', ['https://account.kiorly.com'])).toBe(
      'https://account.kiorly.com',
    );
  });

  it('rejects audiences outside the allow-list', () => {
    expect(() => assertTrustedAudience('wrong-api', ['kiorly-api'])).toThrow(TokenTrustError);
    expect(assertTrustedAudience('kiorly-api', ['kiorly-api'])).toContain('kiorly-api');
    expect(assertTrustedAudience(undefined, ['kiorly-web'], { clientId: 'kiorly-web' })).toContain(
      'kiorly-web',
    );
  });

  it('Cognito adapter validateToken enforces issuer and audience', async () => {
    const adapter = new CognitoAdapter({ issuer: 'https://account.kiorly.com' });
    const good = fakeJwt({
      iss: 'https://account.kiorly.com',
      aud: 'kiorly-api',
      sub: 'canonical-or-provider-sub',
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    await expect(
      adapter.validateToken({
        token: good,
        expectedIssuers: ['https://account.kiorly.com'],
        expectedAudiences: ['kiorly-api'],
      }),
    ).resolves.toMatchObject({ iss: 'https://account.kiorly.com' });

    const badIss = fakeJwt({ iss: 'https://attacker', aud: 'kiorly-api', sub: 'x', exp: 1 });
    await expect(
      adapter.validateToken({
        token: badIss,
        expectedIssuers: ['https://account.kiorly.com'],
        expectedAudiences: ['kiorly-api'],
      }),
    ).rejects.toMatchObject({ code: 'ISSUER_REJECTED' });

    expect(() =>
      rejectUntrustedTokenClaims(
        { iss: 'https://account.kiorly.com', aud: 'other' },
        { expectedIssuers: ['https://account.kiorly.com'], expectedAudiences: ['kiorly-api'] },
      ),
    ).toThrow(TokenTrustError);
  });
});
