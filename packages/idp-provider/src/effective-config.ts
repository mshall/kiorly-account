/**
 * FINAL-SEC-02 — Effective IdP configuration for authentication runtime.
 *
 * Precedence (later layers override earlier; emergency may only narrow):
 *   bootstrap → env → market → region → population → client
 *   → approved durable revision → emergency restrictions
 *
 * Static `config/idp.json` / `MultiProviderIdpConfig` may bootstrap. Once an
 * ACTIVE durable revision exists for a provider+scope, it governs that provider's
 * issuer, audiences, client binding, and enablement. Bootstrap must not silently
 * override an approved effective revision. Validation failure fails closed
 * (no less-restrictive fallback). Cache is generation-keyed and invalidated on
 * config activation / pause / rollback.
 */
import {
  resolveScopeConfig,
  trustedIssuersFor,
  type MultiProviderIdpConfig,
  type MultiProviderScopeConfig,
  type ProviderEndpointConfig,
  type TrustedIssuerAllowList,
} from './config.js';
import type { ProviderConfigBody, ProviderConfigState, ScopeKind } from './control-plane/provider-config.js';
import type { IdpBackendKind, IdpOperatingMode } from './types.js';

export const EFFECTIVE_CONFIG_PRECEDENCE = [
  'bootstrap',
  'env',
  'market',
  'region',
  'population',
  'client',
  'approved_durable_revision',
  'emergency_restrictions',
] as const;

export type EffectiveConfigLayer = (typeof EFFECTIVE_CONFIG_PRECEDENCE)[number];

export class EffectiveConfigError extends Error {
  constructor(
    readonly code:
      | 'VALIDATION_FAILED'
      | 'UNAUTHORIZED_CHANGE'
      | 'LESS_RESTRICTIVE_DENIED'
      | 'DISABLED_ISSUER'
      | 'STALE_CACHE',
    message: string,
  ) {
    super(message);
    this.name = 'EffectiveConfigError';
  }
}

/** Durable revision snapshot used at resolve time (Passport DB / control plane). */
export interface DurableProviderRevision {
  id: string;
  provider: IdpBackendKind;
  revision: number;
  state: Extract<ProviderConfigState, 'ACTIVE' | 'PAUSED' | 'SUPERSEDED' | 'ROLLED_BACK'>;
  scopeKind: ScopeKind;
  scopeKey: string;
  config: ProviderConfigBody;
  /** Optional digest for cache keys / audit. */
  configDigest?: string;
}

export interface EmergencyRestrictions {
  /** Force-disable providers regardless of bootstrap/durable enabled flags. */
  disabledProviders?: readonly IdpBackendKind[];
  /** Intersect trusted issuers (never union/expand). */
  issuerAllowList?: readonly string[];
  /** Intersect audiences (never expand). */
  audienceAllowList?: readonly string[];
  /** Intersect client ids (never expand). */
  clientIdAllowList?: readonly string[];
  /** Operator pause mirrored onto issuer entries. */
  pausedProviders?: readonly IdpBackendKind[];
  note?: string;
}

export interface ResolveEffectiveConfigInput {
  bootstrap: MultiProviderIdpConfig;
  environment?: string;
  market?: string;
  region?: string;
  population?: string;
  /** Optional client-scoped overlays (narrow only). */
  clientId?: string;
  clientAudienceAllowList?: readonly string[];
  /** ACTIVE / PAUSED durable revisions for this deployment scope. */
  durableRevisions?: readonly DurableProviderRevision[];
  emergency?: EmergencyRestrictions;
  /**
   * When true (default), a durable ACTIVE body that fails structural checks
   * throws rather than falling back to broader bootstrap trust.
   */
  failClosed?: boolean;
}

export interface EffectiveProviderEndpoint extends ProviderEndpointConfig {
  /** Source of the winning endpoint definition. */
  source: 'bootstrap' | 'approved_durable_revision';
  revisionId?: string;
  revision?: number;
  paused?: boolean;
  /** Client ids accepted for client_id / azp (separate from audiences). */
  clientIds: string[];
  audiences: string[];
}

