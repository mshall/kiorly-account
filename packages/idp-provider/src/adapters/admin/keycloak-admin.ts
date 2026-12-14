/**
 * Keycloak Admin REST paths for synthetic identities in isolated env (FINAL-006).
 * Harvested as additive adapter capability from Account #64 packaging (no cutover).
 * Never sends passwords or OTP secrets in migration payloads.
 */
import {
  assertIsolatedEnv,
  assertSyntheticOnly,
  isSyntheticProviderSubject,
} from './synthetic-guard.js';
import type {
  IsolatedAdminClient,
  IsolatedAdminClientOptions,
  SyntheticLifecycleResult,
  SyntheticProvisionRequest,
  SyntheticProvisionResult,
} from './types.js';

export interface KeycloakIsolatedAdminOptions extends IsolatedAdminClientOptions {
  /** Realm name (e.g. kiorly-consumer). */
  realm: string;
}

export class KeycloakIsolatedAdminClient implements IsolatedAdminClient {
  readonly provider = 'keycloak' as const;
  readonly isolatedEnv = true as const;
  private readonly opts: KeycloakIsolatedAdminOptions;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: KeycloakIsolatedAdminOptions) {
    assertIsolatedEnv(opts.isolatedEnv, 'KeycloakIsolatedAdminClient');
    if (!opts.realm?.trim()) throw new Error('realm is required');
    if (!opts.adminBaseUrl?.trim()) throw new Error('adminBaseUrl is required');
    if (
      !opts.adminTokenRef.startsWith('env:') &&
      !opts.adminTokenRef.startsWith('aws-sm:') &&
      !opts.adminTokenRef.startsWith('huawei-csms:')
    ) {
      throw new Error('adminTokenRef must be a secret reference');
    }
    this.opts = opts;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  private usersUrl(): string {
    return `${this.opts.adminBaseUrl.replace(/\/$/, '')}/admin/realms/${encodeURIComponent(this.opts.realm)}/users`;
  }

  async provisionSynthetic(input: SyntheticProvisionRequest): Promise<SyntheticProvisionResult> {
    assertSyntheticOnly({
      canonicalSub: input.canonicalSub,
      providerSubject: input.providerSubjectHint,
      isRealUser: input.isRealUser,
      operation: 'Keycloak Admin createUser',
    });
    const username =
      input.providerSubjectHint?.trim() || `synth-keycloak-${input.canonicalSub}`;
    if (!isSyntheticProviderSubject(username)) {
      assertSyntheticOnly({
        providerSubject: username,
        canonicalSub: input.canonicalSub,
        operation: 'Keycloak Admin createUser',
      });
    }

    const token = await this.opts.resolveSecretRef(this.opts.adminTokenRef);
    const body = {
      username,
      enabled: true,
      email: input.email,
      firstName: input.displayName,
      attributes: {
        kiorly_canonical_sub: [input.canonicalSub],
        kiorly_synthetic: ['true'],
        ...(input.phone ? { phoneNumber: [input.phone] } : {}),
      },
      // Explicit: no credentials array — re-enrollment required.
    };

    const res = await this.fetchImpl(this.usersUrl(), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok && res.status !== 409) {
      throw new Error(`Keycloak createUser failed with HTTP ${res.status}`);
    }

    // Keycloak returns 201 + Location header with id; fall back to username.
    const location = res.headers.get('location');
    const idFromLocation = location?.split('/').pop();
    const providerSubject = idFromLocation && idFromLocation.length > 0 ? idFromLocation : username;

    return {
      provider: 'keycloak',
      providerSubject,
      httpStatus: res.status,
      credentialsTransferred: false,
    };
  }

  async activateSynthetic(
    providerSubject: string,
    canonicalSub: string,
  ): Promise<SyntheticLifecycleResult> {
    return this.setEnabled(providerSubject, canonicalSub, true, 'activate');
  }

  async suspendSynthetic(
    providerSubject: string,
    canonicalSub: string,
  ): Promise<SyntheticLifecycleResult> {
    return this.setEnabled(providerSubject, canonicalSub, false, 'suspend');
  }

  async recoverSynthetic(
    providerSubject: string,
    canonicalSub: string,
  ): Promise<SyntheticLifecycleResult> {
    return this.setEnabled(providerSubject, canonicalSub, true, 'recover');
  }

  private async setEnabled(
    providerSubject: string,
    canonicalSub: string,
    enabled: boolean,
    action: SyntheticLifecycleResult['action'],
  ): Promise<SyntheticLifecycleResult> {
    assertSyntheticOnly({
      providerSubject,
      canonicalSub,
      operation: `Keycloak Admin ${action}`,
    });
    const token = await this.opts.resolveSecretRef(this.opts.adminTokenRef);
    const res = await this.fetchImpl(`${this.usersUrl()}/${encodeURIComponent(providerSubject)}`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ enabled }),
    });
    if (!res.ok) throw new Error(`Keycloak ${action} failed with HTTP ${res.status}`);
    return {
      provider: 'keycloak',
      providerSubject,
      action,
      httpStatus: res.status,
    };
  }
}

export function createKeycloakIsolatedAdminClient(
  opts: KeycloakIsolatedAdminOptions,
): KeycloakIsolatedAdminClient {
  return new KeycloakIsolatedAdminClient(opts);
}
