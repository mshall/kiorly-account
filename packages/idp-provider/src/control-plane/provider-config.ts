/**
 * Versioned provider configuration revisions (CLOSE-009/010/011).
 *
 * A revision is a typed, secret-reference-only description of one Cognito user pool or Keycloak realm for one scope
 * (environment / market / population). It moves through a governed lifecycle; activation is never a boolean toggle.
 */
import { isSecretRef } from '../config.js';
import { findPlaintextSecrets } from '../security/secrets.js';
import type { IdpBackendKind } from '../types.js';

export type ProviderConfigState =
  | 'DRAFT'
  | 'VALIDATED'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'ACTIVE'
  | 'PAUSED'
  | 'SUPERSEDED'
  | 'REJECTED'
  | 'ROLLED_BACK';

export const PROVIDER_CONFIG_STATES: readonly ProviderConfigState[] = [
  'DRAFT', 'VALIDATED', 'PENDING_APPROVAL', 'APPROVED', 'ACTIVE', 'PAUSED', 'SUPERSEDED', 'REJECTED', 'ROLLED_BACK',
];

/** Directed edges; anything else is refused (no DRAFT → ACTIVE, no re-activation of a rejected revision). */
export const PROVIDER_CONFIG_EDGES: ReadonlyArray<readonly [ProviderConfigState, ProviderConfigState]> = [
  ['DRAFT', 'VALIDATED'],
  ['VALIDATED', 'DRAFT'], // edited after validation
  ['DRAFT', 'DRAFT'], // edited again
  ['VALIDATED', 'PENDING_APPROVAL'],
  ['PENDING_APPROVAL', 'APPROVED'],
  ['PENDING_APPROVAL', 'REJECTED'],
  ['PENDING_APPROVAL', 'VALIDATED'], // approval request revoked
  ['APPROVED', 'ACTIVE'],
  ['APPROVED', 'VALIDATED'], // approval revoked before activation
  ['ACTIVE', 'PAUSED'],
  ['PAUSED', 'ACTIVE'],
  ['ACTIVE', 'SUPERSEDED'],
  ['PAUSED', 'SUPERSEDED'],
  ['ACTIVE', 'ROLLED_BACK'],
  ['PAUSED', 'ROLLED_BACK'],
  ['SUPERSEDED', 'ACTIVE'], // restored by an approved rollback only
];

const EDGES = new Set(PROVIDER_CONFIG_EDGES.map(([a, b]) => `${a}->${b}`));

export function isValidConfigTransition(from: ProviderConfigState, to: ProviderConfigState): boolean {
  return EDGES.has(`${from}->${to}`);
}

export type ScopeKind = 'environment' | 'market' | 'population';
export const SCOPE_KINDS: readonly ScopeKind[] = ['environment', 'market', 'population'];

export interface ProviderAdminApiConfig {
  /** none: bindings-only rehearsal; aws_sdk_iam: Cognito via SDK + task role; keycloak_client_credentials: service-account client. */
  mode: 'none' | 'aws_sdk_iam' | 'keycloak_client_credentials';
  clientId?: string;
  clientSecretRef?: string;
  tokenRealm?: string;
}

export interface ProviderConfigBody {
  kind: IdpBackendKind;
  issuer: string;
  discoveryUrl?: string;
  jwksUrl?: string;
  clientId?: string;
  clientSecretRef?: string;
  poolOrRealm?: string;
  region?: string;
  audiences: string[];
  adminApi: ProviderAdminApiConfig;
}

export interface DraftIssue {
  code: string;
  field: string;
  message: string;
}

export interface DraftValidation {
  ok: boolean;
  errors: DraftIssue[];
  warnings: DraftIssue[];
  config: ProviderConfigBody | null;
}

const ALLOWED_KEYS = new Set(['kind', 'issuer', 'discoveryUrl', 'jwksUrl', 'clientId', 'clientSecretRef', 'poolOrRealm', 'region', 'audiences', 'adminApi']);
const ADMIN_KEYS = new Set(['mode', 'clientId', 'clientSecretRef', 'tokenRealm']);
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const REGION_RE = /^[a-z]{2}(-[a-z]+)+-\d$/;
const POOL_RE = /^[a-z]{2}(-[a-z]+)+-\d_[A-Za-z0-9]+$/;
const REALM_RE = /^[A-Za-z0-9._-]{1,64}$/;
const CLIENT_RE = /^[A-Za-z0-9._:-]{1,128}$/;

