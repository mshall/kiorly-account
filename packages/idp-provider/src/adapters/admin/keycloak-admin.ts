/**
 * Keycloak Admin REST API for synthetic identities in isolated environments (FINAL-006, CLOSE-011).
 *
 * Authentication follows the documented Keycloak path: a confidential service-account client obtains an access token with the
 * OAuth 2.0 client_credentials grant at `/realms/{tokenRealm}/protocol/openid-connect/token`; the client secret is a secret REFERENCE
 * resolved at call time. A pre-issued admin token reference (`adminTokenRef`) is still accepted for fixtures.
 *
 * Without an injected `fetchImpl`, every request goes through `safeFetch` (https only unless the isolated host is allow-listed,
 * no private addresses, no redirects, bounded time/size). Never sends credentials arrays, passwords or OTP secrets; errors carry
 * the HTTP status only.
 *
 * Keycloak user ids are UUIDs, so synthetic-only is enforced on the user record itself: lifecycle calls on a non-`synth-` subject first
 * read the user and require `kiorly_synthetic=true` and the matching `kiorly_canonical_sub` attribute.
 */
import { safeFetch, type OutboundPolicy } from '../../security/ssrf.js';
import { assertIsolatedEnv, assertSyntheticOnly, isSyntheticCanonicalSub, isSyntheticProviderSubject, REAL_USER_MIGRATION_GATE } from './synthetic-guard.js';
import type { AdminSecretRef, IsolatedAdminClient, SyntheticLifecycleResult, SyntheticProvisionRequest, SyntheticProvisionResult } from './types.js';

export interface KeycloakClientCredentials {
  /** Realm that hosts the service-account client (defaults to the managed realm). */
  tokenRealm?: string;
  clientId: string;
  clientSecretRef: AdminSecretRef;
}

export interface KeycloakIsolatedAdminOptions {
  isolatedEnv: true;
  /** Keycloak server root, e.g. https://kc.isolated.example (no trailing /admin). */
  adminBaseUrl: string;
  /** Realm whose users are managed (e.g. kiorly-consumer). */
  realm: string;
  resolveSecretRef: (ref: AdminSecretRef) => Promise<string>;
  /** Official path: service-account client_credentials. */
  clientCredentials?: KeycloakClientCredentials;
  /** Fixture path: reference to a pre-issued admin bearer token. */
  adminTokenRef?: AdminSecretRef;
  fetchImpl?: typeof fetch;
  outboundPolicy?: OutboundPolicy;
  now?: () => number;
}

const isRef = (v: string | undefined): v is AdminSecretRef => !!v && /^(env:|aws-sm:|huawei-csms:)/.test(v);

export class KeycloakAdminError extends Error {
  constructor(readonly operation: string, readonly httpStatus: number) {
    super(`Keycloak ${operation} failed with HTTP ${httpStatus}`);
    this.name = 'KeycloakAdminError';
  }
}

type Reply = { status: number; location: string | null; text: string };

export class KeycloakIsolatedAdminClient implements IsolatedAdminClient {
  readonly provider = 'keycloak' as const;
  readonly isolatedEnv = true as const;
  private readonly opts: KeycloakIsolatedAdminOptions;
  private readonly base: string;
  private cached: { token: string; until: number } | null = null;

  constructor(opts: KeycloakIsolatedAdminOptions) {
    assertIsolatedEnv(opts.isolatedEnv, 'KeycloakIsolatedAdminClient');
    if (!opts.realm?.trim() || !/^[A-Za-z0-9._-]+$/.test(opts.realm)) throw new Error('realm is required');
    if (!opts.adminBaseUrl?.trim()) throw new Error('adminBaseUrl is required');
    if (opts.clientCredentials) {
      if (!opts.clientCredentials.clientId?.trim()) throw new Error('clientCredentials.clientId is required');
      if (!isRef(opts.clientCredentials.clientSecretRef)) throw new Error('clientCredentials.clientSecretRef must be a secret reference');
    } else if (!isRef(opts.adminTokenRef)) {
      throw new Error('adminTokenRef must be a secret reference (or configure clientCredentials)');
    }
    this.opts = opts;
    this.base = opts.adminBaseUrl.replace(/\/+$/, '');
  }

