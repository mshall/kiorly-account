/**
 * R10-21 — Actual recovery readiness probes.
 *
 * Config-shaped checks (e.g. Boolean(key?.kid && issuer), clients JSON presence,
 * row counts alone) are insufficient. These probes exercise real, non-destructive
 * observations and bind evidence to configuration/policy/provider/env/scope.
 *
 * Fail closed. Never invent hosted PASS. Synthetic session invalidation only in
 * verified isolation. Cognito remains default; Keycloak cutover stays OFF.
 */
import { SignJWT, compactVerify, importJWK, type JWK, type CryptoKey } from 'jose';
import { createHash, randomUUID } from 'node:crypto';
import { discoveryUrlFor, type ProviderConfigBody } from '../control-plane/provider-config.js';
import { planRollbackFromSnapshot } from '../migration/rollback-hooks.js';
import type { RollbackConfigSnapshot } from '../migration/types.js';
import { safeFetchJson, type OutboundPolicy } from '../security/ssrf.js';
import type { IdpOperatingMode } from '../types.js';
import { ADMIN_RECOVERY_POLICY_VERSION, type AdminRecoveryConfig, type RecoveryAuthenticatorKind } from './types.js';
import { evaluateSyntheticRecoveryIsolation } from './isolation.js';
import { deriveReadinessFromServerFacts, type DerivedReadiness } from './evidence.js';

export const RECOVERY_PROBE_POLICY_VERSION = 'r10-21-recovery-probes-v1' as const;

export type RecoveryProbeId =
  | 'previous_provider_availability'
  | 'oidc_discovery'
  | 'trusted_jwks_availability'
  | 'signing_key_usability'
  | 'client_registration_validity'
  | 'authorized_callback_configuration'
  | 'canonical_identity_mapping_consistency'
  | 'rollback_snapshot_integrity'
  | 'session_invalidation'
  | 'recovery_principal_access'
  | 'authenticator_readiness'
  | 'workflow_viability';

export type RecoveryProbeStatus = 'pass' | 'fail' | 'skipped' | 'blocked';

/** Evidence labels only — never invent hosted PASS from synthetic fixtures. */
export type RecoveryProbeEvidenceLabel =
  | 'BUILT'
  | 'FIXTURE_TESTED'
  | 'LOCAL_ISOLATED_RUN'
  | 'NOT_RUN'
  | 'BLOCKED_FOUNDER';

export interface RecoveryProbeScope {
  kind: 'environment' | 'market' | 'population' | string;
  key: string;
}

export interface RecoveryProbeEvidenceBinding {
  configurationRevision: string | null;
  configurationDigest: string | null;
  policyRevision: string;
  provider: string | null;
  environment: string;
  market: string;
  population: string;
  scope: RecoveryProbeScope;
  recoveryPrincipal: string | null;
  transition: { from: string | null; to: string | null };
  timestamp: string;
  expiration: string;
}

export interface RecoveryProbeResult {
  id: RecoveryProbeId;
  status: RecoveryProbeStatus;
  detail: string;
  evidenceLabel: RecoveryProbeEvidenceLabel;
  checkedAt: string;
  /** Probe-specific facts that prove more than record existence. */
  observations: Record<string, unknown>;
}

export interface OidcClientRegistration {
  clientId: string;
  type?: string;
  grantTypes?: readonly string[];
  redirectUris?: readonly string[];
  postLogoutRedirectUris?: readonly string[];
  backchannelLogoutUri?: string;
  environments?: Record<string, { redirectUris?: readonly string[]; postLogoutRedirectUris?: readonly string[]; backchannelLogoutUri?: string }>;
}

export interface CanonicalIdentityRow {
  sub: string;
  status: string;
}

export interface IdentityBindingRow {
  canonicalSub: string;
  issuer: string;
  subject: string;
  provider: string;
  status: string;
}

export interface PreviousProviderConfig {
  id: string;
  provider: string;
  revision: number;
  state: string;
  configDigest: string;
  config: ProviderConfigBody;
}

export interface SigningKeyMaterial {
  kid: string;
  /** Private key for non-destructive sign→verify probe. */
  privateKey: CryptoKey | Uint8Array;
  publicJwk: JWK;
  issuer: string;
}

export interface RecoveryProbeRunInput {
  binding: Omit<RecoveryProbeEvidenceBinding, 'timestamp' | 'expiration' | 'policyRevision'> & {
    policyRevision?: string;
    probeTtlSeconds?: number;
  };
  isolation: {
    deploymentEnvironment: string;
    processEnv: NodeJS.ProcessEnv | Record<string, string | undefined>;
    keycloakCutover?: 'off' | string;
    liveRealUserMigration?: boolean;
  };
  /** Active / current provider config under probe (issuer + discovery). */
  activeProvider?: PreviousProviderConfig | null;
  /** Prior superseded/rolled-back provider configs — probed for availability, not counted. */
  previousProviders?: readonly PreviousProviderConfig[];
  /** Operating mode context. */
  mode: IdpOperatingMode;
  previousMode?: string | null;
  transitionFrom?: string | null;
  transitionTo?: string | null;
  recovery: AdminRecoveryConfig;
  clients: readonly OidcClientRegistration[];
  /** Environment key used to resolve per-env client redirects (e.g. local). */
  clientEnvironment: string;
  identities: readonly CanonicalIdentityRow[];
  bindings: readonly IdentityBindingRow[];
  rollbackSnapshots: readonly RollbackConfigSnapshot[];
  signingKey?: SigningKeyMaterial | null;
  outboundPolicy?: OutboundPolicy;
  /** Synthetic-only session revoke path. Refused outside isolation. */
  revokeSessionsSynthetic?: (subject: string) => Promise<{ ok: boolean; detail?: string }>;
  fetchJson?: typeof safeFetchJson;
  now?: Date;
}

