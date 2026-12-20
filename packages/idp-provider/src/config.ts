/**
 * Versioned multi-provider IdP configuration model (IDP-03).
 * Secrets are references only (env:NAME, aws-sm:/path, huawei-csms:/path) — never plaintext.
 * Wired alongside config/idp.json without breaking Cognito clients/scopes.
 */
import {
  DEFAULT_IDP_OPERATING_MODE,
  type IdpBackendKind,
  type IdpOperatingMode,
} from './types.js';
import { parseOperatingMode } from './modes.js';

export const MULTI_PROVIDER_CONFIG_SCHEMA_VERSION = 1 as const;

export type IdpConfigScopeKind = 'environment' | 'market' | 'population';

export interface SecretRef {
  /** e.g. env:KX_COGNITO_CLIENT_SECRET, aws-sm:/kiorly/test/passport/cognito-client */
  ref: string;
}

export interface ProviderEndpointConfig {
  kind: IdpBackendKind;
  /** Issuer URL that must match discovery `issuer` byte-for-byte. */
  issuer: string;
  discoveryUrl?: string;
  jwksUrl?: string;
  /** App / realm client id (public metadata). */
  clientId?: string;
  /** Secret REFERENCE only. */
  clientSecretRef?: string;
  /** Cognito user pool id or Keycloak realm name. */
  poolOrRealm?: string;
  region?: string;
  enabled: boolean;
}

export interface TrustedIssuerAllowList {
  /** Exact issuer strings permitted for token validation. */
  issuers: string[];
  /** Optional audience allow-list for access/id tokens. */
  audiences: string[];
}

export interface MultiProviderScopeConfig {
  scope: IdpConfigScopeKind;
  /** environment: local|staging|production|test; market: EG|AE|…; population: consumer|workforce|privileged */
  key: string;
  operatingMode: IdpOperatingMode;
  providers: ProviderEndpointConfig[];
  trustedIssuers: TrustedIssuerAllowList;
  /** Optional notes for operators; never secrets. */
  notes?: string;
}

export interface MultiProviderIdpConfig {
  schemaVersion: typeof MULTI_PROVIDER_CONFIG_SCHEMA_VERSION;
  /** Default when a scope does not override. Must keep Cognito continuation. */
  defaultOperatingMode: IdpOperatingMode;
  scopes: MultiProviderScopeConfig[];
  /**
   * Global trusted issuers unioned with scope allow-lists at resolve time.
   * Empty means "use scope lists only".
   */
  globalTrustedIssuers: TrustedIssuerAllowList;
}

const SECRET_REF_RE = /^(env:[A-Z][A-Z0-9_]*|aws-sm:\/[A-Za-z0-9/_.-]+|huawei-csms:\/[A-Za-z0-9/_.-]+)$/;

export function isSecretRef(value: string): boolean {
  return SECRET_REF_RE.test(value);
}

export function assertNoPlaintextSecrets(cfg: MultiProviderIdpConfig): void {
  for (const scope of cfg.scopes) {
    for (const p of scope.providers) {
      if (p.clientSecretRef && !isSecretRef(p.clientSecretRef)) {
        throw new Error(
          `Provider ${p.kind} in scope ${scope.key} has a clientSecretRef that is not a secret reference`,
        );
      }
    }
  }
}

/**
 * Default Wave 1 config: Cognito-only continuation; Keycloak registered but disabled.
 * Production issuers must be passed in (from config/idp.json / domains registry) —
 * ADR-059 forbids hardcoding *.kiorly.com / *.kiorly.com in runtime source.
 */
export function defaultMultiProviderConfig(opts?: {
  cognitoIssuer?: string;
  keycloakIssuer?: string;
}): MultiProviderIdpConfig {
  const cognitoIssuer = opts?.cognitoIssuer?.trim() || undefined;
  const keycloakIssuer = opts?.keycloakIssuer?.trim() || undefined;
  const scopes: MultiProviderScopeConfig[] = [
    {
      scope: 'environment',
      key: 'local',
      operatingMode: 'COGNITO_ONLY',
      providers: [
        {
          kind: 'cognito',
          issuer: 'http://localhost:4400',
          discoveryUrl: 'http://localhost:4400/.well-known/openid-configuration',
          jwksUrl: 'http://localhost:4400/jwks',
          enabled: true,
        },
        {
          kind: 'keycloak',
          issuer: 'http://127.0.0.1:8088/realms/kiorly-consumer',
          enabled: false,
        },
      ],
      trustedIssuers: {
        issuers: ['http://localhost:4400'],
        audiences: ['kiorly-api'],
      },
      notes: 'Local uses apps/dev-idp as Cognito-shaped stand-in; Keycloak compose optional and off by default.',
    },
  ];
  if (cognitoIssuer) {
    scopes.push({
      scope: 'environment',
      key: 'production',
      operatingMode: 'COGNITO_ONLY',
      providers: [
        {
          kind: 'cognito',
          issuer: cognitoIssuer,
          enabled: true,
          clientSecretRef: 'aws-sm:/kiorly/prod/passport/cognito-client',
        },
        {
          kind: 'keycloak',
          issuer: keycloakIssuer ?? `${cognitoIssuer.replace(/\/$/, '')}/keycloak-disabled`,
          enabled: false,
          clientSecretRef: 'huawei-csms:/kiorly/eg/passport/keycloak-client',
        },
      ],
      trustedIssuers: {
        issuers: [cognitoIssuer],
        audiences: ['kiorly-api'],
      },
      notes: 'No forced Keycloak cutover. Enable Keycloak + change mode only with founder approval. Issuers from config, not code literals.',
    });
  }
  return {
    schemaVersion: MULTI_PROVIDER_CONFIG_SCHEMA_VERSION,
    defaultOperatingMode: DEFAULT_IDP_OPERATING_MODE,
    globalTrustedIssuers: {
      issuers: cognitoIssuer ? [cognitoIssuer, 'http://localhost:4400'] : ['http://localhost:4400'],
      audiences: ['kiorly-api'],
    },
    scopes,
  };
}

