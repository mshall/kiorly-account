/**
 * Build a coexistence token verifier from multi-provider / effective config
 * (CLOSE-013 / FINAL-GAP-02 / FINAL-SEC-02 / FINAL-SEC-03).
 *
 * Trusted issuers are taken from the resolved environment/market/population scope only
 * (or from an already-resolved EffectiveIdpConfig). Disabled providers and issuers outside
 * that allow-list never get a JWKS entry — wrong realm/pool/environment tokens therefore
 * fail at ISSUER_REJECTED before signature work.
 *
 * Live Keycloak cutover stays OFF until an operator enables the provider AND transitions mode.
 */
import { createRemoteJWKSet, type JWTVerifyGetKey } from 'jose';
import {
  resolveScopeConfig,
  trustedIssuersFor,
  type MultiProviderIdpConfig,
  type MultiProviderScopeConfig,
  type ProviderEndpointConfig,
} from './config.js';
import type { EffectiveIdpConfig, EffectiveProviderEndpoint } from './effective-config.js';
import {
  CoexistenceTokenVerifier,
  type BindingLookup,
  type SessionRevocationLookup,
  type TrustedIssuerEntry,
  type VerifiedCoexistenceToken,
} from './token-verification.js';
import type { IdpOperatingMode } from './types.js';

export interface BuildCoexistenceVerifierOpts {
  mode: IdpOperatingMode;
  cfg: MultiProviderIdpConfig;
  /** Prefer explicit scope; otherwise resolve from environment/market/population. */
  scope?: MultiProviderScopeConfig;
  /** When set, trusted issuers / audiences / clientIds / paused come from effective config. */
  effective?: EffectiveIdpConfig;
  environment?: string;
  market?: string;
  population?: string;
  bindings: BindingLookup;
  /**
   * Extra synthetic issuers for isolated tests only (never production).
   * Each entry must still match `mode` routing to be accepted.
   */
  extraIssuers?: readonly TrustedIssuerEntry[];
  /** Override JWKS resolver (tests inject local keys). Must return jose getKey. */
  getKeyForIssuer?: (issuer: string, provider: ProviderEndpointConfig) => JWTVerifyGetKey;
  clockToleranceSeconds?: number;
  now?: () => Date;
  maxAccessTokenAgeSeconds?: number;
  sessions?: SessionRevocationLookup;
  rejectExternalAdminClaims?: boolean;
}

function defaultJwksUrl(provider: ProviderEndpointConfig): string {
  if (provider.jwksUrl) return provider.jwksUrl;
  if (provider.kind === 'keycloak') {
    return `${provider.issuer.replace(/\/$/, '')}/protocol/openid-connect/certs`;
  }
  return `${provider.issuer.replace(/\/$/, '')}/.well-known/jwks.json`;
}

function defaultGetKey(provider: ProviderEndpointConfig): JWTVerifyGetKey {
  return createRemoteJWKSet(new URL(defaultJwksUrl(provider)));
}

function entryFromProvider(
  provider: ProviderEndpointConfig | EffectiveProviderEndpoint,
  audiences: readonly string[],
  clientIds: readonly string[],
  getKeyForIssuer?: BuildCoexistenceVerifierOpts['getKeyForIssuer'],
): TrustedIssuerEntry {
  const paused = 'paused' in provider ? Boolean(provider.paused) : false;
  const effectiveClients =
    'clientIds' in provider && Array.isArray(provider.clientIds) && provider.clientIds.length
      ? provider.clientIds
      : provider.clientId
        ? [provider.clientId, ...clientIds]
        : [...clientIds];
  const effectiveAud =
    'audiences' in provider && Array.isArray(provider.audiences) && provider.audiences.length
      ? provider.audiences
      : [...audiences];
  return {
    issuer: provider.issuer,
    provider: provider.kind,
    audiences: effectiveAud.length ? effectiveAud : ['kiorly-api'],
    clientIds: effectiveClients.length ? effectiveClients : effectiveAud.length ? effectiveAud : ['kiorly-api'],
    getKey: getKeyForIssuer?.(provider.issuer, provider) ?? defaultGetKey(provider),
    paused,
    poolOrRealm: provider.poolOrRealm,
  };
}