export interface EffectiveIdpConfig {
  /** Multi-provider config shaped for existing verifiers (scope providers rewritten). */
  cfg: MultiProviderIdpConfig;
  scope: MultiProviderScopeConfig;
  operatingModeHint: IdpOperatingMode;
  providers: EffectiveProviderEndpoint[];
  trustedIssuers: TrustedIssuerAllowList;
  /** Accepted OAuth client ids (azp / client_id), distinct from resource audiences. */
  trustedClientIds: string[];
  layersApplied: EffectiveConfigLayer[];
  durableRevisionIds: string[];
  cacheKey: string;
}

function intersectSorted(a: readonly string[], b: readonly string[] | undefined): string[] {
  if (!b) return [...new Set(a)].sort();
  const allow = new Set(b);
  return [...new Set(a.filter((x) => allow.has(x)))].sort();
}

function assertNoExpansion(before: readonly string[], after: readonly string[], label: string): void {
  const b = new Set(before);
  for (const x of after) {
    if (!b.has(x)) {
      throw new EffectiveConfigError(
        'LESS_RESTRICTIVE_DENIED',
        `Emergency/client layer attempted to expand ${label} with ${x}`,
      );
    }
  }
}

function durableToEndpoint(rev: DurableProviderRevision): EffectiveProviderEndpoint {
  const c = rev.config;
  if (!c.issuer?.trim()) {
    throw new EffectiveConfigError('VALIDATION_FAILED', `Durable revision ${rev.id} missing issuer`);
  }
  if (!Array.isArray(c.audiences) || c.audiences.length === 0) {
    throw new EffectiveConfigError('VALIDATION_FAILED', `Durable revision ${rev.id} missing audiences`);
  }
  const clientIds = c.clientId ? [c.clientId, ...c.audiences] : [...c.audiences];
  return {
    kind: c.kind,
    issuer: c.issuer.replace(/\/$/, ''),
    discoveryUrl: c.discoveryUrl,
    jwksUrl: c.jwksUrl,
    clientId: c.clientId,
    clientSecretRef: c.clientSecretRef,
    poolOrRealm: c.poolOrRealm,
    region: c.region,
    enabled: rev.state === 'ACTIVE',
    paused: rev.state === 'PAUSED',
    source: 'approved_durable_revision',
    revisionId: rev.id,
    revision: rev.revision,
    clientIds: [...new Set(clientIds)].sort(),
    audiences: [...new Set(c.audiences)].sort(),
  };
}

function bootstrapToEndpoint(
  p: ProviderEndpointConfig,
  audiences: string[],
): EffectiveProviderEndpoint {
  const clientIds = p.clientId ? [p.clientId, ...audiences] : [...audiences];
  return {
    ...p,
    issuer: p.issuer.replace(/\/$/, ''),
    source: 'bootstrap',
    clientIds: [...new Set(clientIds)].sort(),
    audiences: [...audiences].sort(),
    paused: false,
  };
}

/**
 * Resolve the effective authentication configuration for a scope.
 * Durable ACTIVE revisions govern matching providers; bootstrap fills gaps only.
 */