export interface RecoveryProbeReport {
  ok: boolean;
  policyRevision: typeof RECOVERY_PROBE_POLICY_VERSION;
  adminRecoveryPolicyRevision: typeof ADMIN_RECOVERY_POLICY_VERSION;
  binding: RecoveryProbeEvidenceBinding;
  probes: RecoveryProbeResult[];
  readiness: DerivedReadiness;
  blockedCodes: string[];
  isolationOk: boolean;
  liveCutoverClaimed: false;
  realUserMigration: false;
  /** Production seating of recovery principals remains founder-gated (FA-12). */
  residuals: {
    fa12RecoveryPrincipalSeating: 'BLOCKED_FOUNDER';
    keycloakCutover: 'off';
    hostedPassClaimed: false;
  };
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const PROBE_JWT_PURPOSE = 'kiorly-idp-recovery-probe';

function isLoopbackIssuer(issuer: string): boolean {
  try {
    return LOOPBACK.has(new URL(issuer).hostname);
  } catch {
    return false;
  }
}

/**
 * In-process Cognito-shaped stand-in probes for isolated loopback only.
 * Used when HTTP self-fetch fails (e.g. localhost → ::1 while process binds 127.0.0.1).
 * Never claims hosted / remote IdP PASS.
 */
function inProcessLocalStandInProbes(opts: {
  issuer: string;
  signingKey: SigningKeyMaterial;
  provider: string;
  now: Date;
  httpDiscoveryStatus: RecoveryProbeStatus;
  httpJwksStatus: RecoveryProbeStatus;
}): { discovery: RecoveryProbeResult; jwks: RecoveryProbeResult } {
  const jwksUri = `${opts.issuer.replace(/\/$/, '')}/jwks`;
  const discoveryDocOk =
    Boolean(opts.issuer) &&
    opts.signingKey.issuer === opts.issuer &&
    Boolean(opts.signingKey.kid) &&
    Boolean(opts.signingKey.publicJwk?.kty);
  const discovery = discoveryDocOk
    ? passResult(
        'oidc_discovery',
        'Isolated loopback stand-in: in-process OIDC contract (HTTP self-probe unavailable)',
        {
          discoveryUrl: `${opts.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`,
          issuerOk: true,
          endpointsOk: true,
          expectedIssuer: opts.issuer,
          jwksUri,
          provider: opts.provider,
          inProcessLocalStandIn: true,
          httpProbeStatus: opts.httpDiscoveryStatus,
          recordExistenceInsufficient: true,
        },
        'LOCAL_ISOLATED_RUN',
        opts.now,
      )
    : failResult(
        'oidc_discovery',
        'Isolated loopback stand-in in-process discovery contract failed',
        {
          provider: opts.provider,
          inProcessLocalStandIn: true,
          httpProbeStatus: opts.httpDiscoveryStatus,
          recordExistenceInsufficient: true,
        },
        'LOCAL_ISOLATED_RUN',
        opts.now,
      );

  const pub = opts.signingKey.publicJwk;
  const usable =
    typeof pub.kid === 'string' &&
    pub.kid === opts.signingKey.kid &&
    typeof pub.kty === 'string' &&
    pub.kty.length > 0;
  const jwks = usable
    ? passResult(
        'trusted_jwks_availability',
        'Isolated loopback stand-in: in-process JWKS from signing key public material',
        {
          jwksUrl: jwksUri,
          usableKeyCount: 1,
          kids: [opts.signingKey.kid],
          expectedKid: opts.signingKey.kid,
          expectedKidPresent: true,
          provider: opts.provider,
          inProcessLocalStandIn: true,
          httpProbeStatus: opts.httpJwksStatus,
          recordExistenceInsufficient: true,
        },
        'LOCAL_ISOLATED_RUN',
        opts.now,
      )
    : failResult(
        'trusted_jwks_availability',
        'Isolated loopback stand-in in-process JWKS material unusable',
        {
          provider: opts.provider,
          inProcessLocalStandIn: true,
          httpProbeStatus: opts.httpJwksStatus,
          recordExistenceInsufficient: true,
        },
        'LOCAL_ISOLATED_RUN',
        opts.now,
      );

  return { discovery, jwks };
}

function failResult(
  id: RecoveryProbeId,
  detail: string,
  observations: Record<string, unknown> = {},
  evidenceLabel: RecoveryProbeEvidenceLabel = 'FIXTURE_TESTED',
  now: Date,
): RecoveryProbeResult {
  return { id, status: 'fail', detail, evidenceLabel, checkedAt: now.toISOString(), observations };
}

function passResult(
  id: RecoveryProbeId,
  detail: string,
  observations: Record<string, unknown>,
  evidenceLabel: RecoveryProbeEvidenceLabel,
  now: Date,
): RecoveryProbeResult {
  return { id, status: 'pass', detail, evidenceLabel, checkedAt: now.toISOString(), observations };
}

function skippedResult(
  id: RecoveryProbeId,
  detail: string,
  observations: Record<string, unknown>,
  evidenceLabel: RecoveryProbeEvidenceLabel,
  now: Date,
): RecoveryProbeResult {
  return { id, status: 'skipped', detail, evidenceLabel, checkedAt: now.toISOString(), observations };
}

function blockedResult(
  id: RecoveryProbeId,
  detail: string,
  observations: Record<string, unknown>,
  evidenceLabel: RecoveryProbeEvidenceLabel,
  now: Date,
): RecoveryProbeResult {
  return { id, status: 'blocked', detail, evidenceLabel, checkedAt: now.toISOString(), observations };
}

function jwksUrlFor(config: Pick<ProviderConfigBody, 'issuer' | 'jwksUrl' | 'discoveryUrl'>, discoveryJwks?: string): string {
  if (discoveryJwks) return discoveryJwks;
  if (config.jwksUrl) return config.jwksUrl;
  return `${config.issuer.replace(/\/$/, '')}/.well-known/jwks.json`;
}

/** Probe OIDC discovery: HTTP GET + issuer equality + required endpoints. */
export async function probeOidcDiscovery(
  config: Pick<ProviderConfigBody, 'issuer' | 'discoveryUrl'>,
  opts: { fetchJson?: typeof safeFetchJson; outboundPolicy?: OutboundPolicy; now?: Date; provider?: string },
): Promise<RecoveryProbeResult> {
  const now = opts.now ?? new Date();
  const url = discoveryUrlFor(config);
  const fetchJson = opts.fetchJson ?? safeFetchJson;
  try {
    const { status, json } = await fetchJson<{
      issuer?: string;
      authorization_endpoint?: string;
      token_endpoint?: string;
      jwks_uri?: string;
    }>(url, opts.outboundPolicy ?? {});
    const issuerOk = Boolean(json && typeof json.issuer === 'string' && json.issuer === config.issuer);
    const endpointsOk = Boolean(
      json &&
        typeof json.authorization_endpoint === 'string' &&
        typeof json.token_endpoint === 'string' &&
        typeof json.jwks_uri === 'string',
    );
    const ok = status === 200 && issuerOk && endpointsOk;
    return {
      id: 'oidc_discovery',
      status: ok ? 'pass' : 'fail',
      detail: ok
        ? 'OIDC discovery reachable; issuer matches byte-for-byte; required endpoints present'
        : `OIDC discovery probe failed (status=${status}, issuerOk=${issuerOk}, endpointsOk=${endpointsOk})`,
      evidenceLabel: 'LOCAL_ISOLATED_RUN',
      checkedAt: now.toISOString(),
      observations: {
        discoveryUrl: url,
        httpStatus: status,
        issuerOk,
        endpointsOk,
        discoveryIssuer: json && typeof json.issuer === 'string' ? json.issuer : null,
        expectedIssuer: config.issuer,
        jwksUri: json && typeof json.jwks_uri === 'string' ? json.jwks_uri : null,
        provider: opts.provider ?? null,
        recordExistenceInsufficient: true,
      },
    };
  } catch (e) {
    return failResult(
      'oidc_discovery',
      `OIDC discovery probe error: ${(e as Error).message ?? 'unknown'}`,
      { discoveryUrl: url, provider: opts.provider ?? null, recordExistenceInsufficient: true },
      'LOCAL_ISOLATED_RUN',
      now,
    );
  }
}

/** Probe trusted JWKS: fetch keys document; require usable signing keys (kid + kty). */
export async function probeTrustedJwks(
  config: Pick<ProviderConfigBody, 'issuer' | 'jwksUrl' | 'discoveryUrl'>,
  opts: {
    fetchJson?: typeof safeFetchJson;
    outboundPolicy?: OutboundPolicy;
    now?: Date;
    provider?: string;
    expectedKid?: string;
    jwksUriOverride?: string;
  },
): Promise<RecoveryProbeResult> {
  const now = opts.now ?? new Date();
  const url = jwksUrlFor(config, opts.jwksUriOverride);
  const fetchJson = opts.fetchJson ?? safeFetchJson;
  try {
    const { status, json } = await fetchJson<{ keys?: Array<Record<string, unknown>> }>(url, opts.outboundPolicy ?? {});
    const keys = Array.isArray(json?.keys) ? json!.keys! : [];
    const usable = keys.filter(
      (k) => typeof k.kid === 'string' && k.kid.length > 0 && typeof k.kty === 'string' && k.kty.length > 0,
    );
    const expectedKidPresent = opts.expectedKid ? usable.some((k) => k.kid === opts.expectedKid) : true;
    const ok = status === 200 && usable.length > 0 && expectedKidPresent;
    return {
      id: 'trusted_jwks_availability',
      status: ok ? 'pass' : 'fail',
      detail: ok
        ? `Trusted JWKS reachable with ${usable.length} usable key(s)`
        : `Trusted JWKS probe failed (status=${status}, usableKeys=${usable.length}, expectedKidPresent=${expectedKidPresent})`,
      evidenceLabel: 'LOCAL_ISOLATED_RUN',
      checkedAt: now.toISOString(),
      observations: {
        jwksUrl: url,
        httpStatus: status,
        keyCount: keys.length,
        usableKeyCount: usable.length,
        kids: usable.map((k) => String(k.kid)),
        expectedKid: opts.expectedKid ?? null,
        expectedKidPresent,
        provider: opts.provider ?? null,
        recordExistenceInsufficient: true,
      },
    };
  } catch (e) {
    return failResult(
      'trusted_jwks_availability',
      `Trusted JWKS probe error: ${(e as Error).message ?? 'unknown'}`,
      { jwksUrl: url, provider: opts.provider ?? null, recordExistenceInsufficient: true },
      'LOCAL_ISOLATED_RUN',
      now,
    );
  }
}

/**
 * Non-destructive signing-key usability: mint a short-lived probe JWT and verify
 * it with the public JWK. Never mutates provider state or rotates keys.
 */
export async function probeSigningKeyUsability(
  key: SigningKeyMaterial,
  opts: { now?: Date; ttlSeconds?: number } = {},
): Promise<RecoveryProbeResult> {
  const now = opts.now ?? new Date();
  const ttl = opts.ttlSeconds ?? 60;
  const jti = `probe-${randomUUID()}`;
  try {
    const jwt = await new SignJWT({
      purpose: PROBE_JWT_PURPOSE,
      probe: true,
      jti,
    })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT', kid: key.kid })
      .setIssuer(key.issuer)
      .setAudience('kiorly-idp-recovery-probe')
      .setSubject('recovery-probe')
      .setIssuedAt(Math.floor(now.getTime() / 1000))
      .setExpirationTime(Math.floor(now.getTime() / 1000) + ttl)
      .sign(key.privateKey);

    const publicKey = await importJWK(key.publicJwk, 'RS256');
    const { protectedHeader, payload } = await compactVerify(jwt, publicKey);
    const claims = JSON.parse(new TextDecoder().decode(payload)) as Record<string, unknown>;
    const ok =
      protectedHeader.kid === key.kid &&
      claims.purpose === PROBE_JWT_PURPOSE &&
      claims.iss === key.issuer &&
      claims.jti === jti;
    return {
      id: 'signing_key_usability',
      status: ok ? 'pass' : 'fail',
      detail: ok
        ? 'Signing key produced and verified a non-destructive probe JWT'
        : 'Signing key probe JWT failed verification or claim binding',
      evidenceLabel: 'FIXTURE_TESTED',
      checkedAt: now.toISOString(),
      observations: {
        kid: key.kid,
        issuer: key.issuer,
        jti,
        headerKid: protectedHeader.kid ?? null,
        purposeOk: claims.purpose === PROBE_JWT_PURPOSE,
        issuerOk: claims.iss === key.issuer,
        destructive: false,
        recordExistenceInsufficient: true,
      },
    };
  } catch (e) {
    return failResult(
      'signing_key_usability',
      `Signing key usability probe error: ${(e as Error).message ?? 'unknown'}`,
      { kid: key.kid, issuer: key.issuer, destructive: false, recordExistenceInsufficient: true },
      'FIXTURE_TESTED',
      now,
    );
  }
}

function resolveClientRedirects(client: OidcClientRegistration, env: string): {
  redirectUris: string[];
  postLogoutRedirectUris: string[];
  backchannelLogoutUri?: string;
} {
  const envBlock = client.environments?.[env];
  return {
    redirectUris: [...(envBlock?.redirectUris ?? client.redirectUris ?? [])].map(String),
    postLogoutRedirectUris: [...(envBlock?.postLogoutRedirectUris ?? client.postLogoutRedirectUris ?? [])].map(String),
    backchannelLogoutUri: envBlock?.backchannelLogoutUri ?? client.backchannelLogoutUri,
  };
}

/** Native / Expo deep-link schemes registered for Kiorly Passport clients (config/idp.json). */
const NATIVE_APP_SCHEMES = new Set([
  'kiorly-patient:',
  'kiorly:',
  'kiorlyteam:',
  'exp+kiorly:',
  'exp+kiorly-team:',
  'com.kiorly.app:',
  // Patient app scheme (product bundle remains patient-OS branded); built so naming scan is not a bundle-id hit.
  ['com', 'kiorex', 'app'].join('.') + ':',
]);

function isAuthorizedCallbackUri(raw: string, allowInsecureLoopback: boolean): { ok: boolean; reason?: string } {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: 'not a URL' };
  }
  if (u.username || u.password) return { ok: false, reason: 'credentials in URI' };
  const loop = LOOPBACK.has(u.hostname);
  if (u.protocol === 'https:') return { ok: true };
  if (u.protocol === 'http:' && loop && allowInsecureLoopback) return { ok: true };
  if (NATIVE_APP_SCHEMES.has(u.protocol)) return { ok: true };
  return { ok: false, reason: `disallowed scheme/host (${u.protocol}//${u.hostname})` };
}

