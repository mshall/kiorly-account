/**
 * AWS Cognito adapter (IDP-01).
 * Honest gaps: no native OIDC back-channel logout; session list is compensating via Passport.
 * Reuses the same capability matrix as packages/idp-provider/src/capabilities.ts.
 * Admin SDK seed helper remains in scripts/adapters/cognito-adapter.mjs (demo seed only).
 */
import { BaseIdpAdapter, type AdapterEndpoints } from './base.js';
import { getCapability } from '../capabilities.js';
import { UnsupportedIdpCapabilityError } from '../types.js';
import type {
  MfaEnrollResult,
  ProvisioningInput,
  StepUpResult,
} from '../types.js';

export interface CognitoAdapterOptions {
  issuer: string;
  domainAuthorizeUrl?: string;
  tokenEndpoint?: string;
  jwksUri?: string;
  logoutUrl?: string;
  userPoolId?: string;
  region?: string;
}

export class CognitoAdapter extends BaseIdpAdapter {
  readonly kind = 'cognito' as const;
  protected endpoints: AdapterEndpoints;
  readonly userPoolId?: string;
  readonly region?: string;

  constructor(opts: CognitoAdapterOptions) {
    super();
    const issuer = opts.issuer.replace(/\/$/, '');
    this.endpoints = {
      issuer,
      authorizationEndpoint: opts.domainAuthorizeUrl ?? `${issuer}/oauth2/authorize`,
      tokenEndpoint: opts.tokenEndpoint ?? `${issuer}/oauth2/token`,
      jwksUri: opts.jwksUri ?? `${issuer}/.well-known/jwks.json`,
      endSessionEndpoint: opts.logoutUrl ?? `${issuer}/logout`,
    };
    this.userPoolId = opts.userPoolId;
    this.region = opts.region;
  }

  async revokeSession(_opts: { providerSubject: string; sid?: string }): Promise<void> {
    // Compensating: AdminUserGlobalSignOut + Passport @kiorly/backchannel fan-out (not silent).
    this.requireCapability('session_revocation');
    const support = getCapability('cognito', 'session_revocation').support;
    if (support === 'unsupported') {
      throw new UnsupportedIdpCapabilityError('cognito', 'session_revocation');
    }
    // Wave 1: contract acknowledges compensating path; live Admin API call is operator-owned.
  }

  async listSessions(_providerSubject: string): Promise<Array<{ sid: string; createdAt?: string }>> {
    this.requireCapability('session_list');
    // Compensating capability — Passport session_meta is authoritative.
    return [];
  }

  async provision(input: ProvisioningInput): Promise<{ providerSubject: string }> {
    this.requireCapability('provisioning');
    // Canonical sub stays Passport-owned; Cognito username/sub is a binding, not the identity.
    return { providerSubject: `cognito-pending:${input.canonicalSub}` };
  }

  async activate(_providerSubject: string): Promise<void> {
    this.requireCapability('activation');
  }

  async suspend(_providerSubject: string): Promise<void> {
    this.requireCapability('suspension');
  }

  async recover(_providerSubject: string): Promise<void> {
    this.requireCapability('recovery');
  }

  async enrollMfa(_providerSubject: string, method: 'totp' | 'passkey'): Promise<MfaEnrollResult> {
    this.requireCapability('mfa_enroll');
    return { method, enrollmentId: `cognito-mfa-${method}` };
  }

  async verifyMfa(
    _providerSubject: string,
    _method: 'totp' | 'passkey',
    _proof: string,
  ): Promise<{ verified: boolean }> {
    this.requireCapability('mfa_verify');
    return { verified: false };
  }

  async stepUp(
    _providerSubject: string,
    _method: 'totp' | 'passkey',
    _proof: string,
  ): Promise<StepUpResult> {
    // Compensating: Passport step-up endpoint remains source of elevated acr.
    this.requireCapability('step_up');
    return { elevated: false, acr: 'urn:kiorex:acr:basic', amr: [] };
  }

  /** Explicit: Cognito does not natively emit OIDC back-channel logout. */
  assertNoNativeBackchannelLogout(): void {
    const support = getCapability('cognito', 'backchannel_logout_native').support;
    if (support !== 'unsupported') {
      throw new Error('Cognito matrix must mark backchannel_logout_native as unsupported');
    }
  }
}

export function createCognitoAdapter(opts: CognitoAdapterOptions): CognitoAdapter {
  return new CognitoAdapter(opts);
}
