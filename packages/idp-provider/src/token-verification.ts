/**
 * Coexistence token security (CLOSE-013 / FINAL-GAP-02).
 *
 * While Cognito and Keycloak both issue tokens (COEXISTENCE / MIGRATION_IN_PROGRESS / ROLLBACK_IN_PROGRESS), a token is accepted only when:
 * 1. its header algorithm is on the asymmetric allow-list (no `none`, no HS* — a public JWKS key can never become an HMAC secret);
 * 2. its `iss` is an exact trusted issuer for the effective provider config, and the key is taken from THAT issuer's JWKS only;
 * 3. the issuer's provider is routable in the current operating mode (a Keycloak token is refused under COGNITO_ONLY even if it verifies);
 * 4. the signature, `exp`/`nbf` (bounded skew) and audience (`aud` or Cognito `client_id`) verify; optional Cognito `token_use` check;
 * 5. client, environment, market, population, realm/user-pool, assignment version, auth_time, MFA, and revocation constraints match when required;
 * 6. the (issuer, sub) pair maps to an ACTIVE provider binding of a canonical Passport identity. Email, phone and name are never used.
 *
 * Failures never fall through to a weaker verifier. Rolled-back or suspended bindings stop authenticating at once.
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
  | 'PROVIDER_DISABLED'
  | 'PROVIDER_DOWNGRADE'
  | 'SIGNATURE_INVALID'
  | 'TOKEN_EXPIRED'
  | 'CLAIM_INVALID'
  | 'AUDIENCE_REJECTED'
  | 'CLIENT_REJECTED'
  | 'TOKEN_USE_REJECTED'
  | 'TOKEN_TYPE_REJECTED'
  | 'ENV_REJECTED'
  | 'MARKET_REJECTED'
  | 'POPULATION_REJECTED'
  | 'REALM_REJECTED'
  | 'POOL_REJECTED'
  | 'AUTH_TIME_REJECTED'
  | 'MFA_INSUFFICIENT'
  | 'ASSIGNMENT_STALE'
  | 'REVOKED'
  | 'WORKFORCE_INACTIVE'
  | 'BINDING_REQUIRED'
  | 'BINDING_INACTIVE'
  | 'IDENTITY_INACTIVE'
  | 'CROSS_PROVIDER_TAKEOVER';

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
  /** Explicitly disabled in effective config — never accepted. */
  enabled?: boolean;
  /** Accepted OIDC client_id / azp values when client matching is required. */
  clientIds?: readonly string[];
  /** Cognito user pool id or Keycloak realm name. */
  poolOrRealm?: string;
  /** Active config revision / assignment version for this provider trust row. */
  assignmentVersion?: number;
  /** Environment / market / population this trust row is bound to. */
  environment?: string;
  market?: string;
  population?: 'consumer' | 'workforce' | 'privileged' | string;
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

export type CoexistencePopulation = 'consumer' | 'workforce' | 'privileged';

export interface CoexistenceVerifyExpect {
  tokenUse?: 'access' | 'id';
  /** Required token type (refresh / other types are always denied when set). */
  tokenType?: 'access' | 'id';
  environment?: string;
  market?: string;
  population?: CoexistencePopulation | string;
  /** Require client_id / azp to match the trusted issuer's clientIds. */
  requireClientMatch?: boolean;
  /** Minimum acr value (exact match) for MFA-gated acceptance. */
  requiredAcr?: string;
  /** Refuse when auth_time is older than this many seconds. */
  maxAuthAgeSeconds?: number;
  /** Require kx_assignment_version (or assignment_version) to equal the issuer's assignmentVersion. */
  requireAssignmentVersion?: boolean;
  /**
   * When set, refuse tokens that advertise a higher-privilege IdP mode than the current operating mode
   * (e.g. token minted under KEYCLOAK_ONLY while runtime is COGNITO_ONLY / ROLLBACK_IN_PROGRESS).
   */
  refuseProviderDowngrade?: boolean;
}

export interface CoexistenceVerifyInput {
  token: string;
  mode: IdpOperatingMode;
  issuers: readonly TrustedIssuerEntry[];
  bindings: BindingLookup;
  expect?: CoexistenceVerifyExpect;
  /** jti revocation / denylist. Missing jti when a checker is provided is CLAIM_INVALID. */
  isRevoked?: (jti: string) => Promise<boolean> | boolean;
  /** Workforce / staff status for population=workforce tokens. */
  workforceStatus?: (
    canonicalSub: string,
  ) => Promise<'active' | 'inactive' | 'suspended' | null> | 'active' | 'inactive' | 'suspended' | null;
  allowedAlgs?: readonly string[];
  clockToleranceSeconds?: number;
  now?: () => Date;
}