/**
 * Resolve enabled providers whose issuer is on the trusted allow-list for this scope.
 * Keycloak entries with `enabled: false` are omitted — cutover stays OFF by default.
 */
export function trustedIssuerEntriesForScope(
  cfg: MultiProviderIdpConfig,
  scope: MultiProviderScopeConfig,
  getKeyForIssuer?: BuildCoexistenceVerifierOpts['getKeyForIssuer'],
  clientIds?: readonly string[],
): TrustedIssuerEntry[] {
  const allow = new Set(trustedIssuersFor(cfg, scope).issuers);
  const audiences = trustedIssuersFor(cfg, scope).audiences;
  const clients = clientIds?.length ? clientIds : audiences;
  const out: TrustedIssuerEntry[] = [];
  for (const provider of scope.providers) {
    if (!provider.enabled) continue;
    if (!provider.issuer || !allow.has(provider.issuer)) continue;
    out.push(entryFromProvider(provider, audiences, clients, getKeyForIssuer));
  }
  return out;
}

export function trustedIssuerEntriesFromEffective(
  effective: EffectiveIdpConfig,
  getKeyForIssuer?: BuildCoexistenceVerifierOpts['getKeyForIssuer'],
): TrustedIssuerEntry[] {
  const allow = new Set(effective.trustedIssuers.issuers);
  const out: TrustedIssuerEntry[] = [];
  for (const provider of effective.providers) {
    if (!provider.enabled && !provider.paused) continue;
    // Paused providers still get an entry so PROVIDER_PAUSED is distinguishable from ISSUER_REJECTED.
    if (!provider.issuer || (!allow.has(provider.issuer) && !provider.paused)) continue;
    if (!provider.enabled && provider.paused) {
      out.push(
        entryFromProvider(
          provider,
          effective.trustedIssuers.audiences,
          effective.trustedClientIds,
          getKeyForIssuer,
        ),
      );
      continue;
    }
    if (!provider.enabled) continue;
    if (!allow.has(provider.issuer)) continue;
    out.push(
      entryFromProvider(
        provider,
        effective.trustedIssuers.audiences,
        effective.trustedClientIds,
        getKeyForIssuer,
      ),
    );
  }
  return out;
}

export function buildCoexistenceVerifier(opts: BuildCoexistenceVerifierOpts): CoexistenceTokenVerifier {
  const scope =
    opts.effective?.scope ??
    opts.scope ??
    resolveScopeConfig(opts.cfg, {
      environment: opts.environment,
      market: opts.market,
      population: opts.population,
    });
  const issuers = [
    ...(opts.effective
      ? trustedIssuerEntriesFromEffective(opts.effective, opts.getKeyForIssuer)
      : trustedIssuerEntriesForScope(opts.cfg, scope, opts.getKeyForIssuer)),
    ...(opts.extraIssuers ?? []),
  ];
  return new CoexistenceTokenVerifier({
    mode: opts.mode,
    issuers,
    bindings: opts.bindings,
    clockToleranceSeconds: opts.clockToleranceSeconds,
    now: opts.now,
    maxAccessTokenAgeSeconds: opts.maxAccessTokenAgeSeconds,
    sessions: opts.sessions,
    rejectExternalAdminClaims: opts.rejectExternalAdminClaims,
  });
}

/**
 * Approved multi-provider verifier entry point (marketplace residual CLOSE-013 name).
 * No silent failover: a rejection throws CoexistenceTokenError; callers must not swap providers.
 */
export async function verifyCoexistenceToken(
  token: string,
  opts: BuildCoexistenceVerifierOpts,
  expect?: { tokenUse?: 'access' | 'id' },
): Promise<VerifiedCoexistenceToken> {
  return buildCoexistenceVerifier(opts).verify(token, expect);
}