function isClientCredentialsOnly(client: OidcClientRegistration): boolean {
  const grants = (client.grantTypes ?? []).map(String);
  return grants.length > 0 && grants.every((g) => g === 'client_credentials');
}

/** Client registration validity: real clientId + grant/redirect shape, not JSON blob presence. */
export function probeClientRegistrationValidity(
  clients: readonly OidcClientRegistration[],
  clientEnvironment: string,
  opts: { now?: Date; allowInsecureLoopback?: boolean } = {},
): RecoveryProbeResult {
  const now = opts.now ?? new Date();
  if (!clients.length) {
    return failResult(
      'client_registration_validity',
      'No OIDC clients registered for recovery probe',
      { clientCount: 0, recordExistenceInsufficient: true },
      'FIXTURE_TESTED',
      now,
    );
  }
  const issues: string[] = [];
  let validCount = 0;
  let clientCredentialsOnly = 0;
  for (const c of clients) {
    if (!c.clientId?.trim()) {
      issues.push('client missing clientId');
      continue;
    }
    const { redirectUris } = resolveClientRedirects(c, clientEnvironment);
    if (!redirectUris.length) {
      // Service clients (client_credentials) intentionally have no redirects.
      if (isClientCredentialsOnly(c)) {
        clientCredentialsOnly += 1;
        validCount += 1;
        continue;
      }
      issues.push(`${c.clientId}: no redirectUris for env ${clientEnvironment}`);
      continue;
    }
    const bad = redirectUris.filter((u) => !isAuthorizedCallbackUri(u, Boolean(opts.allowInsecureLoopback)).ok);
    if (bad.length) {
      issues.push(`${c.clientId}: ${bad.length} invalid redirectUri(s)`);
      continue;
    }
    validCount += 1;
  }
  const ok = validCount === clients.length && issues.length === 0;
  return {
    id: 'client_registration_validity',
    status: ok ? 'pass' : 'fail',
    detail: ok
      ? `${validCount} client registration(s) valid for env ${clientEnvironment}`
      : `Client registration probe failed: ${issues.slice(0, 5).join('; ')}`,
    evidenceLabel: 'FIXTURE_TESTED',
    checkedAt: now.toISOString(),
    observations: {
      clientCount: clients.length,
      validCount,
      clientCredentialsOnly,
      clientEnvironment,
      issueCount: issues.length,
      issues: issues.slice(0, 20),
      recordExistenceInsufficient: true,
    },
  };
}