  private async request(method: 'GET' | 'POST' | 'PUT', url: string, headers: Record<string, string>, body?: string): Promise<Reply> {
    if (this.opts.fetchImpl) {
      const res = await this.opts.fetchImpl(url, { method, headers, body, redirect: 'manual' });
      return { status: res.status, location: res.headers.get('location'), text: res.status === 204 ? '' : await res.text().catch(() => '') };
    }
    const res = await safeFetch(url, this.opts.outboundPolicy ?? {}, { method, headers, body, timeoutMs: 8000 });
    return { status: res.status, location: res.headers.location ?? null, text: res.text };
  }

  private async token(): Promise<string> {
    const cc = this.opts.clientCredentials;
    if (!cc) return this.opts.resolveSecretRef(this.opts.adminTokenRef!);
    const now = (this.opts.now ?? Date.now)();
    if (this.cached && this.cached.until > now) return this.cached.token;
    const secret = await this.opts.resolveSecretRef(cc.clientSecretRef);
    const realm = encodeURIComponent(cc.tokenRealm ?? this.opts.realm);
    const res = await this.request(
      'POST',
      `${this.base}/realms/${realm}/protocol/openid-connect/token`,
      { 'content-type': 'application/x-www-form-urlencoded', authorization: `Basic ${Buffer.from(`${encodeURIComponent(cc.clientId)}:${encodeURIComponent(secret)}`).toString('base64')}` },
      new URLSearchParams({ grant_type: 'client_credentials' }).toString(),
    );
    if (res.status !== 200) throw new KeycloakAdminError('client_credentials token', res.status);
    let parsed: { access_token?: unknown; expires_in?: unknown };
    try { parsed = JSON.parse(res.text) as typeof parsed; } catch { throw new KeycloakAdminError('client_credentials token', 502); }
    if (typeof parsed.access_token !== 'string') throw new KeycloakAdminError('client_credentials token', 502);
    const ttl = typeof parsed.expires_in === 'number' ? parsed.expires_in : 60;
    this.cached = { token: parsed.access_token, until: now + Math.max(0, ttl - 30) * 1000 };
    return parsed.access_token;
  }

  private usersUrl(): string {
    return `${this.base}/admin/realms/${encodeURIComponent(this.opts.realm)}/users`;
  }