function str(v: unknown, max = 512): string | undefined {
  return typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : undefined;
}

/**
 * Static validation of a draft body. `allowInsecureLoopback` is true only in the local environment (dev IdP / workstation Keycloak);
 * everywhere else issuers and endpoints must be https.
 */
export function validateProviderDraft(raw: unknown, ctx: { allowInsecureLoopback: boolean }): DraftValidation {
  const errors: DraftIssue[] = [];
  const warnings: DraftIssue[] = [];
  const err = (code: string, field: string, message: string) => errors.push({ code, field, message });
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    err('CONFIG_REQUIRED', 'config', 'config must be an object');
    return { ok: false, errors, warnings, config: null };
  }
  const o = raw as Record<string, unknown>;
  for (const k of Object.keys(o)) if (!ALLOWED_KEYS.has(k)) err('UNKNOWN_FIELD', k, `Unknown field ${k}`);
  for (const p of findPlaintextSecrets(o)) err('PLAINTEXT_SECRET', p, 'Secrets must be references (env:, aws-sm:/, huawei-csms:/), never values');

  const kind = o.kind === 'cognito' || o.kind === 'keycloak' ? o.kind : undefined;
  if (!kind) err('KIND_INVALID', 'kind', 'kind must be cognito or keycloak');

  const checkUrl = (field: string, value: unknown, required: boolean): URL | undefined => {
    const s = str(value, 1024);
    if (!s) {
      if (required) err('URL_REQUIRED', field, `${field} is required`);
      return undefined;
    }
    let u: URL;
    try { u = new URL(s); } catch { err('URL_INVALID', field, `${field} is not a URL`); return undefined; }
    if (u.username || u.password) err('URL_CREDENTIALS', field, `${field} must not carry credentials`);
    if (u.search || u.hash) err('URL_QUERY', field, `${field} must not carry a query or fragment`);
    const loop = LOOPBACK.has(u.hostname);
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && loop && ctx.allowInsecureLoopback)) {
      err('URL_INSECURE', field, `${field} must use https${ctx.allowInsecureLoopback ? ' (http only on loopback)' : ''}`);
    }
    if (loop && !ctx.allowInsecureLoopback) err('URL_LOOPBACK', field, `${field} must not point at loopback outside the local environment`);
    return u;
  };

  const issuer = checkUrl('issuer', o.issuer, true);
  const discovery = checkUrl('discoveryUrl', o.discoveryUrl, false);
  const jwks = checkUrl('jwksUrl', o.jwksUrl, false);
  for (const [field, u] of [['discoveryUrl', discovery], ['jwksUrl', jwks]] as const) {
    if (u && issuer && u.origin !== issuer.origin) err('ENDPOINT_ORIGIN_MISMATCH', field, `${field} must share the issuer origin`);
  }

  const clientId = o.clientId === undefined ? undefined : str(o.clientId, 128);
  if (o.clientId !== undefined && (!clientId || !CLIENT_RE.test(clientId))) err('CLIENT_ID_INVALID', 'clientId', 'clientId is invalid');
  const clientSecretRef = o.clientSecretRef === undefined ? undefined : str(o.clientSecretRef, 256);
  if (o.clientSecretRef !== undefined && (!clientSecretRef || !isSecretRef(clientSecretRef))) err('SECRET_REF_INVALID', 'clientSecretRef', 'clientSecretRef must be a secret reference');

  const region = o.region === undefined ? undefined : str(o.region, 32);
  const poolOrRealm = o.poolOrRealm === undefined ? undefined : str(o.poolOrRealm, 128);
  if (kind === 'cognito') {
    if (!region || !REGION_RE.test(region)) err('REGION_INVALID', 'region', 'Cognito region is required (e.g. eu-central-1)');
    if (!poolOrRealm || !POOL_RE.test(poolOrRealm)) err('POOL_INVALID', 'poolOrRealm', 'Cognito user pool id is required (region_xxxx)');
    else if (region && !poolOrRealm.startsWith(`${region}_`)) err('POOL_REGION_MISMATCH', 'poolOrRealm', 'User pool id region differs from region');
    if (issuer && region && poolOrRealm && issuer.href.replace(/\/$/, '') !== `https://cognito-idp.${region}.amazonaws.com/${poolOrRealm}`) {
      warnings.push({ code: 'ISSUER_NOT_COGNITO_CANONICAL', field: 'issuer', message: 'Issuer is not the canonical cognito-idp URL (custom domain or Cognito-shaped stand-in); connectivity must confirm discovery issuer equality' });
    }
  }
  if (kind === 'keycloak') {
    if (!poolOrRealm || !REALM_RE.test(poolOrRealm)) err('REALM_INVALID', 'poolOrRealm', 'Keycloak realm is required');
    else if (issuer && !issuer.pathname.replace(/\/$/, '').endsWith(`/realms/${poolOrRealm}`)) err('ISSUER_REALM_MISMATCH', 'issuer', 'Keycloak issuer must end with /realms/<realm>');
    if (region !== undefined) warnings.push({ code: 'REGION_IGNORED', field: 'region', message: 'region is not used for Keycloak' });
  }

  const audiences = Array.isArray(o.audiences) ? [...new Set(o.audiences.map((a) => (typeof a === 'string' ? a.trim() : '')))] : [];
  if (!audiences.length || audiences.some((a) => !a || !CLIENT_RE.test(a)) || audiences.length > 20) err('AUDIENCE_REQUIRED', 'audiences', '1 to 20 audience values are required');

  let adminApi: ProviderAdminApiConfig = { mode: 'none' };
  if (o.adminApi !== undefined) {
    const a = o.adminApi as Record<string, unknown>;
    if (!a || typeof a !== 'object' || Array.isArray(a)) err('ADMIN_API_INVALID', 'adminApi', 'adminApi must be an object');
    else {
      for (const k of Object.keys(a)) if (!ADMIN_KEYS.has(k)) err('UNKNOWN_FIELD', `adminApi.${k}`, `Unknown field adminApi.${k}`);
      const mode = a.mode;
      if (mode !== 'none' && mode !== 'aws_sdk_iam' && mode !== 'keycloak_client_credentials') err('ADMIN_API_MODE_INVALID', 'adminApi.mode', 'adminApi.mode is invalid');
      else if (kind === 'cognito' && mode === 'keycloak_client_credentials') err('ADMIN_API_MODE_INVALID', 'adminApi.mode', 'Cognito admin access uses aws_sdk_iam (SigV4 with the task role)');
      else if (kind === 'keycloak' && mode === 'aws_sdk_iam') err('ADMIN_API_MODE_INVALID', 'adminApi.mode', 'Keycloak admin access uses keycloak_client_credentials');
      adminApi = { mode: (mode as ProviderAdminApiConfig['mode']) ?? 'none' };
      if (mode === 'keycloak_client_credentials') {
        const cid = str(a.clientId, 128);
        const ref = str(a.clientSecretRef, 256);
        if (!cid || !CLIENT_RE.test(cid)) err('CLIENT_ID_INVALID', 'adminApi.clientId', 'adminApi.clientId is required');
        if (!ref || !isSecretRef(ref)) err('SECRET_REF_INVALID', 'adminApi.clientSecretRef', 'adminApi.clientSecretRef must be a secret reference');
        const tokenRealm = a.tokenRealm === undefined ? undefined : str(a.tokenRealm, 64);
        if (a.tokenRealm !== undefined && (!tokenRealm || !REALM_RE.test(tokenRealm))) err('REALM_INVALID', 'adminApi.tokenRealm', 'adminApi.tokenRealm is invalid');
        adminApi = { mode, clientId: cid, clientSecretRef: ref, ...(tokenRealm ? { tokenRealm } : {}) };
      }
    }
  }

  if (errors.length || !kind || !issuer) return { ok: false, errors, warnings, config: null };
  const config: ProviderConfigBody = {
    kind,
    issuer: issuer.href.replace(/\/$/, ''),
    ...(discovery ? { discoveryUrl: discovery.href } : {}),
    ...(jwks ? { jwksUrl: jwks.href } : {}),
    ...(clientId ? { clientId } : {}),
    ...(clientSecretRef ? { clientSecretRef } : {}),
    ...(poolOrRealm ? { poolOrRealm } : {}),
    ...(region && kind === 'cognito' ? { region } : {}),
    audiences: audiences.sort(),
    adminApi,
  };
  return { ok: true, errors, warnings, config };
}

export function discoveryUrlFor(c: Pick<ProviderConfigBody, 'issuer' | 'discoveryUrl'>): string {
  return c.discoveryUrl ?? `${c.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`;
}