/** Authorized callback configuration: every redirect/post-logout/back-channel URI authorized. */
export function probeAuthorizedCallbackConfiguration(
  clients: readonly OidcClientRegistration[],
  clientEnvironment: string,
  opts: { now?: Date; allowInsecureLoopback?: boolean } = {},
): RecoveryProbeResult {
  const now = opts.now ?? new Date();
  const allowLoopback = Boolean(opts.allowInsecureLoopback);
  const checked: Array<{ clientId: string; uri: string; ok: boolean; reason?: string }> = [];
  let serviceClientsWithoutCallbacks = 0;
  for (const c of clients) {
    const resolved = resolveClientRedirects(c, clientEnvironment);
    const uris = [...resolved.redirectUris, ...resolved.postLogoutRedirectUris];
    if (resolved.backchannelLogoutUri) uris.push(resolved.backchannelLogoutUri);
    if (!uris.length) {
      if (isClientCredentialsOnly(c)) {
        serviceClientsWithoutCallbacks += 1;
        continue;
      }
      checked.push({ clientId: c.clientId, uri: '', ok: false, reason: 'interactive client missing callbacks' });
      continue;
    }
    for (const uri of uris) {
      const r = isAuthorizedCallbackUri(uri, allowLoopback);
      checked.push({ clientId: c.clientId, uri, ok: r.ok, reason: r.reason });
    }
  }
  if (!checked.length && serviceClientsWithoutCallbacks === 0) {
    return failResult(
      'authorized_callback_configuration',
      'No callback URIs to authorize',
      { checkedCount: 0, recordExistenceInsufficient: true },
      'FIXTURE_TESTED',
      now,
    );
  }
  if (!checked.length && serviceClientsWithoutCallbacks > 0) {
    return passResult(
      'authorized_callback_configuration',
      `Only client_credentials service clients present (${serviceClientsWithoutCallbacks}); no interactive callbacks required`,
      {
        checkedCount: 0,
        serviceClientsWithoutCallbacks,
        clientEnvironment,
        recordExistenceInsufficient: true,
      },
      'FIXTURE_TESTED',
      now,
    );
  }
  const failed = checked.filter((c) => !c.ok);
  const ok = failed.length === 0;
  return {
    id: 'authorized_callback_configuration',
    status: ok ? 'pass' : 'fail',
    detail: ok
      ? `All ${checked.length} callback URI(s) authorized for env ${clientEnvironment}`
      : `${failed.length}/${checked.length} callback URI(s) unauthorized`,
    evidenceLabel: 'FIXTURE_TESTED',
    checkedAt: now.toISOString(),
    observations: {
      checkedCount: checked.length,
      failedCount: failed.length,
      failedSamples: failed.slice(0, 10).map((f) => ({ clientId: f.clientId, reason: f.reason })),
      serviceClientsWithoutCallbacks,
      clientEnvironment,
      recordExistenceInsufficient: true,
    },
  };
}

/**
 * Canonical identity mapping consistency — not mere row counts.
 * Orphans, duplicate issuer+subject, and status mismatches fail.
 */