const MODE_RANK: Record<IdpOperatingMode, number> = {
  COGNITO_ONLY: 1,
  COEXISTENCE: 2,
  MIGRATION_IN_PROGRESS: 3,
  KEYCLOAK_ONLY: 4,
  ROLLBACK_IN_PROGRESS: 1,
};

function claimString(payload: JWTPayload, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = payload[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return undefined;
}

function claimNumber(payload: JWTPayload, ...keys: string[]): number | undefined {
  for (const k of keys) {
    const v = payload[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() && Number.isFinite(Number(v))) return Number(v);
  }
  return undefined;
}

function poolOrRealmFromIssuer(issuer: string, provider: IdpBackendKind): string | undefined {
  try {
    const u = new URL(issuer);
    if (provider === 'keycloak') {
      const m = u.pathname.match(/\/realms\/([^/]+)\/?$/);
      return m?.[1];
    }
    if (provider === 'cognito') {
      const parts = u.pathname.replace(/^\//, '').split('/').filter(Boolean);
      if (parts.length === 1 && /_/.test(parts[0]!)) return parts[0];
    }
  } catch {
    /* ignore */
  }
  return undefined;
}

/**
 * Approved multi-provider verifier used by Passport live OIDC token acceptance.
 * Never falls back to a weaker check after failure — callers must map errors to 401.
 */
export async function verifyCoexistenceToken(input: CoexistenceVerifyInput): Promise<VerifiedCoexistenceToken> {
  const verifier = new CoexistenceTokenVerifier({
    mode: input.mode,
    issuers: input.issuers,
    bindings: input.bindings,
    allowedAlgs: input.allowedAlgs,
    clockToleranceSeconds: input.clockToleranceSeconds,
    now: input.now,
    isRevoked: input.isRevoked,
    workforceStatus: input.workforceStatus,
  });
  return verifier.verify(input.token, input.expect);
}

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
      isRevoked?: CoexistenceVerifyInput['isRevoked'];
      workforceStatus?: CoexistenceVerifyInput['workforceStatus'];
    },
  ) {
    this.byIssuer = new Map(opts.issuers.map((e) => [e.issuer, e]));
    this.algs = [...(opts.allowedAlgs ?? COEXISTENCE_ALLOWED_ALGS)].filter((a) => !/^(none|HS\d+)$/i.test(a));
  }

  async verify(token: string, expect?: CoexistenceVerifyExpect): Promise<VerifiedCoexistenceToken> {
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
    if (entry.enabled === false) throw new CoexistenceTokenError('PROVIDER_DISABLED', `${entry.provider} is disabled in effective config`);

    const routing = getAuthRoutingPolicy(this.opts.mode);
    const routable = entry.provider === routing.primary || (routing.dualHomedAllowed && entry.provider === routing.secondary);
    if (!routable) throw new CoexistenceTokenError('ISSUER_NOT_ROUTABLE_IN_MODE', `${entry.provider} tokens are not accepted in ${this.opts.mode}`);
    if (entry.paused) throw new CoexistenceTokenError('PROVIDER_PAUSED', `${entry.provider} is paused by an operator`);

    // Refuse provider downgrade before signature work so a KEYCLOAK_ONLY-minted token cannot privilege-escalate under Cognito-primary modes.
    if (expect?.refuseProviderDowngrade) {
      const mintedMode = claimString(unverifiedPayload, 'kx_idp_mode', 'idp_mode') as IdpOperatingMode | undefined;
      if (mintedMode && MODE_RANK[mintedMode] !== undefined) {
        if (MODE_RANK[mintedMode] > MODE_RANK[this.opts.mode]) {
          throw new CoexistenceTokenError(
            'PROVIDER_DOWNGRADE',
            `Token minted under ${mintedMode} is not accepted while operating mode is ${this.opts.mode}`,
          );
        }
      }
      // Keycloak-issued tokens under Cognito-primary rollback/cognito-only are already blocked by routable;
      // also refuse when token advertises provider=keycloak while mode primary is cognito and dual-home is off.
      const advertised = claimString(unverifiedPayload, 'kx_idp_provider', 'idp_provider');
      if (advertised === 'keycloak' && routing.primary === 'cognito' && !routing.dualHomedAllowed) {
        throw new CoexistenceTokenError('PROVIDER_DOWNGRADE', 'Keycloak-advertised token refused under Cognito-only routing');
      }
    }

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

    if (expect?.tokenType) {
      const typ = claimString(payload, 'token_use') ?? (typeof decodeProtectedHeader(token).typ === 'string' ? String(decodeProtectedHeader(token).typ) : undefined);
      if (expect.tokenType === 'access') {
        const ok =
          payload.token_use === 'access' ||
          typ === 'at+jwt' ||
          typ === 'access' ||
          (payload.token_use == null && typ == null && expect.tokenUse !== 'id');
        if (!ok || payload.token_use === 'id' || payload.token_use === 'refresh') {
          throw new CoexistenceTokenError('TOKEN_TYPE_REJECTED', `Expected an access token, got ${String(payload.token_use ?? typ)}`);
        }
      }
      if (expect.tokenType === 'id' && payload.token_use != null && payload.token_use !== 'id') {
        throw new CoexistenceTokenError('TOKEN_TYPE_REJECTED', `Expected an id token, got ${String(payload.token_use)}`);
      }
    }

    const aud = payload.aud === undefined ? [] : Array.isArray(payload.aud) ? payload.aud.map(String) : [String(payload.aud)];
    const clientId = typeof payload.client_id === 'string' ? [payload.client_id] : [];
    const azp = typeof payload.azp === 'string' ? [payload.azp] : [];
    if (![...aud, ...clientId].some((a) => entry.audiences.includes(a))) {
      throw new CoexistenceTokenError('AUDIENCE_REJECTED', 'Token audience is not accepted');
    }
    if (expect?.requireClientMatch) {
      const allowedClients = entry.clientIds ?? [];
      const present = [...clientId, ...azp, ...aud.filter((a) => allowedClients.includes(a))];
      if (!allowedClients.length || !present.some((c) => allowedClients.includes(c))) {
        throw new CoexistenceTokenError('CLIENT_REJECTED', 'Token client_id/azp is not accepted for this issuer');
      }
    }
    if (expect?.tokenUse && entry.provider === 'cognito' && payload.token_use !== expect.tokenUse) {
      throw new CoexistenceTokenError('TOKEN_USE_REJECTED', `Expected a Cognito ${expect.tokenUse} token`);
    }
    if (typeof payload.sub !== 'string' || !payload.sub) throw new CoexistenceTokenError('MALFORMED', 'Token has no sub claim');

    // Environment / market / population — exact match against effective trust row and/or expect.
    const tokenEnv = claimString(payload, 'kx_env', 'env');
    const expectEnv = expect?.environment ?? entry.environment;
    if (expectEnv && tokenEnv && tokenEnv !== expectEnv) {
      throw new CoexistenceTokenError('ENV_REJECTED', `Token env ${tokenEnv} does not match ${expectEnv}`);
    }
    if (expect?.environment && entry.environment && entry.environment !== expect.environment) {
      throw new CoexistenceTokenError('ENV_REJECTED', 'Trusted issuer is bound to a different environment');
    }
    if (expect?.environment && !tokenEnv) {
      throw new CoexistenceTokenError('ENV_REJECTED', 'Token missing required kx_env claim');
    }

    const tokenMarket = claimString(payload, 'kx_market', 'market');
    const expectMarket = expect?.market ?? entry.market;
    if (expectMarket && tokenMarket && tokenMarket !== expectMarket) {
      throw new CoexistenceTokenError('MARKET_REJECTED', `Token market ${tokenMarket} does not match ${expectMarket}`);
    }
    if (expect?.market && !tokenMarket) {
      throw new CoexistenceTokenError('MARKET_REJECTED', 'Token missing required kx_market claim');
    }

    const tokenPop = claimString(payload, 'kx_population', 'population');
    const expectPop = expect?.population ?? entry.population;
    if (expectPop && tokenPop && tokenPop !== expectPop) {
      throw new CoexistenceTokenError('POPULATION_REJECTED', `Token population ${tokenPop} does not match ${expectPop}`);
    }
    if (expect?.population && !tokenPop) {
      throw new CoexistenceTokenError('POPULATION_REJECTED', 'Token missing required kx_population claim');
    }

    // Realm / user pool — from claim or issuer path; must match trust row when configured.
    const tokenPool = claimString(payload, 'kx_pool_or_realm', 'pool_or_realm', 'cognito:user_pool_id') ?? poolOrRealmFromIssuer(entry.issuer, entry.provider);
    if (entry.poolOrRealm) {
      if (tokenPool && tokenPool !== entry.poolOrRealm) {
        throw new CoexistenceTokenError(
          entry.provider === 'keycloak' ? 'REALM_REJECTED' : 'POOL_REJECTED',
          `Token realm/pool ${tokenPool} does not match ${entry.poolOrRealm}`,
        );
      }
      const fromIss = poolOrRealmFromIssuer(entry.issuer, entry.provider);
      if (fromIss && fromIss !== entry.poolOrRealm) {
        throw new CoexistenceTokenError(
          entry.provider === 'keycloak' ? 'REALM_REJECTED' : 'POOL_REJECTED',
          'Issuer path does not match configured poolOrRealm',
        );
      }
    }

    // auth_time + MFA
    const nowMs = (this.opts.now?.() ?? new Date()).getTime();
    const authTime = claimNumber(payload, 'auth_time');
    if (expect?.maxAuthAgeSeconds != null) {
      if (authTime == null) throw new CoexistenceTokenError('AUTH_TIME_REJECTED', 'Token missing auth_time');
      if (authTime * 1000 > nowMs + (this.opts.clockToleranceSeconds ?? 60) * 1000) {
        throw new CoexistenceTokenError('AUTH_TIME_REJECTED', 'auth_time is in the future');
      }
      if (nowMs / 1000 - authTime > expect.maxAuthAgeSeconds) {
        throw new CoexistenceTokenError('AUTH_TIME_REJECTED', 'auth_time exceeds max age');
      }
    }
    if (expect?.requiredAcr) {
      const acr = claimString(payload, 'acr');
      if (acr !== expect.requiredAcr) {
        throw new CoexistenceTokenError('MFA_INSUFFICIENT', `Required acr ${expect.requiredAcr}, got ${String(acr)}`);
      }
    }

    // Assignment version (stale config revision)
    if (expect?.requireAssignmentVersion) {
      if (entry.assignmentVersion == null) {
        throw new CoexistenceTokenError('ASSIGNMENT_STALE', 'Trusted issuer has no assignment version');
      }
      const tokenVer = claimNumber(payload, 'kx_assignment_version', 'assignment_version');
      if (tokenVer == null || tokenVer !== entry.assignmentVersion) {
        throw new CoexistenceTokenError('ASSIGNMENT_STALE', `Token assignment version ${String(tokenVer)} is stale (need ${entry.assignmentVersion})`);
      }
    }

    // Revocation
    if (this.opts.isRevoked) {
      const jti = claimString(payload, 'jti');
      if (!jti) throw new CoexistenceTokenError('CLAIM_INVALID', 'Token missing jti for revocation check');
      if (await Promise.resolve(this.opts.isRevoked(jti))) {
        throw new CoexistenceTokenError('REVOKED', 'Token jti has been revoked');
      }
    }

    const identity = await Promise.resolve(this.opts.bindings.findByBinding(entry.issuer, payload.sub));
    if (!identity) throw new CoexistenceTokenError('BINDING_REQUIRED', 'No Passport binding for this issuer and subject');
    const binding = identity.bindings.find((b) => b.issuer === entry.issuer && b.subject === payload.sub);
    if (!binding || binding.status !== 'active') throw new CoexistenceTokenError('BINDING_INACTIVE', 'Provider binding is not active');
    if (identity.status !== 'active') throw new CoexistenceTokenError('IDENTITY_INACTIVE', 'Canonical identity is not active');

    // Cross-provider takeover: binding provider must match the trusted issuer's provider.
    if (binding.provider !== entry.provider) {
      throw new CoexistenceTokenError('CROSS_PROVIDER_TAKEOVER', 'Binding provider does not match token issuer provider');
    }

    // Workforce status gate
    const pop = expect?.population ?? entry.population ?? tokenPop;
    if (pop === 'workforce' && this.opts.workforceStatus) {
      const status = await Promise.resolve(this.opts.workforceStatus(identity.sub));
      if (status !== 'active') {
        throw new CoexistenceTokenError('WORKFORCE_INACTIVE', `Workforce status is ${String(status)}`);
      }
    }

    return {
      canonicalSub: identity.sub,
      provider: entry.provider,
      issuer: entry.issuer,
      providerSubject: payload.sub,
      mode: this.opts.mode,
      claims: payload,
    };
  }
}
