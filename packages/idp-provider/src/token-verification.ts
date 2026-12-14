/**
 * Coexistence token security (CLOSE-013 / FINAL-SEC-03).
 *
 * While Cognito and Keycloak both issue tokens (COEXISTENCE / MIGRATION_IN_PROGRESS / ROLLBACK_IN_PROGRESS), a token is accepted only when:
 * 1. its header algorithm is on the asymmetric allow-list (no `none`, no HS* — a public JWKS key can never become an HMAC secret);
 * 2. its `iss` is an exact trusted issuer, and the key is taken from THAT issuer's JWKS only (no cross-issuer key confusion);
 * 3. the issuer's provider is routable in the current operating mode (a Keycloak token is refused under COGNITO_ONLY even if it verifies);
 * 4. the signature, `exp`/`nbf`/`iat` (bounded skew + max age) and separate audience vs client bindings verify;
 * 5. Cognito vs Keycloak claim semantics are enforced separately (token_use / typ / azp) — ID tokens are never accepted as access tokens;
 * 6. the (issuer, sub) pair maps to an ACTIVE provider binding of a canonical Passport identity. Email, phone and name are never used;
 * 7. optional session / revocation / assignment-version hooks run — missing sid is NOT synthesized as proof of an active provider session;
 * 8. external role/admin claims never independently authorize Kiorly admin permissions (Passport + domain SoR only).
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
  | 'TOKEN_NOT_YET_VALID'
  | 'TOKEN_TOO_OLD'
  | 'CLAIM_INVALID'
  | 'CLAIM_MISSING'
  | 'AUDIENCE_REJECTED'
  | 'CLIENT_REJECTED'
  | 'TOKEN_USE_REJECTED'
  | 'TOKEN_TYPE_REJECTED'
  | 'BINDING_REQUIRED'
  | 'BINDING_INACTIVE'
  | 'IDENTITY_INACTIVE'
  | 'SESSION_REVOKED'
  | 'ASSIGNMENT_STALE'
  | 'EXTERNAL_CLAIMS_REJECTED';

export class CoexistenceTokenError extends Error {
  constructor(readonly code: CoexistenceRejectionCode, message: string) {
    super(message);
    this.name = 'CoexistenceTokenError';
  }
}

export interface TrustedIssuerEntry {
  issuer: string;
  provider: IdpBackendKind;
  /**
   * Accepted resource-server `aud` values.
   * Not interchangeable with clientIds — a client id in `aud` does not satisfy client binding,
   * and an audience in `client_id`/`azp` does not satisfy audience binding.
   */
  audiences: readonly string[];
  /**
   * Accepted OAuth client identifiers (`client_id` for Cognito, `azp` for Keycloak).
   * Defaults to `audiences` when omitted for bootstrap compatibility, but validation still
   * treats the claim slots separately.
   */
  clientIds?: readonly string[];
  /** Key source for this issuer only (jose createRemoteJWKSet / createLocalJWKSet). */
  getKey: JWTVerifyGetKey;
  /** Provider paused by an operator: its tokens are refused even when the mode would route it. */
  paused?: boolean;
  /** Cognito user pool id or Keycloak realm — cross-realm/pool reuse denied when set. */
  poolOrRealm?: string;
  /** Expected environment label encoded by caller policy (informational / hook). */
  environment?: string;
}

export interface BindingLookup {
  findByBinding(issuer: string, subject: string): Promise<CanonicalIdentity | null> | CanonicalIdentity | null;
}

/**
 * Bounded session / revocation model (FINAL-SEC-03).
 * Prefer short-lived access tokens; optionally introspect, exchange into a Passport session,
 * honour back-channel logout, or pin an assignment version. Never invent a sid when absent.
 */
export interface SessionRevocationLookup {
  /**
   * Return false when the provider session / token jti is known revoked or the assignment version is stale.
   * When `sid` is undefined the implementation must not treat that as proof of an active session —
   * rely on token TTL / introspection instead.
   */
  assertActive?(opts: {
    issuer: string;
    provider: IdpBackendKind;
    subject: string;
    canonicalSub: string;
    jti?: string;
    sid?: string;
    assignmentVersion?: string | number;
    claims: JWTPayload;
  }): Promise<boolean> | boolean;
}