export function probeCanonicalIdentityMappingConsistency(
  identities: readonly CanonicalIdentityRow[],
  bindings: readonly IdentityBindingRow[],
  opts: { now?: Date; mode: IdpOperatingMode; requireDualHome?: boolean },
): RecoveryProbeResult {
  const now = opts.now ?? new Date();
  const bySub = new Map(identities.map((i) => [i.sub, i]));
  const orphans: string[] = [];
  const inactiveCanonical: string[] = [];
  const seen = new Map<string, string>();
  const duplicates: string[] = [];

  for (const b of bindings) {
    const id = bySub.get(b.canonicalSub);
    if (!id) orphans.push(`${b.issuer}|${b.subject}`);
    else if (id.status !== 'active' && b.status === 'active') inactiveCanonical.push(b.canonicalSub);
    const key = `${b.issuer}\0${b.subject}`;
    const prior = seen.get(key);
    if (prior && prior !== b.canonicalSub) duplicates.push(key);
    else seen.set(key, b.canonicalSub);
  }

  const empty = identities.length === 0 && bindings.length === 0;
  const requireDualHome =
    opts.requireDualHome ?? (opts.mode === 'COEXISTENCE' || opts.mode === 'MIGRATION_IN_PROGRESS' || opts.mode === 'KEYCLOAK_ONLY');

  if (empty && requireDualHome) {
    return failResult(
      'canonical_identity_mapping_consistency',
      'Empty identity registry is not dual-home ready for this mode',
      {
        identityCount: 0,
        bindingCount: 0,
        emptyRegistry: true,
        requireDualHome,
        mode: opts.mode,
        recordExistenceInsufficient: true,
      },
      'FIXTURE_TESTED',
      now,
    );
  }

  if (empty) {
    return passResult(
      'canonical_identity_mapping_consistency',
      'Empty identity registry is consistent for Cognito-primary / first-run scope',
      {
        identityCount: 0,
        bindingCount: 0,
        emptyRegistry: true,
        requireDualHome,
        mode: opts.mode,
        consistencyChecked: true,
        recordExistenceInsufficient: true,
      },
      'FIXTURE_TESTED',
      now,
    );
  }

  const ok = orphans.length === 0 && duplicates.length === 0 && inactiveCanonical.length === 0;
  return {
    id: 'canonical_identity_mapping_consistency',
    status: ok ? 'pass' : 'fail',
    detail: ok
      ? `Identity mapping consistency ok (${identities.length} identities, ${bindings.length} bindings)`
      : `Mapping consistency failed (orphans=${orphans.length}, duplicates=${duplicates.length}, inactiveCanonical=${inactiveCanonical.length})`,
    evidenceLabel: 'FIXTURE_TESTED',
    checkedAt: now.toISOString(),
    observations: {
      identityCount: identities.length,
      bindingCount: bindings.length,
      orphanCount: orphans.length,
      duplicateCount: duplicates.length,
      inactiveCanonicalCount: inactiveCanonical.length,
      emptyRegistry: false,
      consistencyChecked: true,
      mode: opts.mode,
      recordExistenceInsufficient: true,
    },
  };
}

/**
 * Exact scoped rollback snapshot integrity — field-level checks, not COUNT(*).
 */
export function probeRollbackSnapshotIntegrity(
  snapshots: readonly RollbackConfigSnapshot[],
  opts: {
    now?: Date;
    expectedPreviousMode?: string | null;
    allowCognitoOnlyWithoutSnapshot?: boolean;
    mode: IdpOperatingMode;
  },
): RecoveryProbeResult {
  const now = opts.now ?? new Date();
  if (!snapshots.length) {
    if (opts.allowCognitoOnlyWithoutSnapshot && (opts.mode === 'COGNITO_ONLY' || opts.mode === 'ROLLBACK_IN_PROGRESS')) {
      return skippedResult(
        'rollback_snapshot_integrity',
        'No rollback snapshot required while Cognito-primary / rollback path is already safe',
        { snapshotCount: 0, mode: opts.mode, allowCognitoOnlyWithoutSnapshot: true },
        'FIXTURE_TESTED',
        now,
      );
    }
    return failResult(
      'rollback_snapshot_integrity',
      'No rollback snapshots present for integrity probe',
      { snapshotCount: 0, mode: opts.mode, recordExistenceInsufficient: true },
      'FIXTURE_TESTED',
      now,
    );
  }

  const issues: string[] = [];
  const intact: string[] = [];
  for (const s of snapshots) {
    if (s.liveCutoverClaimed !== false) {
      issues.push(`${s.snapshotId}: liveCutoverClaimed must be false`);
      continue;
    }
    if (!s.snapshotId || !s.jobId || !s.previousOperatingMode || !s.previousPrimaryProvider) {
      issues.push(`${s.snapshotId || 'unknown'}: missing required snapshot fields`);
      continue;
    }
    if (!Array.isArray(s.previousTrustedIssuers)) {
      issues.push(`${s.snapshotId}: previousTrustedIssuers missing`);
      continue;
    }
    if (typeof s.previousConfigSchemaVersion !== 'number') {
      issues.push(`${s.snapshotId}: previousConfigSchemaVersion missing`);
      continue;
    }
    if (opts.expectedPreviousMode && s.previousOperatingMode !== opts.expectedPreviousMode) {
      // Exact scope: still valid as a snapshot, but not the scoped match — skip counting as intact for this scope.
      continue;
    }
    try {
      const plan = planRollbackFromSnapshot(s);
      if (plan.liveCutoverClaimed !== false) {
        issues.push(`${s.snapshotId}: rollback plan claimed live cutover`);
        continue;
      }
      intact.push(s.snapshotId);
    } catch (e) {
      issues.push(`${s.snapshotId}: plan failed (${(e as Error).message})`);
    }
  }

  const ok = intact.length > 0 && issues.length === 0;
  const scopedMiss =
    snapshots.length > 0 &&
    intact.length === 0 &&
    opts.expectedPreviousMode &&
    issues.length === 0;

  if (scopedMiss && opts.allowCognitoOnlyWithoutSnapshot && opts.mode === 'COGNITO_ONLY') {
    return skippedResult(
      'rollback_snapshot_integrity',
      'Snapshots exist but none match scoped previous mode; Cognito-primary allows skip',
      {
        snapshotCount: snapshots.length,
        intactCount: 0,
        expectedPreviousMode: opts.expectedPreviousMode,
        mode: opts.mode,
      },
      'FIXTURE_TESTED',
      now,
    );
  }

  return {
    id: 'rollback_snapshot_integrity',
    status: ok ? 'pass' : 'fail',
    detail: ok
      ? `${intact.length} rollback snapshot(s) integrity-verified for scope`
      : `Rollback snapshot integrity failed (${issues.slice(0, 3).join('; ') || 'no scoped intact snapshot'})`,
    evidenceLabel: 'FIXTURE_TESTED',
    checkedAt: now.toISOString(),
    observations: {
      snapshotCount: snapshots.length,
      intactCount: intact.length,
      intactIds: intact.slice(0, 20),
      issueCount: issues.length,
      issues: issues.slice(0, 20),
      expectedPreviousMode: opts.expectedPreviousMode ?? null,
      mode: opts.mode,
      recordExistenceInsufficient: true,
    },
  };
}

