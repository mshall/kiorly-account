/**
 * FINAL-GAP-02 / CLOSE-013: wire verifyCoexistenceToken into Passport live OIDC bearer acceptance.
 *
 * Cognito remains the default (COGNITO_ONLY). Keycloak cutover stays OFF. This module does not
 * activate live coexistence — it only enforces mode-exact issuer trust when validating tokens.
 * Failures never fall back to a weaker jwtVerify path.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { importJWK, type JWK, type JWTVerifyGetKey } from 'jose';
import {
  parseMultiProviderConfig,
  resolveScopeConfig,
  trustedIssuersFor,
  verifyCoexistenceToken,
  CoexistenceTokenError,
  type IdpOperatingMode,
  type TrustedIssuerEntry,
  type CanonicalIdentity,
  type DurableIdpPersistence,
} from '@kiorly/idp-provider';
import type { Accounts } from './accounts.js';
import { REPO_ROOT } from './config.js';
import type { SigningKey } from './keys.js';
import type { Deployment } from './services.js';
import type { IdpControlPlane } from './idp-control-plane.js';

export interface CoexistenceAuthDeps {
  issuer: string;
  audience: string;
  key: SigningKey;
  accounts: Accounts;
  deployment: Deployment;
  idpControlPlane?: IdpControlPlane;
  idpPersistence?: DurableIdpPersistence;
  /** Epoch seconds. */
  now: () => number;
  /** Optional jti denylist (session revocation already covers Passport-native grants). */
  isRevoked?: (jti: string) => Promise<boolean> | boolean;
}

function loadMultiProvider() {
  const raw = JSON.parse(readFileSync(path.join(REPO_ROOT, 'config/idp.json'), 'utf8')) as { multiProvider?: unknown };
  return parseMultiProviderConfig(
    raw.multiProvider ?? { schemaVersion: 1, defaultOperatingMode: 'COGNITO_ONLY', scopes: [], globalTrustedIssuers: { issuers: [], audiences: [] } },
  );
}

async function passportGetKey(key: SigningKey): Promise<JWTVerifyGetKey> {
  const pub = await importJWK(key.publicJwk as JWK, 'RS256');
  return async () => pub;
}

/**
 * Binding lookup: Passport-native Cognito stand-in uses accounts.sub as the canonical identity.
 * External issuers resolve through durable provider_identity_bindings when persistence is wired.
 */
export function createPassportBindingLookup(deps: {
  passportIssuer: string;
  accounts: Accounts;
  idpPersistence?: DurableIdpPersistence;
}): { findByBinding(issuer: string, subject: string): Promise<CanonicalIdentity | null> } {
  return {
    async findByBinding(issuer: string, subject: string): Promise<CanonicalIdentity | null> {
      if (deps.idpPersistence && issuer !== deps.passportIssuer) {
        return deps.idpPersistence.registry.findByBinding(issuer, subject);
      }
      const account = await deps.accounts.findAnyBySub(subject);
      if (!account) return null;
      const status = account.status === 'active' ? 'active' : account.status === 'deleted' ? 'deleted' : 'suspended';
      return {
        sub: account.sub,
        status,
        market: account.market,
        bindings: [
          {
            issuer,
            subject,
            provider: 'cognito',
            canonicalSub: account.sub,
            status: status === 'active' ? 'active' : 'suspended',
          },
        ],
      };
    },
  };
}

export async function resolveOperatingMode(deps: CoexistenceAuthDeps): Promise<IdpOperatingMode> {
  if (deps.idpControlPlane) {
    try {
      return await deps.idpControlPlane.ensureModeRow();
    } catch {
      /* fall through to config default — still Cognito continuation */
    }
  }
  return loadMultiProvider().defaultOperatingMode;
}

/**
 * Build trusted issuer rows for the current deployment environment from multiProvider config.
 * Only enabled providers that are routable under the operating mode are included by the verifier
 * (disabled / wrong-mode issuers are absent or marked enabled:false).
 */
