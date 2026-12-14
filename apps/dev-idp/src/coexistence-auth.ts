/**
 * Live Passport API bearer path for multi-provider tokens
 * (CLOSE-013 / FINAL-GAP-02 / FINAL-SEC-02 / FINAL-SEC-03 / FINAL-R9-01).
 *
 * Passport-issued tokens (iss === this issuer) keep the oidc-provider session/grant path.
 * External Cognito/Keycloak tokens go through `verifyCoexistenceToken` — trusted issuer,
 * separate audience/client binding, operating-mode routing, signature, binding — with no
 * silent failover.
 *
 * FINAL-SEC-02: approved durable IdP config revisions govern runtime via
 * `resolveEffectiveConfig` (bootstrap → env/market/region/population/client → durable →
 * emergency). Static config may bootstrap; it must not silently override ACTIVE revisions.
 *
 * FINAL-SEC-03 / FINAL-R9-01: do not synthesize sid/jti as proof of an active provider session.
 * Bound by short-lived access tokens + wired SessionRevocationLookup (denylist / lifecycle /
 * account suspension / assignment-version). External admin/role claims never authorize
 * Kiorly permissions.
 *
 * Default config keeps Cognito continuation; Keycloak stays disabled until an operator enables it.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createLocalJWKSet, type JWK, type JWTVerifyGetKey } from 'jose';
import {
  CoexistenceTokenError,
  parseMultiProviderConfig,
  resolveEffectiveConfig,
  sharedEffectiveConfigCache,
  stripExternalAuthorizationClaims,
  verifyCoexistenceToken,
  type DurableIdpPersistence,
  type DurableProviderRevision,
  type EffectiveIdpConfig,
  type IdpOperatingMode,
  type TrustedIssuerEntry,
  type VerifiedCoexistenceToken,
} from '@kiorly/idp-provider';
import { REPO_ROOT } from './config.js';
import type { Deployment } from './services.js';
import type { Accounts } from './accounts.js';
import { createPassportSessionRevocationLookup } from './session-revocation.js';

export type CoexistenceCaller = {
  sub: string;
  sessionUid?: string;
  jti: string;
  sid: string;
  clientId: string;
  acr?: string;
  amr?: string[];
  authTime?: number;
  scope?: string;
  orgs?: unknown;
  /** True when sid was absent — caller must not treat sid as provider-session proof. */
  sessionProofAbsent?: boolean;
};

export type CoexistenceAuthDeps = {
  now: () => number;
  ctx: { deployment: Deployment; accounts?: Accounts; pool?: import('./db.js').Pool };
  idpPersistence?: DurableIdpPersistence;
  idpControlPlane?: {
    ensureModeRow(): Promise<IdpOperatingMode>;
    listRuntimeProviderRevisions(): Promise<DurableProviderRevision[]>;
    breakGlassModeFlags(): Promise<{ breakGlass: boolean; pausedProviders: Array<'cognito' | 'keycloak'> }>;
    bootstrapMultiProviderConfig(): ReturnType<typeof parseMultiProviderConfig>;
  };
};

let cachedBootstrap: ReturnType<typeof parseMultiProviderConfig> | undefined;

export function loadMultiProviderConfig() {
  if (cachedBootstrap) return cachedBootstrap;
  const raw = JSON.parse(readFileSync(path.join(REPO_ROOT, 'config/idp.json'), 'utf8')) as { multiProvider?: unknown };
  cachedBootstrap = parseMultiProviderConfig(
    raw.multiProvider ?? { schemaVersion: 1, defaultOperatingMode: 'COGNITO_ONLY', scopes: [] },
  );
  return cachedBootstrap;
}

/** Test helper: drop bootstrap file cache (does not clear effective-config generation). */
export function resetMultiProviderConfigCacheForTests(): void {
  cachedBootstrap = undefined;
}

/** Test-only synthetic issuers (JSON array). Never set in production. */
export function parseTestExtraIssuers(env: NodeJS.ProcessEnv = process.env): TrustedIssuerEntry[] {
  const raw = env.KX_COEXISTENCE_TEST_ISSUERS?.trim();
  if (!raw) return [];
  if (env.NODE_ENV === 'production' || env.KX_PUBLIC_MODE === 'true') {
    throw new Error('KX_COEXISTENCE_TEST_ISSUERS is forbidden in production/public mode');
  }
  const parsed = JSON.parse(raw) as Array<{
    issuer: string;
    provider: 'cognito' | 'keycloak';
    audiences: string[];
    clientIds?: string[];
    jwks: { keys: JWK[] };
    paused?: boolean;
  }>;
  return parsed.map((e) => ({
    issuer: e.issuer,
    provider: e.provider,
    audiences: e.audiences,
    clientIds: e.clientIds ?? e.audiences,
    getKey: createLocalJWKSet({ keys: e.jwks.keys }) as JWTVerifyGetKey,
    paused: e.paused,
  }));
}