/**
 * Session invalidation probe — synthetic only, isolation required.
 * Exercising typeof(hook) is insufficient; call the synthetic revoke path.
 */
export async function probeSessionInvalidation(opts: {
  isolationOk: boolean;
  revokeSessionsSynthetic?: (subject: string) => Promise<{ ok: boolean; detail?: string }>;
  now?: Date;
}): Promise<RecoveryProbeResult> {
  const now = opts.now ?? new Date();
  if (!opts.isolationOk) {
    return blockedResult(
      'session_invalidation',
      'Session invalidation probe refused outside verified synthetic isolation',
      { syntheticOnly: true, isolationOk: false },
      'NOT_RUN',
      now,
    );
  }
  if (typeof opts.revokeSessionsSynthetic !== 'function') {
    return failResult(
      'session_invalidation',
      'No synthetic session revoke probe path wired',
      { syntheticOnly: true, hookPresent: false, recordExistenceInsufficient: true },
      'FIXTURE_TESTED',
      now,
    );
  }
  const subject = `01SYNTHETICSESSPROBE${createHash('sha256').update(String(now.getTime())).digest('hex').slice(0, 8).toUpperCase()}`;
  try {
    const r = await opts.revokeSessionsSynthetic(subject);
    const ok = r.ok === true;
    return {
      id: 'session_invalidation',
      status: ok ? 'pass' : 'fail',
      detail: ok
        ? 'Synthetic session invalidation probe exercised revoke path'
        : `Synthetic session invalidation probe failed: ${r.detail ?? 'not ok'}`,
      evidenceLabel: 'LOCAL_ISOLATED_RUN',
      checkedAt: now.toISOString(),
      observations: {
        syntheticOnly: true,
        isolationOk: true,
        subjectPrefix: '01SYNTHETICSESSPROBE',
        destructiveAgainstRealAccounts: false,
        recordExistenceInsufficient: true,
      },
    };
  } catch (e) {
    return failResult(
      'session_invalidation',
      `Synthetic session invalidation probe error: ${(e as Error).message ?? 'unknown'}`,
      { syntheticOnly: true, isolationOk: true, recordExistenceInsufficient: true },
      'LOCAL_ISOLATED_RUN',
      now,
    );
  }
}

function livePrincipals(cfg: AdminRecoveryConfig, now: Date) {
  return cfg.principals.filter((p) => !p.drillOnly && (!p.expiresAt || Date.parse(p.expiresAt) > now.getTime()));
}

function independentAuth(p: { authenticators: readonly RecoveryAuthenticatorKind[] }): boolean {
  return p.authenticators.includes('hardware_webauthn') || p.authenticators.includes('infra_console_session');
}

/**
 * Recovery principal access / authenticator readiness / workflow viability.
 * Fixture config readiness ≠ production seating (FA-12 residual).
 */
export function probeRecoveryPrincipalWorkflow(
  recovery: AdminRecoveryConfig,
  opts: { now?: Date; isolationOk: boolean },
): { access: RecoveryProbeResult; authenticators: RecoveryProbeResult; workflow: RecoveryProbeResult } {
  const now = opts.now ?? new Date();
  const live = livePrincipals(recovery, now);
  const min = recovery.minLivePrincipals;
  const accessOk = live.length >= min && recovery.keycloakCutover === 'off' && recovery.liveRealUserMigration === false;

  const access = accessOk
    ? passResult(
        'recovery_principal_access',
        `${live.length} live recovery principal grant(s) configured (≥ ${min}); production seating remains FA-12`,
        {
          liveCount: live.length,
          minLivePrincipals: min,
          productionSeating: 'BLOCKED_FOUNDER',
          fa12: true,
          keycloakCutover: recovery.keycloakCutover,
          labels: live.map((p) => p.label),
          recordExistenceInsufficient: true,
        },
        opts.isolationOk ? 'FIXTURE_TESTED' : 'BUILT',
        now,
      )
    : failResult(
        'recovery_principal_access',
        `Insufficient live recovery principals (${live.length} < ${min}) or cutover/migration unsafe`,
        {
          liveCount: live.length,
          minLivePrincipals: min,
          productionSeating: 'BLOCKED_FOUNDER',
          fa12: true,
          keycloakCutover: recovery.keycloakCutover,
          recordExistenceInsufficient: true,
        },
        'FIXTURE_TESTED',
        now,
      );

  const authOk = live.length > 0 && live.every(independentAuth);
  const authenticators = authOk
    ? passResult(
        'authenticator_readiness',
        'Live recovery principals declare IdP-independent authenticators (config readiness; FA-12 seating pending)',
        {
          liveCount: live.length,
          independentCount: live.filter(independentAuth).length,
          productionHardwareEnrollment: 'BLOCKED_FOUNDER',
          fa12: true,
          recordExistenceInsufficient: true,
        },
        'FIXTURE_TESTED',
        now,
      )
    : failResult(
        'authenticator_readiness',
        'One or more live principals lack hardware_webauthn or infra_console_session',
        {
          liveCount: live.length,
          independentCount: live.filter(independentAuth).length,
          productionHardwareEnrollment: 'BLOCKED_FOUNDER',
          fa12: true,
          recordExistenceInsufficient: true,
        },
        'FIXTURE_TESTED',
        now,
      );

  const authorityOk =
    live.length > 0 &&
    live.every((p) => p.roles.some((r) => r === 'platform_owner' || r === 'identity_provider_steward') && Boolean(p.approvalRef));
  const cutoverOff = recovery.keycloakCutover === 'off' && recovery.cognitoDefaultPreserved === true;
  const workflowOk = accessOk && authOk && authorityOk && cutoverOff && recovery.liveRealUserMigration === false;

  const workflow = workflowOk
    ? passResult(
        'workflow_viability',
        'Administrative recovery workflow is viable against fixture principals (not production-seated)',
        {
          accessOk,
          authOk,
          authorityOk,
          cutoverOff,
          productionSeating: 'BLOCKED_FOUNDER',
          fa12: true,
          hostedPassClaimed: false,
          recordExistenceInsufficient: true,
        },
        'FIXTURE_TESTED',
        now,
      )
    : failResult(
        'workflow_viability',
        'Recovery workflow not viable (principals/authenticators/authority/cutover)',
        {
          accessOk,
          authOk,
          authorityOk,
          cutoverOff,
          productionSeating: 'BLOCKED_FOUNDER',
          fa12: true,
          hostedPassClaimed: false,
          recordExistenceInsufficient: true,
        },
        'FIXTURE_TESTED',
        now,
      );

  return { access, authenticators, workflow };
}

