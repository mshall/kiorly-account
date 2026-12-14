/**
 * Cognito Admin operations through the official AWS SDK v3 (CLOSE-011).
 *
 * Requests are SigV4-signed by the SDK with the process's IAM credentials (task role / default provider chain); no admin token or
 * access key is stored in Passport configuration. Synthetic identities in isolated environments only. Never sends a password,
 * a TemporaryPassword, TOTP secrets or passkey material; invitations are suppressed.
 *
 * Pool prerequisite (documented in Docs/IDP_REGIONAL_QUALIFICATION.md): custom attributes `custom:kiorly_canonical_sub` and
 * `custom:kiorly_synthetic` must exist on the isolated user pool.
 */
import {
  AdminCreateUserCommand,
  AdminDisableUserCommand,
  AdminEnableUserCommand,
  AdminUserGlobalSignOutCommand,
  CognitoIdentityProviderClient,
  DescribeUserPoolCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { assertIsolatedEnv, assertSyntheticOnly, isSyntheticProviderSubject } from './synthetic-guard.js';
import type { IsolatedAdminClient, SyntheticLifecycleResult, SyntheticProvisionRequest, SyntheticProvisionResult } from './types.js';

/** The subset of the SDK client used here (tests inject a fake; production passes CognitoIdentityProviderClient). */
export interface CognitoSdkLike {
  send(command: unknown): Promise<{ $metadata?: { httpStatusCode?: number } } & Record<string, unknown>>;
}

export interface CognitoSdkAdminOptions {
  isolatedEnv: true;
  region: string;
  userPoolId: string;
  client?: CognitoSdkLike;
}

const USER_POOL_ID_RE = /^[a-z]{2}(-[a-z]+)+-\d_[A-Za-z0-9]+$/;

/** Safe error: SDK error name and HTTP status only — never the message, request or credentials. */
export class CognitoAdminError extends Error {
  constructor(readonly operation: string, readonly errorName: string, readonly httpStatus: number | null) {
    super(`Cognito ${operation} failed (${errorName}${httpStatus ? `, HTTP ${httpStatus}` : ''})`);
    this.name = 'CognitoAdminError';
  }
}

function sdkError(operation: string, e: unknown): CognitoAdminError {
  const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
  return new CognitoAdminError(operation, err?.name ?? 'Error', err?.$metadata?.httpStatusCode ?? null);
}

export class CognitoSdkAdminClient implements IsolatedAdminClient {
  readonly provider = 'cognito' as const;
  readonly isolatedEnv = true as const;
  private readonly client: CognitoSdkLike;

  constructor(private readonly opts: CognitoSdkAdminOptions) {
    assertIsolatedEnv(opts.isolatedEnv, 'CognitoSdkAdminClient');
    if (!USER_POOL_ID_RE.test(opts.userPoolId ?? '')) throw new Error('userPoolId must be a Cognito user pool id (region_xxx)');
    if (!opts.region?.trim()) throw new Error('region is required');
    if (!opts.userPoolId.startsWith(`${opts.region}_`)) throw new Error('userPoolId region does not match region');
    this.client = opts.client ?? (new CognitoIdentityProviderClient({ region: opts.region }) as unknown as CognitoSdkLike);
  }

  private async send(operation: string, command: unknown): Promise<number> {
    try {
      const out = await this.client.send(command);
      return out.$metadata?.httpStatusCode ?? 200;
    } catch (e) {
      throw sdkError(operation, e);
    }
  }

  async provisionSynthetic(input: SyntheticProvisionRequest): Promise<SyntheticProvisionResult> {
    assertSyntheticOnly({ canonicalSub: input.canonicalSub, providerSubject: input.providerSubjectHint, isRealUser: input.isRealUser, operation: 'Cognito AdminCreateUser' });
    const username = input.providerSubjectHint?.trim() || `synth-cognito-${input.canonicalSub}`;
    if (!isSyntheticProviderSubject(username)) assertSyntheticOnly({ providerSubject: username, canonicalSub: input.canonicalSub, operation: 'Cognito AdminCreateUser' });
    const command = new AdminCreateUserCommand({
      UserPoolId: this.opts.userPoolId,
      Username: username,
      MessageAction: 'SUPPRESS',
      UserAttributes: [
        ...(input.email ? [{ Name: 'email', Value: input.email }] : []),
        ...(input.phone ? [{ Name: 'phone_number', Value: input.phone }] : []),
        ...(input.displayName ? [{ Name: 'name', Value: input.displayName }] : []),
        { Name: 'custom:kiorly_canonical_sub', Value: input.canonicalSub },
        { Name: 'custom:kiorly_synthetic', Value: 'true' },
      ],
    });
    try {
      const status = await this.send('AdminCreateUser', command);
      return { provider: 'cognito', providerSubject: username, httpStatus: status, credentialsTransferred: false };
    } catch (e) {
      if (e instanceof CognitoAdminError && e.errorName === 'UsernameExistsException') {
        return { provider: 'cognito', providerSubject: username, httpStatus: 409, credentialsTransferred: false };
      }
      throw e;
    }
  }

  private async lifecycle(action: SyntheticLifecycleResult['action'], providerSubject: string, canonicalSub: string): Promise<SyntheticLifecycleResult> {
    const operation = action === 'suspend' ? 'AdminDisableUser' : 'AdminEnableUser';
    assertSyntheticOnly({ providerSubject, canonicalSub, operation: `Cognito ${operation}` });
    const input = { UserPoolId: this.opts.userPoolId, Username: providerSubject };
    const status = await this.send(operation, action === 'suspend' ? new AdminDisableUserCommand(input) : new AdminEnableUserCommand(input));
    return { provider: 'cognito', providerSubject, action, httpStatus: status };
  }

  activateSynthetic(providerSubject: string, canonicalSub: string) { return this.lifecycle('activate', providerSubject, canonicalSub); }
  suspendSynthetic(providerSubject: string, canonicalSub: string) { return this.lifecycle('suspend', providerSubject, canonicalSub); }
  recoverSynthetic(providerSubject: string, canonicalSub: string) { return this.lifecycle('recover', providerSubject, canonicalSub); }

  /** AdminUserGlobalSignOut: invalidates the synthetic user's refresh tokens (access tokens live until expiry — Cognito limit). */
  async revokeSessionsSynthetic(providerSubject: string, canonicalSub: string): Promise<{ httpStatus: number }> {
    assertSyntheticOnly({ providerSubject, canonicalSub, operation: 'Cognito AdminUserGlobalSignOut' });
    return { httpStatus: await this.send('AdminUserGlobalSignOut', new AdminUserGlobalSignOutCommand({ UserPoolId: this.opts.userPoolId, Username: providerSubject })) };
  }

  /** DescribeUserPool reachability probe (IAM + pool id); returns status only. */
  async health(): Promise<{ healthy: boolean; httpStatus: number | null; errorName?: string }> {
    try {
      return { healthy: true, httpStatus: await this.send('DescribeUserPool', new DescribeUserPoolCommand({ UserPoolId: this.opts.userPoolId })) };
    } catch (e) {
      const err = e as CognitoAdminError;
      return { healthy: false, httpStatus: err.httpStatus ?? null, errorName: err.errorName };
    }
  }
}

export function createCognitoSdkAdminClient(opts: CognitoSdkAdminOptions): CognitoSdkAdminClient {
  return new CognitoSdkAdminClient(opts);
}
