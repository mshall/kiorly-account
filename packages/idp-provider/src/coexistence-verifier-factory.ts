/**
 * Build a coexistence token verifier from multi-provider config (CLOSE-013 / FINAL-GAP-02).
 *
 * Trusted issuers are taken from the resolved environment/market/population scope only.
 * Disabled providers and issuers outside that allow-list never get a JWKS entry — wrong
 * realm/pool/environment tokens therefore fail at ISSUER_REJECTED before signature work.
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
import {
  CoexistenceTokenVerifier,
  type BindingLookup,
  type TrustedIssuerEntry,
  type VerifiedCoexistenceToken,
} from './token-verification.js';
import type { IdpOperatingMode } from './types.js';

export interface BuildCoexistenceVerifierOpts {
  mode: IdpOperatingMode;
  cfg: MultiProviderIdpConfig;
  /** Prefer explicit scope; otherwise resolve from environment/market/population. */
  scope?: MultiProviderScopeConfig;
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

/**
 * Resolve enabled providers whose issuer is on the trusted allow-list for this scope.
 * Keycloak entries with `enabled: false` are omitted — cutover stays OFF by default.
 */
export function trustedIssuerEntriesForScope(
  cfg: MultiProviderIdpConfig,
  scope: MultiProviderScopeConfig,
  getKeyForIssuer?: BuildCoexistenceVerifierOpts['getKeyForIssuer'],
): TrustedIssuerEntry[] {
  const allow = new Set(trustedIssuersFor(cfg, scope).issuers);
  const audiences = trustedIssuersFor(cfg, scope).audiences;
  const out: TrustedIssuerEntry[] = [];
  for (const provider of scope.providers) {
    if (!provider.enabled) continue;
    if (!provider.issuer || !allow.has(provider.issuer)) continue;
    out.push({
      issuer: provider.issuer,
      provider: provider.kind,
      audiences: audiences.length ? audiences : ['kiorex-api'],
      getKey: getKeyForIssuer?.(provider.issuer, provider) ?? defaultGetKey(provider),
    });
  }
  return out;
}

export function buildCoexistenceVerifier(opts: BuildCoexistenceVerifierOpts): CoexistenceTokenVerifier {
  const scope =
    opts.scope ??
    resolveScopeConfig(opts.cfg, {
      environment: opts.environment,
      market: opts.market,
      population: opts.population,
    });
  const issuers = [
    ...trustedIssuerEntriesForScope(opts.cfg, scope, opts.getKeyForIssuer),
    ...(opts.extraIssuers ?? []),
  ];
  return new CoexistenceTokenVerifier({
    mode: opts.mode,
    issuers,
    bindings: opts.bindings,
    clockToleranceSeconds: opts.clockToleranceSeconds,
    now: opts.now,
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