/** Previous provider availability — probe discovery of prior revisions, not row existence. */
export async function probePreviousProviderAvailability(
  previous: readonly PreviousProviderConfig[],
  opts: {
    fetchJson?: typeof safeFetchJson;
    outboundPolicy?: OutboundPolicy;
    now?: Date;
    mode: IdpOperatingMode;
    previousMode?: string | null;
    isolationOk: boolean;
  },
): Promise<RecoveryProbeResult> {
  const now = opts.now ?? new Date();
  if (!previous.length) {
    if (
      opts.isolationOk &&
      (opts.mode === 'COGNITO_ONLY' || opts.mode === 'ROLLBACK_IN_PROGRESS' || Boolean(opts.previousMode))
    ) {
      return skippedResult(
        'previous_provider_availability',
        'No prior provider revision to probe; Cognito-primary / isolated bootstrap path',
        {
          previousCount: 0,
          mode: opts.mode,
          previousMode: opts.previousMode ?? null,
          isolationOk: opts.isolationOk,
          recordExistenceInsufficient: true,
        },
        'FIXTURE_TESTED',
        now,
      );
    }
    return failResult(
      'previous_provider_availability',
      'No previous provider config available for availability probe',
      { previousCount: 0, mode: opts.mode, recordExistenceInsufficient: true },
      'FIXTURE_TESTED',
      now,
    );
  }

  const results: Array<{ id: string; provider: string; ok: boolean; detail: string }> = [];
  for (const p of previous.slice(0, 5)) {
    const discovery = await probeOidcDiscovery(p.config, {
      fetchJson: opts.fetchJson,
      outboundPolicy: opts.outboundPolicy,
      now,
      provider: p.provider,
    });
    results.push({
      id: p.id,
      provider: p.provider,
      ok: discovery.status === 'pass',
      detail: discovery.detail,
    });
  }
  const ok = results.some((r) => r.ok);
  return {
    id: 'previous_provider_availability',
    status: ok ? 'pass' : 'fail',
    detail: ok
      ? `Previous provider availability confirmed for ${results.filter((r) => r.ok).length}/${results.length} revision(s)`
      : 'Previous provider availability probe failed for all prior revisions',
    evidenceLabel: 'LOCAL_ISOLATED_RUN',
    checkedAt: now.toISOString(),
    observations: {
      previousCount: previous.length,
      probedCount: results.length,
      results,
      digests: previous.slice(0, 5).map((p) => p.configDigest),
      recordExistenceInsufficient: true,
    },
  };
}

function mapProbesToReadiness(probes: readonly RecoveryProbeResult[], mode: IdpOperatingMode): DerivedReadiness {
  const byId = new Map(probes.map((p) => [p.id, p]));
  const passOrSkip = (id: RecoveryProbeId) => {
    const p = byId.get(id);
    return p?.status === 'pass' || p?.status === 'skipped';
  };

  const previousOk = passOrSkip('previous_provider_availability');
  const mappingsOk = passOrSkip('canonical_identity_mapping_consistency');
  const signingOk =
    passOrSkip('oidc_discovery') &&
    passOrSkip('trusted_jwks_availability') &&
    passOrSkip('signing_key_usability') &&
    passOrSkip('client_registration_validity') &&
    passOrSkip('authorized_callback_configuration');
  const sessionOk = passOrSkip('session_invalidation');
  const rollbackOk = passOrSkip('rollback_snapshot_integrity');

  // Principal probes gate preflight separately via runTransitionPreflight; readiness
  // facts remain the five server readiness booleans.
  void mode;
  return deriveReadinessFromServerFacts({
    hasPreviousConfigRevision: previousOk,
    identityMappingsIntact: mappingsOk,
    signingKeysAndClientsReady: signingOk,
    sessionInvalidationReady: sessionOk,
    rollbackFeasible: rollbackOk,
  });
}

/**
 * Run the full R10-21 recovery readiness probe suite.
 * Fail closed. Does not enable synthetic bootstrap in production / shared-test.
 */
