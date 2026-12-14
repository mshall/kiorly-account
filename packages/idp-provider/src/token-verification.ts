/**
 * Coexistence token security (CLOSE-013).
 *
 * While Cognito and Keycloak both issue tokens (COEXISTENCE / MIGRATION_IN_PROGRESS / ROLLBACK_IN_PROGRESS), a token is accepted only when:
 * 1. its header algorithm is on the asymmetric allow-list (no `none`, no HS* — a public JWKS key can never become an HMAC secret);
 * 2. its `iss` is an exact trusted issuer, and the key is taken from THAT issuer's JWKS only (no cross-issuer key confusion);
 * 3. the issuer's provider is routable in the current operating mode (a Keycloak token is refused under COGNITO_ONLY even if it verifies);
 * 4. the signature, `exp`/`nbf` (bounded skew) and audience (`aud` or Cognito `client_id`) verify; optional Cognito `token_use` check;
 * 5. the (issuer, sub) pair maps to an ACTIVE provider binding of a canonical Passport identity. Email, phone and name are never used.
 *
 * Rolled-back or suspended bindings therefore stop authenticating at once, without waiting for token expiry.
 */
import { decodeJwt, decodeProtectedHeader, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import { getAuthRoutingPolicy } from './modes.js';
import type { CanonicalIdentity, IdpBackendKind, IdpOperatingMode } from './types.js';

export type CoexistenceRejectionCode =
  | 'MALFORMED'
  | 'ALG_REJECTED'
  | 'ISSUER_REJECTED'
  | 'ISSUER_NOT_ROUTABLE_IN_MODE'
  | 'PROVIDER_PAUSED'
  | 'SIGNATURE_INVALID'
  | 'TOKEN_EXPIRED'
  | 'CLAIM_INVALID'
  | 'AUDIENCE_REJECTED'
  | 'TOKEN_USE_REJECTED'
  | 'BINDING_REQUIRED'
  | 'BINDING_INACTIVE'
  | 'IDENTITY_INACTIVE';

export class CoexistenceTokenError extends Error {
  constructor(readonly code: CoexistenceRejectionCode, message: string) {
    super(message);
    this.name = 'CoexistenceTokenError';
  }
}

export interface TrustedIssuerEntry {
  issuer: string;
  provider: IdpBackendKind;
  /** Accepted `aud` values (or Cognito access-token `client_id`). */
  audiences: readonly string[];
  /** Key source for this issuer only (jose createRemoteJWKSet / createLocalJWKSet). */
  getKey: JWTVerifyGetKey;
  /** Provider paused by an operator: its tokens are refused even when the mode would route it. */
  paused?: boolean;
}

export interface BindingLookup {
  findByBinding(issuer: string, subject: string): Promise<CanonicalIdentity | null> | CanonicalIdentity | null;
}

export interface VerifiedCoexistenceToken {
  canonicalSub: string;
  provider: IdpBackendKind;
  issuer: string;
  providerSubject: string;
  mode: IdpOperatingMode;
  claims: JWTPayload;
}

export const COEXISTENCE_ALLOWED_ALGS = ['RS256', 'PS256', 'ES256'] as const;

export class CoexistenceTokenVerifier {
  private readonly byIssuer: Map<string, TrustedIssuerEntry>;
  private readonly algs: string[];

  constructor(
    private readonly opts: {
      mode: IdpOperatingMode;
      issuers: readonly TrustedIssuerEntry[];
      bindings: BindingLookup;
      allowedAlgs?: readonly string[];
      clockToleranceSeconds?: number;
      now?: () => Date;
    },
  ) {
    this.byIssuer = new Map(opts.issuers.map((e) => [e.issuer, e]));
    this.algs = [...(opts.allowedAlgs ?? COEXISTENCE_ALLOWED_ALGS)].filter((a) => !/^(none|HS\d+)$/i.test(a));
  }

  async verify(token: string, expect?: { tokenUse?: 'access' | 'id' }): Promise<VerifiedCoexistenceToken> {
    let alg: string | undefined;
    let unverifiedIss: unknown;
    try {
      alg = decodeProtectedHeader(token).alg;
      unverifiedIss = decodeJwt(token).iss;
    } catch {
      throw new CoexistenceTokenError('MALFORMED', 'Token is not a compact JWS');
    }
    if (!alg || !this.algs.includes(alg)) throw new CoexistenceTokenError('ALG_REJECTED', `Algorithm ${String(alg)} is not allowed`);
    if (typeof unverifiedIss !== 'string') throw new CoexistenceTokenError('MALFORMED', 'Token has no iss claim');
    const entry = this.byIssuer.get(unverifiedIss);
    if (!entry) throw new CoexistenceTokenError('ISSUER_REJECTED', 'Issuer is not trusted');

    const routing = getAuthRoutingPolicy(this.opts.mode);
    const routable = entry.provider === routing.primary || (routing.dualHomedAllowed && entry.provider === routing.secondary);
    if (!routable) throw new CoexistenceTokenError('ISSUER_NOT_ROUTABLE_IN_MODE', `${entry.provider} tokens are not accepted in ${this.opts.mode}`);
    if (entry.paused) throw new CoexistenceTokenError('PROVIDER_PAUSED', `${entry.provider} is paused by an operator`);

    let payload: JWTPayload;
    try {
      ({ payload } = await jwtVerify(token, entry.getKey, {
        issuer: entry.issuer,
        algorithms: this.algs,
        clockTolerance: this.opts.clockToleranceSeconds ?? 60,
        currentDate: this.opts.now?.(),
      }));
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'ERR_JWT_EXPIRED') throw new CoexistenceTokenError('TOKEN_EXPIRED', 'Token has expired');
      if (code === 'ERR_JWT_CLAIM_VALIDATION_FAILED') throw new CoexistenceTokenError('CLAIM_INVALID', 'Token claim validation failed');
      throw new CoexistenceTokenError('SIGNATURE_INVALID', 'Token signature did not verify against the issuer JWKS');
    }

    const aud = payload.aud === undefined ? [] : Array.isArray(payload.aud) ? payload.aud : [payload.aud];
    const clientId = typeof payload.client_id === 'string' ? [payload.client_id] : [];
    if (![...aud, ...clientId].some((a) => entry.audiences.includes(a))) {
      throw new CoexistenceTokenError('AUDIENCE_REJECTED', 'Token audience is not accepted');
    }
    if (expect?.tokenUse && entry.provider === 'cognito' && payload.token_use !== expect.tokenUse) {
      throw new CoexistenceTokenError('TOKEN_USE_REJECTED', `Expected a Cognito ${expect.tokenUse} token`);
    }
    if (typeof payload.sub !== 'string' || !payload.sub) throw new CoexistenceTokenError('MALFORMED', 'Token has no sub claim');

    const identity = await Promise.resolve(this.opts.bindings.findByBinding(entry.issuer, payload.sub));
    if (!identity) throw new CoexistenceTokenError('BINDING_REQUIRED', 'No Passport binding for this issuer and subject');
    const binding = identity.bindings.find((b) => b.issuer === entry.issuer && b.subject === payload.sub);
    if (!binding || binding.status !== 'active') throw new CoexistenceTokenError('BINDING_INACTIVE', 'Provider binding is not active');
    if (identity.status !== 'active') throw new CoexistenceTokenError('IDENTITY_INACTIVE', 'Canonical identity is not active');

    return { canonicalSub: identity.sub, provider: entry.provider, issuer: entry.issuer, providerSubject: payload.sub, mode: this.opts.mode, claims: payload };
  }
}