export async function buildTrustedIssuers(
  deps: CoexistenceAuthDeps,
  mode: IdpOperatingMode,
): Promise<TrustedIssuerEntry[]> {
  const mp = loadMultiProvider();
  const scope = resolveScopeConfig(mp, { environment: deps.deployment.environment });
  const trust = trustedIssuersFor(mp, scope);
  const passportKey = await passportGetKey(deps.key);
  const entries: TrustedIssuerEntry[] = [];

  for (const p of scope.providers) {
    const audiences = trust.audiences.length ? trust.audiences : [deps.audience];
    const isPassportNative = p.issuer === deps.issuer || p.issuer.replace(/\/$/, '') === deps.issuer.replace(/\/$/, '');
    // Only attach a live JWKS getKey for the Passport-native Cognito stand-in in this process.
    // External Cognito/Keycloak JWKS wiring stays out of live cutover (cutover OFF); those issuers
    // are still listed when enabled so mode/issuer policy can deny them explicitly in tests/config.
    const getKey: JWTVerifyGetKey = isPassportNative
      ? passportKey
      : async () => {
          throw new CoexistenceTokenError('SIGNATURE_INVALID', 'External IdP JWKS is not wired while cutover is OFF');
        };

    entries.push({
      issuer: p.issuer.replace(/\/$/, ''),
      provider: p.kind,
      audiences,
      clientIds: p.clientId ? [p.clientId] : [deps.audience],
      poolOrRealm: p.poolOrRealm,
      enabled: p.enabled,
      getKey,
      environment: scope.scope === 'environment' ? scope.key : deps.deployment.environment,
      population: scope.scope === 'population' ? scope.key : undefined,
    });
  }

  // Ensure the running Passport issuer itself is always present as the Cognito stand-in under local/dev.
  if (!entries.some((e) => e.issuer === deps.issuer.replace(/\/$/, ''))) {
    entries.push({
      issuer: deps.issuer.replace(/\/$/, ''),
      provider: 'cognito',
      audiences: [deps.audience],
      clientIds: [deps.audience],
      enabled: true,
      getKey: passportKey,
      environment: deps.deployment.environment,
    });
  }

  void mode; // mode is enforced inside verifyCoexistenceToken via routing policy
  return entries;
}

export interface AcceptedCoexistenceBearer {
  canonicalSub: string;
  provider: 'cognito' | 'keycloak';
  issuer: string;
  providerSubject: string;
  mode: IdpOperatingMode;
  claims: Record<string, unknown>;
}

/**
 * Validate a bearer JWT through verifyCoexistenceToken. Throws CoexistenceTokenError on any failure.
 * Callers must not catch and retry with a weaker verifier.
 */
export async function acceptPassportBearerToken(
  deps: CoexistenceAuthDeps,
  token: string,
): Promise<AcceptedCoexistenceBearer> {
  const mode = await resolveOperatingMode(deps);
  const issuers = await buildTrustedIssuers(deps, mode);
  const bindings = createPassportBindingLookup({
    passportIssuer: deps.issuer.replace(/\/$/, ''),
    accounts: deps.accounts,
    idpPersistence: deps.idpPersistence,
  });

  const verified = await verifyCoexistenceToken({
    token,
    mode,
    issuers,
    bindings,
    expect: {
      // Do not require Cognito `token_use` here: Passport-native oidc-provider JWTs omit it.
      // Real Cognito access tokens can still be checked by callers that pass tokenUse explicitly.
      refuseProviderDowngrade: true,
    },
    isRevoked: deps.isRevoked,
    now: () => new Date(deps.now() * 1000),
    clockToleranceSeconds: 60,
  });

  return {
    canonicalSub: verified.canonicalSub,
    provider: verified.provider,
    issuer: verified.issuer,
    providerSubject: verified.providerSubject,
    mode: verified.mode,
    claims: verified.claims as Record<string, unknown>,
  };
}

export { CoexistenceTokenError };