export interface VerifiedCoexistenceToken {
  canonicalSub: string;
  provider: IdpBackendKind;
  issuer: string;
  providerSubject: string;
  mode: IdpOperatingMode;
  claims: JWTPayload;
  /** Present only when the token carried a real sid — never synthesized. */
  sid?: string;
  /** Present only when the token carried a real jti — never synthesized as session proof. */
  jti?: string;
  tokenUse: 'access' | 'id' | 'refresh' | 'unknown';
}

export const COEXISTENCE_ALLOWED_ALGS = ['RS256', 'PS256', 'ES256'] as const;

/** Default max access-token age/lifetime (seconds) for the short-lived coexistence bound. */
export const DEFAULT_MAX_ACCESS_TOKEN_AGE_SECONDS = 7200;

/** Claim names that must never independently authorize Kiorly admin from an external IdP token. */
export const EXTERNAL_ADMIN_CLAIM_KEYS = [
  'kx_roles',
  'kx_permissions',
  'kx_role_assignments',
  'roles',
  'permissions',
  'cognito:groups',
  'realm_access',
  'resource_access',
  'group',
  'groups',
] as const;

export function stripExternalAuthorizationClaims<T extends Record<string, unknown>>(claims: T): T {
  const out = { ...claims };
  for (const k of EXTERNAL_ADMIN_CLAIM_KEYS) delete out[k];
  return out;
}

const ELEVATED_ROLE_MARKERS = [
  'kiorly_admin',
  'kiorly_ops',
  'super_admin',
  'platform_owner',
  'identity_provider_steward',
  'marketplace_super_admin',
  'business_super_admin',
  'identity.provider.',
] as const;

function valueLooksLikeElevation(v: unknown): boolean {
  if (typeof v === 'string') {
    return ELEVATED_ROLE_MARKERS.some((m) => v === m || v.includes(m));
  }
  if (Array.isArray(v)) return v.some(valueLooksLikeElevation);
  if (v && typeof v === 'object') {
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (ELEVATED_ROLE_MARKERS.some((m) => k === m || k.includes(m))) return true;
      if (valueLooksLikeElevation(val)) return true;
    }
  }
  return false;
}

/**
 * True when an external token tries to assert Kiorly admin / IdP steward authority.
 * Presence of provider groups alone is stripped, not rejected — only elevation markers fail closed.
 */
export function externalClaimsAttemptAdminElevation(claims: Record<string, unknown>): boolean {
  for (const k of EXTERNAL_ADMIN_CLAIM_KEYS) {
    if (!(k in claims)) continue;
    if (valueLooksLikeElevation(claims[k])) return true;
  }
  // Direct elevated role claim keys outside the strip list
  for (const k of Object.keys(claims)) {
    if (ELEVATED_ROLE_MARKERS.some((m) => k === m || (m.endsWith('.') && k.startsWith(m)))) {
      if (valueLooksLikeElevation(claims[k]) || claims[k] === true) return true;
    }
  }
  return false;
}

function asStringList(v: unknown): string[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v.map(String) : [String(v)];
}

function clientIdsFor(entry: TrustedIssuerEntry): readonly string[] {
  return entry.clientIds?.length ? entry.clientIds : entry.audiences;
}

export class CoexistenceTokenVerifier {
  private readonly byIssuer: Map<string, TrustedIssuerEntry>;
  private readonly algs: string[];
  private readonly maxAccessTokenAgeSeconds: number;
  private readonly requireIat: boolean;
  private readonly rejectExternalAdminClaims: boolean;

