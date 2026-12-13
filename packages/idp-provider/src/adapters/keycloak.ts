/**
 * Self-hosted Keycloak adapter (IDP-01).
 * Strong protocol coverage (sessions, native back-channel logout).
 * Phone OTP / WhatsApp is partial — needs custom authenticator SPI (not pretended native).
 * Does NOT force Keycloak as default; registration only. Cutover is a separate approved mode change.
 */
import { BaseIdpAdapter, type AdapterEndpoints } from './base.js';
import { getCapability } from '../capabilities.js';
import { UnsupportedIdpCapabilityError } from '../types.js';
import type {
  MfaEnrollResult,
  ProvisioningInput,
  StepUpResult,
} from '../types.js';

export interface KeycloakAdapterOptions {
  /** Realm issuer, e.g. https://account.eg.kiorly.com/realms/kiorly-consumer */
  issuer: string;
  realm?: string;
}

export class KeycloakAdapter extends BaseIdpAdapter {
  readonly kind = 'keycloak' as const;
  protected endpoints: AdapterEndpoints;
  readonly realm: string;

  constructor(opts: KeycloakAdapterOptions) {
    super();
    const issuer = opts.issuer.replace(/\/$/, '');
    this.realm = opts.realm ?? issuer.split('/realms/')[1] ?? 'kiorly-consumer';
    this.endpoints = {
      issuer,
      authorizationEndpoint: `${issuer}/protocol/openid-connect/auth`,
      tokenEndpoint: `${issuer}/protocol/openid-connect/token`,
      jwksUri: `${issuer}/protocol/openid-connect/certs`,
      endSessionEndpoint: `${issuer}/protocol/openid-connect/logout`,
      revocationEndpoint: `${issuer}/protocol/openid-connect/revoke`,
    };
  }

  async revokeSession(_opts: { providerSubject: string; sid?: string }): Promise<void> {
    this.requireCapability('session_revocation');
    // Native admin sessions API — live call deferred (no cloud apply in Wave 1).
  }

  async listSessions(_providerSubject: string): Promise<Array<{ sid: string; createdAt?: string }>> {
    this.requireCapability('session_list');
    return [];
  }

  async provision(input: ProvisioningInput): Promise<{ providerSubject: string }> {
    this.requireCapability('provisioning');
    return { providerSubject: `keycloak-pending:${input.canonicalSub}` };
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
    return { method, enrollmentId: `keycloak-mfa-${method}` };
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
    method: 'totp' | 'passkey',
    _proof: string,
  ): Promise<StepUpResult> {
    this.requireCapability('step_up');
    return {
      elevated: false,
      acr: 'urn:kiorex:acr:mfa',
      amr: method === 'totp' ? ['otp'] : ['swk'],
    };
  }

  /**
   * Phone OTP is partial on Keycloak until the custom authenticator SPI ships.
   * Calling this surfaces the honest gap instead of pretending Cognito parity.
   */
  assertPhoneOtpRequiresSpi(): void {
    const support = getCapability('keycloak', 'phone_otp_custom_auth').support;
    if (support === 'native') {
      throw new Error('Keycloak matrix must not claim native phone OTP without SPI');
    }
    if (!['partial', 'compensating', 'unsupported'].includes(support)) {
      throw new UnsupportedIdpCapabilityError('keycloak', 'phone_otp_custom_auth');
    }
  }
}

export function createKeycloakAdapter(opts: KeycloakAdapterOptions): KeycloakAdapter {
  return new KeycloakAdapter(opts);
}
