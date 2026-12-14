/**
 * Self-hosted Keycloak adapter (IDP-01).
 * Strong protocol coverage (sessions, native back-channel logout).
 * Phone OTP: compensating via Passport-mediated engine (FINAL-SEC-04 authoritative) — not native Keycloak OTP.
 * TypeScript SPI client is the supported SPI surface; Java stubs do not provide runtime auth.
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
   * Phone OTP is Passport-mediated (compensating), not native Keycloak.
   * TypeScript SPI client may call Passport; Cognito remains the default consumer path.
   */
  assertPhoneOtpRequiresSpi(): void {
    const support = getCapability('keycloak', 'phone_otp_custom_auth').support;
    if (support === 'native') {
      throw new Error('Keycloak matrix must not claim native phone OTP');
    }
    if (!['partial', 'compensating', 'unsupported'].includes(support)) {
      throw new UnsupportedIdpCapabilityError('keycloak', 'phone_otp_custom_auth');
    }
  }

  /**
   * FINAL-SEC-04 authoritative pointer — engine lives in `@kiorly/otp-sender`.
   * Never activates Keycloak consumer traffic by itself.
   * javaSpiProvidesRuntimeAuth is always false in this drop.
   */
  phoneOtpBridge(): {
    mode: 'passport_mediated';
    authoritativePath: 'passport_mediated';
    activatedByDefault: false;
    deliveryDefault: 'synthetic';
    messagingHubFlag: 'account.otp_via_hub';
    privilegedMfaWeakened: false;
    enginePackage: '@kiorly/otp-sender';
    javaSpiProvidesRuntimeAuth: false;
    typescriptSpiClient: true;
  } {
    this.assertPhoneOtpRequiresSpi();
    return {
      mode: 'passport_mediated',
      authoritativePath: 'passport_mediated',
      activatedByDefault: false,
      deliveryDefault: 'synthetic',
      messagingHubFlag: 'account.otp_via_hub',
      privilegedMfaWeakened: false,
      enginePackage: '@kiorly/otp-sender',
      javaSpiProvidesRuntimeAuth: false,
      typescriptSpiClient: true,
    };
  }
}

export function createKeycloakAdapter(opts: KeycloakAdapterOptions): KeycloakAdapter {
  return new KeycloakAdapter(opts);
}