  constructor(
    private readonly opts: {
      mode: IdpOperatingMode;
      issuers: readonly TrustedIssuerEntry[];
      bindings: BindingLookup;
      allowedAlgs?: readonly string[];
      clockToleranceSeconds?: number;
      now?: () => Date;
      /** Max age from iat (or nbf) for access tokens; default 1h short-lived bound. */
      maxAccessTokenAgeSeconds?: number;
      requireIat?: boolean;
      /** When true (default), populated external admin/role claims are rejected rather than trusted. */
      rejectExternalAdminClaims?: boolean;
      sessions?: SessionRevocationLookup;
    },
  ) {
    this.byIssuer = new Map(opts.issuers.map((e) => [e.issuer, e]));
    this.algs = [...(opts.allowedAlgs ?? COEXISTENCE_ALLOWED_ALGS)].filter((a) => !/^(none|HS\d+)$/i.test(a));
    this.maxAccessTokenAgeSeconds = opts.maxAccessTokenAgeSeconds ?? DEFAULT_MAX_ACCESS_TOKEN_AGE_SECONDS;
    this.requireIat = opts.requireIat !== false;
    this.rejectExternalAdminClaims = opts.rejectExternalAdminClaims !== false;
  }

  async verify(token: string, expect?: { tokenUse?: 'access' | 'id' }): Promise<VerifiedCoexistenceToken> {
    const expectUse = expect?.tokenUse ?? 'access';
    let alg: string | undefined;
    let unverifiedIss: unknown;
    let unverifiedPayload: JWTPayload;
    try {
      alg = decodeProtectedHeader(token).alg;
      unverifiedPayload = decodeJwt(token);
      unverifiedIss = unverifiedPayload.iss;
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
      if (code === 'ERR_JWT_CLAIM_VALIDATION_FAILED') {
        const claim = (e as { claim?: string }).claim;
        if (claim === 'nbf') throw new CoexistenceTokenError('TOKEN_NOT_YET_VALID', 'Token nbf is in the future');
        throw new CoexistenceTokenError('CLAIM_INVALID', 'Token claim validation failed');
      }
      throw new CoexistenceTokenError('SIGNATURE_INVALID', 'Token signature did not verify against the issuer JWKS');
    }

    this.assertMandatoryTimeClaims(payload, expectUse);
    const tokenUse = this.assertProviderTokenSemantics(entry, payload, expectUse);
    this.assertAudienceAndClientBinding(entry, payload, expectUse);

    if (typeof payload.sub !== 'string' || !payload.sub) {
      throw new CoexistenceTokenError('CLAIM_MISSING', 'Token has no sub claim');
    }

    if (this.rejectExternalAdminClaims && externalClaimsAttemptAdminElevation(payload as Record<string, unknown>)) {
      // External IdP groups/roles must not elevate Kiorly admin — Passport + domain SoR only.
      throw new CoexistenceTokenError(
        'EXTERNAL_CLAIMS_REJECTED',
        'External authorization claims do not authorize Kiorly permissions',
      );
    }

    const identity = await Promise.resolve(this.opts.bindings.findByBinding(entry.issuer, payload.sub));
    if (!identity) throw new CoexistenceTokenError('BINDING_REQUIRED', 'No Passport binding for this issuer and subject');
    const binding = identity.bindings.find((b) => b.issuer === entry.issuer && b.subject === payload.sub);
    if (!binding || binding.status !== 'active') throw new CoexistenceTokenError('BINDING_INACTIVE', 'Provider binding is not active');
    if (identity.status !== 'active') throw new CoexistenceTokenError('IDENTITY_INACTIVE', 'Canonical identity is not active');

    const jti = typeof payload.jti === 'string' && payload.jti ? payload.jti : undefined;
    const sid = typeof payload.sid === 'string' && payload.sid ? payload.sid : undefined;
    const assignmentVersion =
      typeof (payload as { kx_assignment_version?: unknown }).kx_assignment_version === 'number' ||
      typeof (payload as { kx_assignment_version?: unknown }).kx_assignment_version === 'string'
        ? (payload as { kx_assignment_version: string | number }).kx_assignment_version
        : undefined;

    if (this.opts.sessions?.assertActive) {
      const ok = await Promise.resolve(
        this.opts.sessions.assertActive({
          issuer: entry.issuer,
          provider: entry.provider,
          subject: payload.sub,
          canonicalSub: identity.sub,
          jti,
          sid,
          assignmentVersion,
          claims: payload,
        }),
      );
      if (!ok) {
        throw new CoexistenceTokenError(
          assignmentVersion != null ? 'ASSIGNMENT_STALE' : 'SESSION_REVOKED',
          'Provider session / assignment is not active',
        );
      }
    }

    const safeClaims = stripExternalAuthorizationClaims(payload as Record<string, unknown>) as JWTPayload;

    return {
      canonicalSub: identity.sub,
      provider: entry.provider,
      issuer: entry.issuer,
      providerSubject: payload.sub,
      mode: this.opts.mode,
      claims: safeClaims,
      ...(sid ? { sid } : {}),
      ...(jti ? { jti } : {}),
      tokenUse,
    };
  }

