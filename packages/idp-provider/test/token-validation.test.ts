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
    expect(() => assertTrustedIssuer('https://evil.example', ['https://account.kiorex.com'])).toThrow(
      TokenTrustError,
    );
    expect(assertTrustedIssuer('https://account.kiorex.com', ['https://account.kiorex.com'])).toBe(
      'https://account.kiorex.com',
    );
  });

  it('rejects audiences outside the allow-list', () => {
    expect(() => assertTrustedAudience('wrong-api', ['kiorex-api'])).toThrow(TokenTrustError);
    expect(assertTrustedAudience('kiorex-api', ['kiorex-api'])).toContain('kiorex-api');
    expect(assertTrustedAudience(undefined, ['kiorex-web'], { clientId: 'kiorex-web' })).toContain(
      'kiorex-web',
    );
  });

  it('Cognito adapter validateToken enforces issuer and audience', async () => {
    const adapter = new CognitoAdapter({ issuer: 'https://account.kiorex.com' });
    const good = fakeJwt({
      iss: 'https://account.kiorex.com',
      aud: 'kiorex-api',
      sub: 'canonical-or-provider-sub',
      exp: Math.floor(Date.now() / 1000) + 600,
    });
    await expect(
      adapter.validateToken({
        token: good,
        expectedIssuers: ['https://account.kiorex.com'],
        expectedAudiences: ['kiorex-api'],
      }),
    ).resolves.toMatchObject({ iss: 'https://account.kiorex.com' });

    const badIss = fakeJwt({ iss: 'https://attacker', aud: 'kiorex-api', sub: 'x', exp: 1 });
    await expect(
      adapter.validateToken({
        token: badIss,
        expectedIssuers: ['https://account.kiorex.com'],
        expectedAudiences: ['kiorex-api'],
      }),
    ).rejects.toMatchObject({ code: 'ISSUER_REJECTED' });

    expect(() =>
      rejectUntrustedTokenClaims(
        { iss: 'https://account.kiorex.com', aud: 'other' },
        { expectedIssuers: ['https://account.kiorex.com'], expectedAudiences: ['kiorex-api'] },
      ),
    ).toThrow(TokenTrustError);
  });
});
