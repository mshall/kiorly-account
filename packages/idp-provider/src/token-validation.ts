/**
 * Token issuer / audience rejection helpers (IDP-01 / trust boundary).
 * Pure helpers — adapters call these before accepting claims.
 */
import { TokenTrustError } from './types.js';

export function assertTrustedIssuer(issuer: string | undefined, allowList: string[]): string {
  if (!issuer || typeof issuer !== 'string') {
    throw new TokenTrustError('MALFORMED', 'Token missing iss claim');
  }
  if (!allowList.includes(issuer)) {
    throw new TokenTrustError('ISSUER_REJECTED', `Issuer not in trusted allow-list: ${issuer}`);
  }
  return issuer;
}

export function normalizeAudiences(aud: string | string[] | undefined): string[] {
  if (aud == null) return [];
  return Array.isArray(aud) ? aud.map(String) : [String(aud)];
}

/**
 * At least one token audience must appear in the expected list.
 * Cognito access tokens may omit `aud` and carry `client_id` instead — callers may
 * pass client_id values in expectedAudiences when validating those tokens.
 */
export function assertTrustedAudience(
  aud: string | string[] | undefined,
  expectedAudiences: string[],
  opts?: { clientId?: string },
): string[] {
  const present = normalizeAudiences(aud);
  if (opts?.clientId) present.push(opts.clientId);
  if (present.length === 0) {
    throw new TokenTrustError('AUDIENCE_REJECTED', 'Token missing aud/client_id');
  }
  const ok = present.some((a) => expectedAudiences.includes(a));
  if (!ok) {
    throw new TokenTrustError(
      'AUDIENCE_REJECTED',
      `Audience not allowed: ${present.join(',')} (expected one of ${expectedAudiences.join(',')})`,
    );
  }
  return present;
}

/** Decode JWT payload without verifying signature (tests / pre-checks only). */
export function decodeJwtPayloadUnsafe(token: string): Record<string, unknown> {
  const parts = token.split('.');
  if (parts.length < 2) throw new TokenTrustError('MALFORMED', 'Not a JWT');
  try {
    const json = Buffer.from(parts[1]!.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    throw new TokenTrustError('MALFORMED', 'JWT payload is not valid JSON');
  }
}

export function rejectUntrustedTokenClaims(
  claims: { iss?: string; aud?: string | string[]; client_id?: string },
  opts: { expectedIssuers: string[]; expectedAudiences: string[] },
): void {
  assertTrustedIssuer(claims.iss, opts.expectedIssuers);
  assertTrustedAudience(claims.aud, opts.expectedAudiences, { clientId: claims.client_id });
}