export function resolveEffectiveConfig(input: ResolveEffectiveConfigInput): EffectiveIdpConfig {
  const failClosed = input.failClosed !== false;
  const layersApplied: EffectiveConfigLayer[] = ['bootstrap'];
  if (input.environment) layersApplied.push('env');
  if (input.market) layersApplied.push('market');
  if (input.region) layersApplied.push('region');
  if (input.population) layersApplied.push('population');
  if (input.clientId || input.clientAudienceAllowList) layersApplied.push('client');

  const baseScope = resolveScopeConfig(input.bootstrap, {
    environment: input.environment,
    market: input.market,
    population: input.population,
  });
  const bootstrapTrust = trustedIssuersFor(input.bootstrap, baseScope);

  // Region layer: narrow providers whose region matches when region is set (bootstrap filter).
  let bootstrapProviders = baseScope.providers;
  if (input.region) {
    bootstrapProviders = bootstrapProviders.filter(
      (p) => !p.region || p.region === input.region || p.kind === 'keycloak',
    );
  }

  const byKind = new Map<IdpBackendKind, EffectiveProviderEndpoint>();
  for (const p of bootstrapProviders) {
    byKind.set(p.kind, bootstrapToEndpoint(p, bootstrapTrust.audiences));
  }

  const durableIds: string[] = [];
  const durable = input.durableRevisions ?? [];
  if (durable.length) layersApplied.push('approved_durable_revision');

  for (const rev of durable) {
    if (rev.state !== 'ACTIVE' && rev.state !== 'PAUSED') continue;
    // Scope match: revision must bind to the resolved environment/market/population key when kinds align.
    const scopeMatches =
      (rev.scopeKind === 'environment' && rev.scopeKey === (input.environment ?? baseScope.key)) ||
      (rev.scopeKind === 'market' && rev.scopeKey === input.market) ||
      (rev.scopeKind === 'population' && rev.scopeKey === input.population) ||
      (rev.scopeKind === baseScope.scope && rev.scopeKey === baseScope.key);
    if (!scopeMatches) continue;
    try {
      const endpoint = durableToEndpoint(rev);
      // Approved durable revision wins over bootstrap for this provider — never the reverse.
      byKind.set(rev.provider, endpoint);
      durableIds.push(rev.id);
    } catch (e) {
      if (failClosed) throw e;
      throw new EffectiveConfigError('VALIDATION_FAILED', `Durable revision ${rev.id} invalid`);
    }
  }

  let issuers = [...bootstrapTrust.issuers];
  let audiences = [...bootstrapTrust.audiences];
  let clientIds = [...new Set([...audiences, ...[...byKind.values()].flatMap((p) => p.clientIds)])];

  // Replace issuer/audience unions with durable-governed sets when any durable ACTIVE exists.
  const durableActive = [...byKind.values()].filter((p) => p.source === 'approved_durable_revision');
  if (durableActive.length) {
    const dIssuers = durableActive.filter((p) => p.enabled && !p.paused).map((p) => p.issuer);
    const dAud = [...new Set(durableActive.flatMap((p) => p.audiences))];
    const dClients = [...new Set(durableActive.flatMap((p) => p.clientIds))];
    // Still allow bootstrap issuers only for providers without a durable revision.
    const bootstrapOnly = [...byKind.values()]
      .filter((p) => p.source === 'bootstrap' && p.enabled)
      .map((p) => p.issuer);
    issuers = [...new Set([...dIssuers, ...bootstrapOnly])];
    audiences = dAud.length ? dAud : audiences;
    clientIds = dClients.length ? dClients : clientIds;
  }

  // Client layer — narrow only.
  if (input.clientAudienceAllowList) {
    const next = intersectSorted(audiences, input.clientAudienceAllowList);
    assertNoExpansion(audiences, next, 'audiences');
    audiences = next;
  }
  if (input.clientId) {
    const next = intersectSorted(clientIds, [input.clientId]);
    if (!next.length) {
      throw new EffectiveConfigError('UNAUTHORIZED_CHANGE', `Client ${input.clientId} is not trusted`);
    }
    clientIds = next;
  }

  // Emergency restrictions — narrow only; never expand trust.
  if (input.emergency) {
    layersApplied.push('emergency_restrictions');
    const em = input.emergency;
    if (em.disabledProviders?.length) {
      for (const kind of em.disabledProviders) {
        const hit = byKind.get(kind);
        if (hit) byKind.set(kind, { ...hit, enabled: false });
      }
    }
    if (em.pausedProviders?.length) {
      for (const kind of em.pausedProviders) {
        const hit = byKind.get(kind);
        if (hit) byKind.set(kind, { ...hit, paused: true, enabled: hit.enabled });
      }
    }
    if (em.issuerAllowList) {
      const next = intersectSorted(issuers, em.issuerAllowList);
      assertNoExpansion(issuers, next, 'issuers');
      issuers = next;
    }
    if (em.audienceAllowList) {
      const next = intersectSorted(audiences, em.audienceAllowList);
      assertNoExpansion(audiences, next, 'audiences');
      audiences = next;
    }
    if (em.clientIdAllowList) {
      const next = intersectSorted(clientIds, em.clientIdAllowList);
      assertNoExpansion(clientIds, next, 'clientIds');
      clientIds = next;
    }
  }

  // Drop providers whose issuer was removed by narrowing.
  const issuerSet = new Set(issuers);
  for (const [kind, p] of [...byKind.entries()]) {
    if (p.enabled && p.issuer && !issuerSet.has(p.issuer)) {
      // Disabled issuer must not authenticate — mark disabled rather than keep trusted.
      byKind.set(kind, { ...p, enabled: false });
    }
  }

  const providers = [...byKind.values()];
  const scopeProviders: ProviderEndpointConfig[] = providers.map((p) => ({
    kind: p.kind,
    issuer: p.issuer,
    discoveryUrl: p.discoveryUrl,
    jwksUrl: p.jwksUrl,
    clientId: p.clientId,
    clientSecretRef: p.clientSecretRef,
    poolOrRealm: p.poolOrRealm,
    region: p.region,
    enabled: Boolean(p.enabled && !p.paused),
  }));

  const scope: MultiProviderScopeConfig = {
    ...baseScope,
    providers: scopeProviders,
    trustedIssuers: { issuers: [...issuers].sort(), audiences: [...audiences].sort() },
  };

  const cfg: MultiProviderIdpConfig = {
    ...input.bootstrap,
    // Effective global trust mirrors resolved scope — avoids bootstrap globals re-expanding.
    globalTrustedIssuers: { issuers: [...issuers].sort(), audiences: [...audiences].sort() },
    scopes: [
      scope,
      ...input.bootstrap.scopes.filter((s) => !(s.scope === scope.scope && s.key === scope.key)),
    ],
  };

  const cacheKey = [
    scope.scope,
    scope.key,
    input.region ?? '',
    input.clientId ?? '',
    durableIds.slice().sort().join(','),
    issuers.join('|'),
    audiences.join('|'),
    clientIds.join('|'),
    providers.map((p) => `${p.kind}:${p.enabled}:${p.paused ? 1 : 0}:${p.issuer}`).join(';'),
  ].join('::');

  return {
    cfg,
    scope,
    operatingModeHint: scope.operatingMode,
    providers,
    trustedIssuers: scope.trustedIssuers,
    trustedClientIds: [...clientIds].sort(),
    layersApplied: [...new Set(layersApplied)],
    durableRevisionIds: durableIds,
    cacheKey,
  };
}

