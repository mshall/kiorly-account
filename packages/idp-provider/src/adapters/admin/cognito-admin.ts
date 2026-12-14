/**
 * Cognito Admin* request SHAPES for fixtures (FINAL-006).
 *
 * Not the AWS wire protocol: real Cognito requires SigV4-signed requests, which this bearer-token client does not produce.
 * Runtime code uses `CognitoSdkAdminClient` (cognito-sdk-admin.ts, AWS SDK v3). Kept for payload-shape tests only.
 * Never sends passwords or MFA secrets.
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

export interface CognitoIsolatedAdminOptions extends IsolatedAdminClientOptions {
  userPoolId: string;
  region?: string;
}

export class CognitoIsolatedAdminClient implements IsolatedAdminClient {
  readonly provider = 'cognito' as const;
  readonly isolatedEnv = true as const;
  private readonly opts: CognitoIsolatedAdminOptions;
  private readonly fetchImpl: typeof fetch;

  constructor(opts: CognitoIsolatedAdminOptions) {
    assertIsolatedEnv(opts.isolatedEnv, 'CognitoIsolatedAdminClient');
    if (!opts.userPoolId?.trim()) throw new Error('userPoolId is required');
    if (!opts.adminBaseUrl?.trim()) throw new Error('adminBaseUrl is required');
    if (!opts.adminTokenRef.startsWith('env:') && !opts.adminTokenRef.startsWith('aws-sm:')) {
      throw new Error('adminTokenRef must be a secret reference (env: or aws-sm:)');
    }
    this.opts = opts;
    this.fetchImpl = opts.fetchImpl ?? fetch;
  }

  async provisionSynthetic(input: SyntheticProvisionRequest): Promise<SyntheticProvisionResult> {
    assertSyntheticOnly({
      canonicalSub: input.canonicalSub,
      providerSubject: input.providerSubjectHint,
      isRealUser: input.isRealUser,
      operation: 'Cognito AdminCreateUser',
    });
    const username =
      input.providerSubjectHint?.trim() || `synth-cognito-${input.canonicalSub}`;
    if (!isSyntheticProviderSubject(username)) {
      assertSyntheticOnly({
        providerSubject: username,
        canonicalSub: input.canonicalSub,
        operation: 'Cognito AdminCreateUser',
      });
    }

    const token = await this.opts.resolveSecretRef(this.opts.adminTokenRef);
    const body = {
      UserPoolId: this.opts.userPoolId,
      Username: username,
      MessageAction: 'SUPPRESS',
      UserAttributes: [
        { Name: 'preferred_username', Value: username },
        ...(input.email ? [{ Name: 'email', Value: input.email }] : []),
        ...(input.phone ? [{ Name: 'phone_number', Value: input.phone }] : []),
        ...(input.displayName ? [{ Name: 'name', Value: input.displayName }] : []),
        { Name: 'custom:kiorly_canonical_sub', Value: input.canonicalSub },
        { Name: 'custom:kiorly_synthetic', Value: 'true' },
      ],
      // Explicit: no TemporaryPassword — passwordless / re-enroll only.
    };

    const res = await this.fetchImpl(this.opts.adminBaseUrl.replace(/\/$/, ''), {
      method: 'POST',
      headers: {
        'content-type': 'application/x-amz-json-1.1',
        'x-amz-target': 'AWSCognitoIdentityProviderService.AdminCreateUser',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok && res.status !== 409) {
      throw new Error(`Cognito AdminCreateUser failed with HTTP ${res.status}`);
    }

    return {
      provider: 'cognito',
      providerSubject: username,
      httpStatus: res.status,
      credentialsTransferred: false,
    };
  }

  async activateSynthetic(
    providerSubject: string,
    canonicalSub: string,
  ): Promise<SyntheticLifecycleResult> {
    return this.lifecycle('activate', 'AdminEnableUser', providerSubject, canonicalSub);
  }

  async suspendSynthetic(
    providerSubject: string,
    canonicalSub: string,
  ): Promise<SyntheticLifecycleResult> {
    return this.lifecycle('suspend', 'AdminDisableUser', providerSubject, canonicalSub);
  }

  async recoverSynthetic(
    providerSubject: string,
    canonicalSub: string,
  ): Promise<SyntheticLifecycleResult> {
    return this.lifecycle('recover', 'AdminEnableUser', providerSubject, canonicalSub);
  }

  private async lifecycle(
    action: SyntheticLifecycleResult['action'],
    target: string,
    providerSubject: string,
    canonicalSub: string,
  ): Promise<SyntheticLifecycleResult> {
    assertSyntheticOnly({
      providerSubject,
      canonicalSub,
      operation: `Cognito ${target}`,
    });
    const token = await this.opts.resolveSecretRef(this.opts.adminTokenRef);
    const res = await this.fetchImpl(this.opts.adminBaseUrl.replace(/\/$/, ''), {
      method: 'POST',
      headers: {
        'content-type': 'application/x-amz-json-1.1',
        'x-amz-target': `AWSCognitoIdentityProviderService.${target}`,
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        UserPoolId: this.opts.userPoolId,
        Username: providerSubject,
      }),
    });
    if (!res.ok) throw new Error(`Cognito ${target} failed with HTTP ${res.status}`);
    return {
      provider: 'cognito',
      providerSubject,
      action,
      httpStatus: res.status,
    };
  }
}

export function createCognitoIsolatedAdminClient(
  opts: CognitoIsolatedAdminOptions,
): CognitoIsolatedAdminClient {
  return new CognitoIsolatedAdminClient(opts);
}