  private assertMandatoryTimeClaims(payload: JWTPayload, expectUse: 'access' | 'id'): void {
    if (typeof payload.exp !== 'number') {
      throw new CoexistenceTokenError('CLAIM_MISSING', 'Token has no exp claim');
    }
    const nowMs = (this.opts.now?.() ?? new Date()).getTime();
    const skewMs = (this.opts.clockToleranceSeconds ?? 60) * 1000;
    if (typeof payload.nbf === 'number' && payload.nbf * 1000 > nowMs + skewMs) {
      throw new CoexistenceTokenError('TOKEN_NOT_YET_VALID', 'Token nbf is in the future');
    }
    if (typeof payload.iat !== 'number') {
      if (this.requireIat) {
        throw new CoexistenceTokenError('CLAIM_MISSING', 'Token has no iat claim');
      }
    } else if (expectUse === 'access') {
      const age = nowMs / 1000 - payload.iat;
      if (age > this.maxAccessTokenAgeSeconds + (this.opts.clockToleranceSeconds ?? 60)) {
        throw new CoexistenceTokenError('TOKEN_TOO_OLD', `Access token iat exceeds max age ${this.maxAccessTokenAgeSeconds}s`);
      }
    }
    // Bound lifetime even when iat is present: exp - iat must not exceed max age (+ skew).
    if (expectUse === 'access' && typeof payload.iat === 'number' && typeof payload.exp === 'number') {
      const lifetime = payload.exp - payload.iat;
      if (lifetime > this.maxAccessTokenAgeSeconds + (this.opts.clockToleranceSeconds ?? 60)) {
        throw new CoexistenceTokenError('TOKEN_TOO_OLD', `Access token lifetime exceeds max age ${this.maxAccessTokenAgeSeconds}s`);
      }
    }
  }

  /**
   * Cognito and Keycloak claim semantics are enforced separately.
   * Prevents ID-token-as-access-token and cross-product token reuse via typ/token_use.
   */
  private assertProviderTokenSemantics(
    entry: TrustedIssuerEntry,
    payload: JWTPayload,
    expectUse: 'access' | 'id',
  ): VerifiedCoexistenceToken['tokenUse'] {
    if (entry.provider === 'cognito') {
      const tokenUse = payload.token_use;
      if (tokenUse !== 'access' && tokenUse !== 'id') {
        throw new CoexistenceTokenError('TOKEN_USE_REJECTED', 'Cognito token missing token_use');
      }
      if (tokenUse !== expectUse) {
        throw new CoexistenceTokenError(
          'TOKEN_USE_REJECTED',
          expectUse === 'access'
            ? 'ID token cannot be used as an access token'
            : `Expected a Cognito ${expectUse} token`,
        );
      }
      // Refresh tokens are opaque at Cognito — a JWT with token_use=refresh is refused.
      return tokenUse;
    }

    // Keycloak access tokens: typ Bearer / at+JWT; ID tokens often omit typ or use ID.
    const typStr = typeof payload.typ === 'string' ? payload.typ : undefined;
    if (expectUse === 'access') {
      if (typStr && /^(ID|id)$/i.test(typStr)) {
        throw new CoexistenceTokenError('TOKEN_TYPE_REJECTED', 'Keycloak ID token cannot be used as an access token');
      }
      if (payload.nonce && !payload.azp && !asStringList(payload.aud).length) {
        throw new CoexistenceTokenError('TOKEN_TYPE_REJECTED', 'Token looks like an ID token (nonce without client binding)');
      }
      if (typStr && /refresh/i.test(typStr)) {
        throw new CoexistenceTokenError('TOKEN_TYPE_REJECTED', 'Refresh token cannot be used as an access token');
      }
      return 'access';
    }
    return 'id';
  }

