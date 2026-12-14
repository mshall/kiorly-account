/**
 * Live Passport API bearer path for multi-provider tokens (CLOSE-013 / FINAL-GAP-02).
 *
 * Passport-issued tokens (iss === this issuer) keep the oidc-provider session/grant path.
 * External Cognito/Keycloak tokens go through `verifyCoexistenceToken` — trusted issuer,
 * audience/client, operating-mode routing, signature, binding — with no silent failover.
 *
 * Default config keeps Cognito continuation; Keycloak stays disabled until an operator enables it.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createLocalJWKSet, type JWK, type JWTVerifyGetKey } from 'jose';
import {
  CoexistenceTokenError,
  parseMultiProviderConfig,
  verifyCoexistenceToken,
  type DurableIdpPersistence,
  type IdpOperatingMode,
  type TrustedIssuerEntry,
  type VerifiedCoexistenceToken,
} from '@kiorly/idp-provider';
import { REPO_ROOT } from './config.js';
import type { Deployment } from './services.js';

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
};

export type CoexistenceAuthDeps = {
  now: () => number;
  ctx: { deployment: Deployment };
  idpPersistence?: DurableIdpPersistence;
  idpControlPlane?: { ensureModeRow(): Promise<IdpOperatingMode> };
};

let cachedMp: ReturnType<typeof parseMultiProviderConfig> | undefined;

export function loadMultiProviderConfig() {
  if (cachedMp) return cachedMp;
  const raw = JSON.parse(readFileSync(path.join(REPO_ROOT, 'config/idp.json'), 'utf8')) as { multiProvider?: unknown };
  cachedMp = parseMultiProviderConfig(
    raw.multiProvider ?? { schemaVersion: 1, defaultOperatingMode: 'COGNITO_ONLY', scopes: [] },
  );
  return cachedMp;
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
    jwks: { keys: JWK[] };
    paused?: boolean;
  }>;
  return parsed.map((e) => ({
    issuer: e.issuer,
    provider: e.provider,
    audiences: e.audiences,
    getKey: createLocalJWKSet({ keys: e.jwks.keys }) as JWTVerifyGetKey,
    paused: e.paused,
  }));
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
    const cfg = loadMultiProviderConfig();
    const verified: VerifiedCoexistenceToken = await verifyCoexistenceToken(
      token,
      {
        mode,
        cfg,
        environment: d.ctx.deployment.environment,
        market: process.env.KX_MARKET?.trim() || undefined,
        population: process.env.KX_POPULATION?.trim() || undefined,
        bindings: d.idpPersistence.registry,
        extraIssuers: parseTestExtraIssuers(process.env),
        now: () => new Date(d.now() * 1000),
      },
      { tokenUse: 'access' },
    );

    const claims = verified.claims as {
      jti?: string;
      sid?: string;
      client_id?: string;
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
      (typeof verified.claims.aud === 'string'
        ? verified.claims.aud
        : Array.isArray(verified.claims.aud)
          ? String(verified.claims.aud[0] ?? '')
          : '');
    if (!clientId) return undefined;
    const jti =
      typeof claims.jti === 'string' && claims.jti
        ? claims.jti
        : `coexist:${verified.provider}:${verified.providerSubject}`;
    const sid =
      typeof claims.sid === 'string' && claims.sid ? claims.sid : `coexist:${verified.canonicalSub}`;
    return {
      sub: verified.canonicalSub,
      jti,
      sid,
      clientId,
      acr: claims.acr,
      amr: claims.amr,
      authTime: claims.auth_time,
      scope: claims.scope,
      orgs: claims.kx_orgs,
    };
  } catch (e) {
    if (e instanceof CoexistenceTokenError) return undefined;
    return undefined;
  }
}