/** True when issuer is not enabled on the effective config (disabled / paused / absent). */
export function isIssuerRejectedByEffectiveConfig(effective: EffectiveIdpConfig, issuer: string): boolean {
  const hit = effective.providers.find((p) => p.issuer === issuer);
  if (!hit) return true;
  if (!hit.enabled || hit.paused) return true;
  return !effective.trustedIssuers.issuers.includes(issuer);
}

/**
 * In-memory effective-config cache with generation invalidation (FINAL-SEC-02).
 * Stale generations must not expand access — callers compare generation tokens.
 */
export class EffectiveConfigCache {
  private generation = 1;
  private readonly map = new Map<string, { generation: number; value: EffectiveIdpConfig }>();

  getGeneration(): number {
    return this.generation;
  }

  /** Bump generation so cached entries are treated as stale. */
  invalidate(reason?: string): number {
    this.generation += 1;
    this.map.clear();
    void reason;
    return this.generation;
  }

  get(cacheKey: string): EffectiveIdpConfig | undefined {
    const hit = this.map.get(cacheKey);
    if (!hit) return undefined;
    if (hit.generation !== this.generation) {
      this.map.delete(cacheKey);
      throw new EffectiveConfigError('STALE_CACHE', 'Effective config cache generation moved');
    }
    return hit.value;
  }

  set(cacheKey: string, value: EffectiveIdpConfig): void {
    this.map.set(cacheKey, { generation: this.generation, value });
  }

  resolve(input: ResolveEffectiveConfigInput): EffectiveIdpConfig {
    const probe = resolveEffectiveConfig(input);
    const cached = this.map.get(probe.cacheKey);
    if (cached && cached.generation === this.generation) return cached.value;
    this.set(probe.cacheKey, probe);
    return probe;
  }
}

/** Process-wide cache used by Passport runtime; tests may construct their own. */
export const sharedEffectiveConfigCache = new EffectiveConfigCache();