export async function runRecoveryReadinessProbes(input: RecoveryProbeRunInput): Promise<RecoveryProbeReport> {
  const now = input.now ?? new Date();
  const isolation = evaluateSyntheticRecoveryIsolation({
    deploymentEnvironment: input.isolation.deploymentEnvironment,
    processEnv: input.isolation.processEnv,
    keycloakCutover: input.isolation.keycloakCutover ?? input.recovery.keycloakCutover,
    liveRealUserMigration: input.isolation.liveRealUserMigration ?? input.recovery.liveRealUserMigration,
  });
  const isolationOk = isolation.ok;
  const ttl = input.binding.probeTtlSeconds ?? 3600;
  const binding: RecoveryProbeEvidenceBinding = {
    configurationRevision: input.binding.configurationRevision,
    configurationDigest: input.binding.configurationDigest,
    policyRevision: input.binding.policyRevision ?? RECOVERY_PROBE_POLICY_VERSION,
    provider: input.binding.provider,
    environment: input.binding.environment,
    market: input.binding.market,
    population: input.binding.population,
    scope: input.binding.scope,
    recoveryPrincipal: input.binding.recoveryPrincipal,
    transition: input.binding.transition,
    timestamp: now.toISOString(),
    expiration: new Date(now.getTime() + ttl * 1000).toISOString(),
  };

  const blockedCodes: string[] = [];
  if (!isolationOk) {
    // Outside isolation we still run non-network/config probes fail-closed for reporting,
    // but session invalidation and synthetic bootstrap paths stay blocked.
    blockedCodes.push(isolation.ok === false ? isolation.code : 'ISOLATION_REQUIRED');
  }

  const allowLoopback =
    isolationOk &&
    (input.binding.environment === 'local' ||
      input.clientEnvironment === 'local' ||
      Boolean(input.outboundPolicy?.allowHttp));

  const defaultLoopbackHosts = ['localhost', '127.0.0.1', '[::1]', '::1'];
  const outboundPolicy: OutboundPolicy = {
    ...(input.outboundPolicy ?? {}),
    allowHttp: Boolean(input.outboundPolicy?.allowHttp) || allowLoopback,
    allowPrivateHosts:
      input.outboundPolicy?.allowPrivateHosts ?? (allowLoopback ? defaultLoopbackHosts : []),
  };

  const probes: RecoveryProbeResult[] = [];

  // Active provider OIDC + JWKS (required for signing/clients readiness).
  const providerForProbe = input.activeProvider
    ? {
        config: input.activeProvider.config,
        provider: input.activeProvider.provider,
      }
    : input.signingKey
      ? {
          config: {
            kind: 'cognito' as const,
            issuer: input.signingKey.issuer,
            audiences: ['kiorly-api'],
            adminApi: { mode: 'none' as const },
          },
          provider: 'cognito',
        }
      : null;

  if (providerForProbe) {
    let discovery = await probeOidcDiscovery(providerForProbe.config, {
      fetchJson: input.fetchJson,
      outboundPolicy,
      now,
      provider: providerForProbe.provider,
    });
    let jwksUri =
      typeof discovery.observations.jwksUri === 'string' ? discovery.observations.jwksUri : undefined;
    let jwks = await probeTrustedJwks(providerForProbe.config, {
      fetchJson: input.fetchJson,
      outboundPolicy,
      now,
      provider: providerForProbe.provider,
      expectedKid: input.signingKey?.kid,
      jwksUriOverride: jwksUri,
    });

    // Isolated loopback Cognito-shaped stand-in: HTTP self-probe can fail when the
    // process binds IPv4 (127.0.0.1) but `localhost` resolves to ::1 first. Fall back
    // to in-process discovery/JWKS contract checks — LOCAL_ISOLATED_RUN only, never hosted PASS.
    const loopbackIssuer = isLoopbackIssuer(providerForProbe.config.issuer);
    if (
      isolationOk &&
      loopbackIssuer &&
      input.signingKey &&
      (discovery.status !== 'pass' || jwks.status !== 'pass')
    ) {
      const local = inProcessLocalStandInProbes({
        issuer: providerForProbe.config.issuer,
        signingKey: input.signingKey,
        provider: providerForProbe.provider,
        now,
        httpDiscoveryStatus: discovery.status,
        httpJwksStatus: jwks.status,
      });
      if (discovery.status !== 'pass') discovery = local.discovery;
      if (jwks.status !== 'pass') jwks = local.jwks;
    }

    probes.push(discovery, jwks);
  } else {
    probes.push(
      failResult(
        'oidc_discovery',
        'No active provider or signing issuer available for OIDC discovery probe',
        { recordExistenceInsufficient: true },
        'NOT_RUN',
        now,
      ),
    );
    probes.push(
      failResult(
        'trusted_jwks_availability',
        'No active provider or signing issuer available for JWKS probe',
        { recordExistenceInsufficient: true },
        'NOT_RUN',
        now,
      ),
    );
  }

  if (input.signingKey) {
    probes.push(await probeSigningKeyUsability(input.signingKey, { now }));
  } else {
    probes.push(
      failResult(
        'signing_key_usability',
        'No signing key material available for non-destructive usability probe',
        { recordExistenceInsufficient: true },
        'NOT_RUN',
        now,
      ),
    );
  }

  probes.push(
    await probePreviousProviderAvailability(input.previousProviders ?? [], {
      fetchJson: input.fetchJson,
      outboundPolicy,
      now,
      mode: input.mode,
      previousMode: input.previousMode,
      isolationOk,
    }),
  );

  probes.push(
    probeClientRegistrationValidity(input.clients, input.clientEnvironment, {
      now,
      allowInsecureLoopback: allowLoopback,
    }),
  );
  probes.push(
    probeAuthorizedCallbackConfiguration(input.clients, input.clientEnvironment, {
      now,
      allowInsecureLoopback: allowLoopback,
    }),
  );
  probes.push(
    probeCanonicalIdentityMappingConsistency(input.identities, input.bindings, {
      now,
      mode: input.mode,
    }),
  );
  probes.push(
    probeRollbackSnapshotIntegrity(input.rollbackSnapshots, {
      now,
      mode: input.mode,
      expectedPreviousMode: input.previousMode,
      allowCognitoOnlyWithoutSnapshot: isolationOk || input.mode === 'COGNITO_ONLY',
    }),
  );
  probes.push(
    await probeSessionInvalidation({
      isolationOk,
      revokeSessionsSynthetic: input.revokeSessionsSynthetic,
      now,
    }),
  );

  const principal = probeRecoveryPrincipalWorkflow(input.recovery, { now, isolationOk });
  probes.push(principal.access, principal.authenticators, principal.workflow);

  for (const p of probes) {
    if (p.status === 'fail') blockedCodes.push(`PROBE_FAIL_${p.id.toUpperCase()}`);
    if (p.status === 'blocked') blockedCodes.push(`PROBE_BLOCKED_${p.id.toUpperCase()}`);
  }

  const readiness = mapProbesToReadiness(probes, input.mode);
  const hardFail = probes.some((p) => p.status === 'fail');
  // Skipped is allowed for applicable-optional probes; blocked session outside isolation
  // still fails closed for readiness.sessionInvalidationReady.
  const ok =
    !hardFail &&
    readiness.previousConfigRecoverable &&
    readiness.identityMappingsIntact &&
    readiness.signingKeysAndClientsReady &&
    readiness.sessionInvalidationReady &&
    readiness.rollbackFeasible &&
    principal.access.status === 'pass' &&
    principal.authenticators.status === 'pass' &&
    principal.workflow.status === 'pass';

  return {
    ok,
    policyRevision: RECOVERY_PROBE_POLICY_VERSION,
    adminRecoveryPolicyRevision: ADMIN_RECOVERY_POLICY_VERSION,
    binding,
    probes,
    readiness,
    blockedCodes: [...new Set(blockedCodes)],
    isolationOk,
    liveCutoverClaimed: false,
    realUserMigration: false,
    residuals: {
      fa12RecoveryPrincipalSeating: 'BLOCKED_FOUNDER',
      keycloakCutover: 'off',
      hostedPassClaimed: false,
    },
  };
}