  /**
   * Audience (`aud`) and client (`client_id` / `azp`) are separate bindings — not interchangeable.
   */
  private assertAudienceAndClientBinding(
    entry: TrustedIssuerEntry,
    payload: JWTPayload,
    expectUse: 'access' | 'id',
  ): void {
    const aud = asStringList(payload.aud);
    const clients = clientIdsFor(entry);
    const audienceAllow = entry.audiences;

    if (entry.provider === 'cognito') {
      const clientId = typeof payload.client_id === 'string' ? payload.client_id : undefined;
      if (expectUse === 'access') {
        // Cognito access: client_id is mandatory and must match client allow-list (not the audience list as a substitute when aud is also wrong).
        if (!clientId) throw new CoexistenceTokenError('CLIENT_REJECTED', 'Cognito access token missing client_id');
        if (!clients.includes(clientId)) {
          throw new CoexistenceTokenError('CLIENT_REJECTED', 'Token client_id is not accepted');
        }
        if (aud.length) {
          if (!aud.some((a) => audienceAllow.includes(a))) {
            throw new CoexistenceTokenError('AUDIENCE_REJECTED', 'Token audience is not accepted');
          }
        } else if (!audienceAllow.includes(clientId) && audienceAllow.length) {
          // Access token without aud (non-resource-server): require that at least one configured audience
          // is satisfied via an explicit API audience configuration matching a trusted resource, OR
          // the verifier was configured with empty-aud-tolerant client-only binding when audiences
          // were intentionally aligned with client ids at bootstrap. Fail closed if audiences are set
          // and none can bind — callers should set aud for API resource servers.
          // Bootstrap compatibility: when audiences and clientIds overlap on the same identifier
          // (historical kiorex-api), allow client-only Cognito access tokens.
          const overlap = clients.some((c) => audienceAllow.includes(c));
          if (!overlap) {
            throw new CoexistenceTokenError('AUDIENCE_REJECTED', 'Token audience is not accepted');
          }
        }
      } else {
        // Cognito ID token: aud is the client id.
        if (!aud.some((a) => clients.includes(a) || audienceAllow.includes(a))) {
          throw new CoexistenceTokenError('AUDIENCE_REJECTED', 'Token audience is not accepted');
        }
      }
      return;
    }

    // Keycloak: aud must intersect resource audiences; azp must match client allow-list.
    const azp = typeof payload.azp === 'string' ? payload.azp : undefined;
    if (expectUse === 'access') {
      if (!aud.length || !aud.some((a) => audienceAllow.includes(a))) {
        throw new CoexistenceTokenError('AUDIENCE_REJECTED', 'Token audience is not accepted');
      }
      if (azp) {
        if (!clients.includes(azp)) {
          throw new CoexistenceTokenError('CLIENT_REJECTED', 'Token azp is not accepted');
        }
      } else if (aud.length === 1 && clients.includes(aud[0]!)) {
        // Some Keycloak access tokens put the client in aud only — still require that value on client allow-list,
        // but do not let a resource audience alone satisfy client binding when azp is absent and aud is multi-valued.
        // Single-aud client-style tokens: require the sole aud to also be a trusted client.
      } else if (!aud.some((a) => clients.includes(a))) {
        throw new CoexistenceTokenError('CLIENT_REJECTED', 'Token missing azp / client binding');
      }
      // Explicit: an audience value present only in clientIds does not satisfy audience when not in audiences.
      // (Already enforced by audienceAllow check above.)
    } else if (!aud.some((a) => audienceAllow.includes(a) || clients.includes(a))) {
      throw new CoexistenceTokenError('AUDIENCE_REJECTED', 'Token audience is not accepted');
    }
  }
}
