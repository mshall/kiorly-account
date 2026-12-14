/**
 * Shared types for the Passport multi-provider IdP layer (IDP-01).
 * Canonical Kiorly identities are independent of provider subject IDs (IDP-02).
 */

/** Supported backend IdP implementations. Passport remains the branded product. */
export type IdpBackendKind = 'cognito' | 'keycloak';

/**
 * Operating modes (IDP-04). Default keeps Cognito continuation.
 * No silent failover on auth failure in any mode.
 */
export type IdpOperatingMode =
  | 'COGNITO_ONLY'
  | 'KEYCLOAK_ONLY'
  | 'COEXISTENCE'
  | 'MIGRATION_IN_PROGRESS'
  | 'ROLLBACK_IN_PROGRESS';

export const DEFAULT_IDP_OPERATING_MODE: IdpOperatingMode = 'COGNITO_ONLY';

/** Discrete capability keys advertised by adapters (honest matrix; no pretended parity). */
export type IdpCapability =
  | 'auth_initiation'
  | 'oidc_discovery'
  | 'auth_code_pkce'
  | 'token_validation'
  | 'jwks'
  | 'refresh'
  | 'logout'
  | 'session_revocation'
  | 'session_list'
  | 'backchannel_logout_native'
  | 'provisioning'
  | 'activation'
  | 'suspension'
  | 'recovery'
  | 'mfa_enroll'
  | 'mfa_verify'
  | 'step_up'
  | 'federation_external_mapping'
  | 'migration_eligibility'
  | 'health_checks'
  | 'capability_discovery'
  | 'phone_otp_custom_auth'
  | 'admin_user_export'
  | 'scim_inbound';

export type CapabilitySupport = 'native' | 'compensating' | 'unsupported' | 'partial';

export interface CapabilityEntry {
  capability: IdpCapability;
  support: CapabilitySupport;
  /** Short engineering note; never a claim of parity when support !== native. */
  notes: string;
}

/** Opaque Passport subject — ULID/UUID; never derived from phone/email or provider sub. */
export type CanonicalSubjectId = string;

/** External binding uniqueness key: issuer URL + provider subject (IDP-02). */
export interface ExternalIdentityBinding {
  issuer: string;
  subject: string;
  provider: IdpBackendKind;
  /** Passport canonical identity this binding maps to (if linked). */
  canonicalSub: CanonicalSubjectId | null;
  linkedAt?: string;
  status: 'active' | 'suspended' | 'orphaned' | 'pending_link';
}

export interface CanonicalIdentity {
  sub: CanonicalSubjectId;
  status: 'active' | 'suspended' | 'deleted';
  market?: string;
  /** Provider bindings are attachments; never replace the canonical sub. */
  bindings: ExternalIdentityBinding[];
}

export interface OidcDiscoveryDocument {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint?: string;
  revocation_endpoint?: string;
  userinfo_endpoint?: string;
  [key: string]: unknown;
}

export interface AuthInitiationRequest {
  clientId: string;
  redirectUri: string;
  scope: string;
  state: string;
  nonce: string;
  codeChallenge: string;
  codeChallengeMethod: 'S256';
  loginHint?: string;
  acrValues?: string;
}

export interface AuthInitiationResult {
  authorizationUrl: string;
  provider: IdpBackendKind;
}

export interface TokenSet {
  access_token: string;
  id_token?: string;
  refresh_token?: string;
  token_type: 'Bearer';
  expires_in: number;
  scope?: string;
}

export interface CodeExchangeRequest {
  clientId: string;
  code: string;
  redirectUri: string;
  codeVerifier: string;
  clientSecretRef?: string;
}

export interface ValidatedTokenClaims {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  iat?: number;
  client_id?: string;
  [key: string]: unknown;
}

export interface TokenValidationInput {
  token: string;
  /** Expected issuers (trusted allow-list). */
  expectedIssuers: string[];
  /** Expected audiences (at least one must match). */
  expectedAudiences: string[];
}

export interface JwksDocument {
  keys: Array<Record<string, unknown>>;
}

export interface ProvisioningInput {
  canonicalSub: CanonicalSubjectId;
  phone?: string;
  email?: string;
  displayName?: string;
  locale?: 'ar' | 'en';
  attributes?: Record<string, string>;
}

export interface MigrationEligibility {
  canonicalSub: CanonicalSubjectId;
  eligible: boolean;
  reasons: string[];
  sourceProvider: IdpBackendKind;
  targetProvider: IdpBackendKind;
}

export interface HealthCheckResult {
  provider: IdpBackendKind;
  healthy: boolean;
  checkedAt: string;
  details: Record<string, string | boolean | number>;
}

export interface MfaEnrollResult {
  method: 'totp' | 'passkey';
  enrollmentId: string;
  /** Secret material must never be logged; adapters may return a one-time URI for UI. */
  otpauthUri?: string;
}

export interface StepUpResult {
  elevated: boolean;
  acr: string;
  amr: string[];
}

export class UnsupportedIdpCapabilityError extends Error {
  readonly capability: IdpCapability;
  readonly provider: IdpBackendKind;

  constructor(provider: IdpBackendKind, capability: IdpCapability, detail?: string) {
    super(
      detail ??
        `Provider ${provider} does not support capability ${capability} (honest matrix; no silent fallback)`,
    );
    this.name = 'UnsupportedIdpCapabilityError';
    this.capability = capability;
    this.provider = provider;
  }
}

export class IdpModeTransitionError extends Error {
  readonly from: IdpOperatingMode;
  readonly to: IdpOperatingMode;

  constructor(from: IdpOperatingMode, to: IdpOperatingMode, detail?: string) {
    super(detail ?? `Invalid IdP mode transition ${from} -> ${to}`);
    this.name = 'IdpModeTransitionError';
    this.from = from;
    this.to = to;
  }
}

export class TokenTrustError extends Error {
  readonly code: 'ISSUER_REJECTED' | 'AUDIENCE_REJECTED' | 'MALFORMED';

  constructor(code: TokenTrustError['code'], message: string) {
    super(message);
    this.name = 'TokenTrustError';
    this.code = code;
  }
}