/**
 * Resolve effective auth config: bootstrap file + ACTIVE durable revisions + emergency.
 * Uses generation-keyed cache; activation/mode change invalidates.
 */
export async function resolveRuntimeEffectiveConfig(d: CoexistenceAuthDeps): Promise<EffectiveIdpConfig> {
  const bootstrap = d.idpControlPlane?.bootstrapMultiProviderConfig() ?? loadMultiProviderConfig();
  const durable = d.idpControlPlane ? await d.idpControlPlane.listRuntimeProviderRevisions() : [];
  const flags = d.idpControlPlane
    ? await d.idpControlPlane.breakGlassModeFlags()
    : { breakGlass: false, pausedProviders: [] as Array<'cognito' | 'keycloak'> };

  const input = {
    bootstrap,
    environment: d.ctx.deployment.environment,
    market: process.env.KX_MARKET?.trim() || undefined,
    region: process.env.KX_REGION?.trim() || undefined,
    population: process.env.KX_POPULATION?.trim() || undefined,
    durableRevisions: durable,
    emergency: {
      pausedProviders: flags.pausedProviders,
      note: flags.breakGlass ? 'break_glass' : undefined,
    },
    failClosed: true as const,
  };

  try {
    return sharedEffectiveConfigCache.resolve(input);
  } catch (e) {
    if (e instanceof Error && e.name === 'EffectiveConfigError') throw e;
    // Fail closed: do not serve bootstrap-only broader trust after merge failure.
    throw e;
  }
}

/**
 * Verify an external multi-provider access token via `verifyCoexistenceToken`.
 * Returns undefined on any rejection — callers must not attempt another provider.
 */
export async function authenticateCoexistenceBearer(
  d: CoexistenceAuthDeps,
  token: string,
): Promise<CoexistenceCaller | undefined> {
  if (!d.idpPersistence || !d.idpControlPlane) return undefined;
  try {
    const mode = await d.idpControlPlane.ensureModeRow();
    const effective = await resolveRuntimeEffectiveConfig(d);
    // FINAL-R9-01: wire real SessionRevocationLookup — denylist, lifecycle, account, assignment.
    const pool = d.ctx.pool;
    const sessions =
      pool &&
      createPassportSessionRevocationLookup({
        pool,
        accounts: d.ctx.accounts,
        lifecycle: d.idpPersistence.lifecycle,
        now: () => new Date(d.now() * 1000),
      });

    const verified: VerifiedCoexistenceToken = await verifyCoexistenceToken(
      token,
      {
        mode,
        cfg: effective.cfg,
        effective,
        environment: d.ctx.deployment.environment,
        market: process.env.KX_MARKET?.trim() || undefined,
        population: process.env.KX_POPULATION?.trim() || undefined,
        bindings: d.idpPersistence.registry,
        extraIssuers: parseTestExtraIssuers(process.env),
        now: () => new Date(d.now() * 1000),
        // Short-lived access tokens are the primary revocation bound when sid is absent.
        maxAccessTokenAgeSeconds: Number(process.env.KX_COEXISTENCE_MAX_ACCESS_AGE ?? 3600),
        ...(sessions ? { sessions } : {}),
      },
      { tokenUse: 'access' },
    );

    const rawClaims = verified.claims as Record<string, unknown>;
    const claims = stripExternalAuthorizationClaims(rawClaims) as {
      jti?: string;
      sid?: string;
      client_id?: string;
      azp?: string;
      act?: unknown;
      acr?: string;
      amr?: string[];
      auth_time?: number;
      scope?: string;
      kx_orgs?: unknown;
    };
    if (claims.act) return undefined;

    const clientId =
      (typeof claims.client_id === 'string' && claims.client_id) ||
      (typeof claims.azp === 'string' && claims.azp) ||
      (typeof verified.claims.aud === 'string'
        ? verified.claims.aud
        : Array.isArray(verified.claims.aud)
          ? String(verified.claims.aud[0] ?? '')
          : '');
    if (!clientId) return undefined;

    // FINAL-SEC-03: never synthesize sid/jti as proof of an active provider session.
    const jti = verified.jti ?? (typeof claims.jti === 'string' && claims.jti ? claims.jti : '');
    const sid = verified.sid ?? (typeof claims.sid === 'string' && claims.sid ? claims.sid : '');
    const sessionProofAbsent = !sid;

    return {
      sub: verified.canonicalSub,
      // No Passport sessionUid for external tokens without an exchanged session.
      jti: jti || `ephemeral:${verified.provider}:${verified.providerSubject}:${verified.claims.iat ?? d.now()}`,
      sid,
      clientId,
      acr: claims.acr,
      amr: claims.amr,
      authTime: claims.auth_time,
      scope: claims.scope,
      // External kx_orgs are not an authorization source — omit elevation vectors.
      orgs: undefined,
      sessionProofAbsent,
    };
  } catch (e) {
    if (e instanceof CoexistenceTokenError) return undefined;
    return undefined;
  }
}