  private async authed(method: 'GET' | 'POST' | 'PUT', url: string, body?: unknown): Promise<Reply> {
    const token = await this.token();
    return this.request(method, url, { authorization: `Bearer ${token}`, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body !== undefined ? JSON.stringify(body) : undefined);
  }

  async provisionSynthetic(input: SyntheticProvisionRequest): Promise<SyntheticProvisionResult> {
    assertSyntheticOnly({ canonicalSub: input.canonicalSub, providerSubject: input.providerSubjectHint, isRealUser: input.isRealUser, operation: 'Keycloak Admin createUser' });
    const username = input.providerSubjectHint?.trim() || `synth-keycloak-${input.canonicalSub}`;
    if (!isSyntheticProviderSubject(username)) assertSyntheticOnly({ providerSubject: username, canonicalSub: input.canonicalSub, operation: 'Keycloak Admin createUser' });
    const body = {
      username,
      enabled: true,
      ...(input.email ? { email: input.email } : {}),
      ...(input.displayName ? { firstName: input.displayName } : {}),
      attributes: {
        kiorly_canonical_sub: [input.canonicalSub],
        kiorly_synthetic: ['true'],
        ...(input.phone ? { phoneNumber: [input.phone] } : {}),
      },
      // No credentials array: re-enrollment is required on the target.
    };
    const res = await this.authed('POST', this.usersUrl(), body);
    if (res.status !== 201 && res.status !== 409 && !(res.status >= 200 && res.status < 300)) throw new KeycloakAdminError('createUser', res.status);
    let providerSubject = res.location?.split('/').pop() || '';
    if (!providerSubject) providerSubject = (await this.findIdByUsername(username)) ?? username;
    return { provider: 'keycloak', providerSubject, httpStatus: res.status, credentialsTransferred: false };
  }

  private async findIdByUsername(username: string): Promise<string | null> {
    const res = await this.authed('GET', `${this.usersUrl()}?exact=true&username=${encodeURIComponent(username)}`);
    if (res.status !== 200) return null;
    try {
      const rows = JSON.parse(res.text) as Array<{ id?: string; username?: string }>;
      return rows.find((r) => r.username === username)?.id ?? null;
    } catch {
      return null;
    }
  }

  /** Synthetic-only on the user record: required before mutating a UUID-identified user. */
  private async assertSyntheticUser(providerSubject: string, canonicalSub: string, operation: string): Promise<void> {
    if (!isSyntheticCanonicalSub(canonicalSub)) throw new Error(`${operation} refused: only synthetic identities allowed (${REAL_USER_MIGRATION_GATE} for real users)`);
    if (isSyntheticProviderSubject(providerSubject)) return;
    const res = await this.authed('GET', `${this.usersUrl()}/${encodeURIComponent(providerSubject)}`);
    if (res.status !== 200) throw new KeycloakAdminError(`${operation} (read user)`, res.status);
    let attrs: Record<string, string[]> = {};
    try { attrs = (JSON.parse(res.text) as { attributes?: Record<string, string[]> }).attributes ?? {}; } catch { /* treated as non-synthetic */ }
    if (attrs.kiorly_synthetic?.[0] !== 'true' || attrs.kiorly_canonical_sub?.[0] !== canonicalSub) {
      throw new Error(`${operation} refused: Keycloak user is not a synthetic identity for ${canonicalSub} (${REAL_USER_MIGRATION_GATE})`);
    }
  }

  private async setEnabled(providerSubject: string, canonicalSub: string, enabled: boolean, action: SyntheticLifecycleResult['action']): Promise<SyntheticLifecycleResult> {
    await this.assertSyntheticUser(providerSubject, canonicalSub, `Keycloak Admin ${action}`);
    const res = await this.authed('PUT', `${this.usersUrl()}/${encodeURIComponent(providerSubject)}`, { enabled });
    if (res.status < 200 || res.status >= 300) throw new KeycloakAdminError(action, res.status);
    return { provider: 'keycloak', providerSubject, action, httpStatus: res.status };
  }

  activateSynthetic(providerSubject: string, canonicalSub: string) { return this.setEnabled(providerSubject, canonicalSub, true, 'activate'); }
  suspendSynthetic(providerSubject: string, canonicalSub: string) { return this.setEnabled(providerSubject, canonicalSub, false, 'suspend'); }
  recoverSynthetic(providerSubject: string, canonicalSub: string) { return this.setEnabled(providerSubject, canonicalSub, true, 'recover'); }

  /** POST /users/{id}/logout: ends every Keycloak session of the synthetic user (refresh tokens die with the sessions). */
  async revokeSessionsSynthetic(providerSubject: string, canonicalSub: string): Promise<{ httpStatus: number }> {
    await this.assertSyntheticUser(providerSubject, canonicalSub, 'Keycloak Admin logout');
    const res = await this.authed('POST', `${this.usersUrl()}/${encodeURIComponent(providerSubject)}/logout`);
    if (res.status < 200 || res.status >= 300) throw new KeycloakAdminError('logout', res.status);
    return { httpStatus: res.status };
  }

  /** Reachability + authorization probe: GET /admin/realms/{realm}. Status only. */
  async health(): Promise<{ healthy: boolean; httpStatus: number | null; error?: string }> {
    try {
      const res = await this.authed('GET', `${this.base}/admin/realms/${encodeURIComponent(this.opts.realm)}`);
      return { healthy: res.status === 200, httpStatus: res.status };
    } catch (e) {
      return { healthy: false, httpStatus: e instanceof KeycloakAdminError ? e.httpStatus : null, error: (e as { code?: string }).code ?? (e as Error).name };
    }
  }
}

export function createKeycloakIsolatedAdminClient(opts: KeycloakIsolatedAdminOptions): KeycloakIsolatedAdminClient {
  return new KeycloakIsolatedAdminClient(opts);
}