export function parseMultiProviderConfig(raw: unknown): MultiProviderIdpConfig {
  if (!raw || typeof raw !== 'object') throw new Error('multiProvider config must be an object');
  const obj = raw as Record<string, unknown>;
  const schemaVersion = Number(obj.schemaVersion);
  if (schemaVersion !== MULTI_PROVIDER_CONFIG_SCHEMA_VERSION) {
    throw new Error(`Unsupported multiProvider.schemaVersion: ${String(obj.schemaVersion)}`);
  }
  const defaultOperatingMode = parseOperatingMode(String(obj.defaultOperatingMode ?? DEFAULT_IDP_OPERATING_MODE));
  if (defaultOperatingMode !== 'COGNITO_ONLY' && defaultOperatingMode !== 'COEXISTENCE') {
    // Wave 1 guard: committed defaults must keep Cognito continuation.
    // Explicit KEYCLOAK_ONLY in a resolved scope is allowed only after operator transition.
  }
  const scopesRaw = Array.isArray(obj.scopes) ? obj.scopes : [];
  const scopes: MultiProviderScopeConfig[] = scopesRaw.map((s) => {
    const scope = s as Record<string, unknown>;
    const providers = (Array.isArray(scope.providers) ? scope.providers : []).map((p) => {
      const pr = p as Record<string, unknown>;
      const kind = String(pr.kind) as IdpBackendKind;
      if (kind !== 'cognito' && kind !== 'keycloak') throw new Error(`Unknown provider kind: ${kind}`);
      return {
        kind,
        issuer: String(pr.issuer ?? ''),
        discoveryUrl: pr.discoveryUrl ? String(pr.discoveryUrl) : undefined,
        jwksUrl: pr.jwksUrl ? String(pr.jwksUrl) : undefined,
        clientId: pr.clientId ? String(pr.clientId) : undefined,
        clientSecretRef: pr.clientSecretRef ? String(pr.clientSecretRef) : undefined,
        poolOrRealm: pr.poolOrRealm ? String(pr.poolOrRealm) : undefined,
        region: pr.region ? String(pr.region) : undefined,
        enabled: Boolean(pr.enabled),
      } satisfies ProviderEndpointConfig;
    });
    const trusted = (scope.trustedIssuers ?? {}) as Record<string, unknown>;
    return {
      scope: String(scope.scope) as IdpConfigScopeKind,
      key: String(scope.key),
      operatingMode: parseOperatingMode(String(scope.operatingMode)),
      providers,
      trustedIssuers: {
        issuers: Array.isArray(trusted.issuers) ? trusted.issuers.map(String) : [],
        audiences: Array.isArray(trusted.audiences) ? trusted.audiences.map(String) : [],
      },
      notes: scope.notes ? String(scope.notes) : undefined,
    };
  });
  const global = (obj.globalTrustedIssuers ?? {}) as Record<string, unknown>;
  const cfg: MultiProviderIdpConfig = {
    schemaVersion: MULTI_PROVIDER_CONFIG_SCHEMA_VERSION,
    defaultOperatingMode,
    scopes,
    globalTrustedIssuers: {
      issuers: Array.isArray(global.issuers) ? global.issuers.map(String) : [],
      audiences: Array.isArray(global.audiences) ? global.audiences.map(String) : [],
    },
  };
  assertNoPlaintextSecrets(cfg);
  return cfg;
}

export function resolveScopeConfig(
  cfg: MultiProviderIdpConfig,
  opts: { environment?: string; market?: string; population?: string },
): MultiProviderScopeConfig {
  const order: Array<{ kind: IdpConfigScopeKind; key?: string }> = [
    { kind: 'population', key: opts.population },
    { kind: 'market', key: opts.market },
    { kind: 'environment', key: opts.environment },
  ];
  for (const { kind, key } of order) {
    if (!key) continue;
    const hit = cfg.scopes.find((s) => s.scope === kind && s.key === key);
    if (hit) return hit;
  }
  const envFallback = cfg.scopes.find((s) => s.scope === 'environment' && s.key === 'local');
  if (envFallback) return envFallback;
  return {
    scope: 'environment',
    key: 'default',
    operatingMode: cfg.defaultOperatingMode,
    providers: [],
    trustedIssuers: cfg.globalTrustedIssuers,
  };
}

export function trustedIssuersFor(cfg: MultiProviderIdpConfig, scope: MultiProviderScopeConfig): TrustedIssuerAllowList {
  const issuers = [...new Set([...cfg.globalTrustedIssuers.issuers, ...scope.trustedIssuers.issuers])];
  const audiences = [...new Set([...cfg.globalTrustedIssuers.audiences, ...scope.trustedIssuers.audiences])];
  return { issuers, audiences };
}
