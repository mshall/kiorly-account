/**
 * Provider Admin API shapes for synthetic identities in isolated env.
 * No plaintext credentials; secrets are references only.
 */
import type { IdpBackendKind } from '../../types.js';

export type AdminSecretRef = `env:${string}` | `aws-sm:${string}` | `huawei-csms:${string}`;

export interface IsolatedAdminClientOptions {
  /** Must be true to exercise real HTTP Admin API paths. */
  isolatedEnv: true;
  /** Base URL for Admin API (pool region endpoint or Keycloak server root). */
  adminBaseUrl: string;
  /** Secret REFERENCE only — never a raw password/token string. */
  adminTokenRef: AdminSecretRef;
  /**
   * Resolver for secret refs in isolated env (e.g. read process.env).
   * Must not log resolved values.
   */
  resolveSecretRef: (ref: AdminSecretRef) => Promise<string>;
  fetchImpl?: typeof fetch;
}

export interface SyntheticProvisionRequest {
  canonicalSub: string;
  providerSubjectHint?: string;
  email?: string;
  phone?: string;
  displayName?: string;
  /** Soft attributes only — never password/TOTP/passkey material. */
  isRealUser?: boolean;
}

export interface SyntheticProvisionResult {
  provider: IdpBackendKind;
  providerSubject: string;
  httpStatus: number;
  /** Honest: credential material was not transferred. */
  credentialsTransferred: false;
}

export interface SyntheticLifecycleResult {
  provider: IdpBackendKind;
  providerSubject: string;
  action: 'activate' | 'suspend' | 'recover';
  httpStatus: number;
}

export interface IsolatedAdminClient {
  readonly provider: IdpBackendKind;
  readonly isolatedEnv: true;
  provisionSynthetic(input: SyntheticProvisionRequest): Promise<SyntheticProvisionResult>;
  activateSynthetic(providerSubject: string, canonicalSub: string): Promise<SyntheticLifecycleResult>;
  suspendSynthetic(providerSubject: string, canonicalSub: string): Promise<SyntheticLifecycleResult>;
  recoverSynthetic(providerSubject: string, canonicalSub: string): Promise<SyntheticLifecycleResult>;
}
