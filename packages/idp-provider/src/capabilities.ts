/**
 * Explicit provider capability matrix (IDP-01).
 * Cognito and Keycloak differences are intentional — do not pretend parity.
 */
import type { CapabilityEntry, IdpBackendKind, IdpCapability } from './types.js';

const ALL_CAPABILITIES: IdpCapability[] = [
  'auth_initiation',
  'oidc_discovery',
  'auth_code_pkce',
  'token_validation',
  'jwks',
  'refresh',
  'logout',
  'session_revocation',
  'session_list',
  'backchannel_logout_native',
  'provisioning',
  'activation',
  'suspension',
  'recovery',
  'mfa_enroll',
  'mfa_verify',
  'step_up',
  'federation_external_mapping',
  'migration_eligibility',
  'health_checks',
  'capability_discovery',
  'phone_otp_custom_auth',
  'admin_user_export',
  'scim_inbound',
];

/** Cognito: strong managed OTP path; compensating session/back-channel story. */
const COGNITO: Record<IdpCapability, Omit<CapabilityEntry, 'capability'>> = {
  auth_initiation: { support: 'native', notes: 'Hosted UI / authorize endpoint' },
  oidc_discovery: { support: 'native', notes: '/.well-known/openid-configuration on user-pool domain' },
  auth_code_pkce: { support: 'native', notes: 'S256 required for public clients' },
  token_validation: { support: 'native', notes: 'JWKS; access tokens often carry client_id instead of aud — products must accept either per contract' },
  jwks: { support: 'native', notes: 'Cognito JWKS URI' },
  refresh: { support: 'partial', notes: 'Refresh available; rotation + reuse detection tier-dependent (verify)' },
  logout: { support: 'partial', notes: 'RP logout via Cognito logout endpoint; not full OIDC back-channel' },
  session_revocation: { support: 'compensating', notes: 'AdminUserGlobalSignOut / RevokeToken + Passport fan-out via @kiorly/backchannel' },
  session_list: { support: 'compensating', notes: 'No native list; Passport session_meta is source of truth' },
  backchannel_logout_native: { support: 'unsupported', notes: 'Must compensate with Passport logout dispatcher' },
  provisioning: { support: 'native', notes: 'AdminCreateUser / AdminUpdateUserAttributes' },
  activation: { support: 'native', notes: 'Enable / confirm flows' },
  suspension: { support: 'native', notes: 'AdminDisableUser' },
  recovery: { support: 'partial', notes: 'Admin enable + OTP re-challenge; password recovery N/A for passwordless patients' },
  mfa_enroll: { support: 'native', notes: 'Software token / WebAuthn on supported tiers' },
  mfa_verify: { support: 'native', notes: 'CUSTOM_AUTH / MFA challenge' },
  step_up: { support: 'compensating', notes: 'Passport step-up API + Cognito MFA; not a single Cognito step-up grant' },
  federation_external_mapping: { support: 'partial', notes: 'Cognito IdP federation + Passport federated_identities / provider bindings' },
  migration_eligibility: {
    support: 'compensating',
    notes: 'Passport-owned via IDP-08 MigrationEngine; Cognito attributes only — password hashes not exportable; no transparent migration',
  },
  health_checks: { support: 'native', notes: 'DescribeUserPool / discovery GET' },
  capability_discovery: { support: 'native', notes: 'This matrix' },
  phone_otp_custom_auth: { support: 'native', notes: 'CUSTOM_AUTH Lambda + @kiorly/otp-sender (KA-02)' },
  admin_user_export: { support: 'partial', notes: 'List/export attributes via API; password hashes not exportable' },
  scim_inbound: { support: 'unsupported', notes: 'Passport SCIM is org-directory sync, not Cognito SCIM' },
};

/** Keycloak: full protocol surface; OTP/WhatsApp needs custom authenticator SPI. */
const KEYCLOAK: Record<IdpCapability, Omit<CapabilityEntry, 'capability'>> = {
  auth_initiation: { support: 'native', notes: 'OIDC authorize' },
  oidc_discovery: { support: 'native', notes: 'Realm well-known' },
  auth_code_pkce: { support: 'native', notes: 'S256' },
  token_validation: { support: 'native', notes: 'Standard iss/aud/exp JWKS' },
  jwks: { support: 'native', notes: 'Realm certs endpoint' },
  refresh: { support: 'native', notes: 'Refresh + revocation; rotation configurable' },
  logout: { support: 'native', notes: 'RP-initiated + admin session logout' },
  session_revocation: { support: 'native', notes: 'Admin sessions API' },
  session_list: { support: 'native', notes: 'User sessions endpoint' },
  backchannel_logout_native: { support: 'native', notes: 'OIDC back-channel logout to clients' },
  provisioning: { support: 'native', notes: 'Admin REST users API' },
  activation: { support: 'native', notes: 'enabled flag' },
  suspension: { support: 'native', notes: 'enabled=false' },
  recovery: { support: 'native', notes: 'Required actions / credential reset flows' },
  mfa_enroll: { support: 'native', notes: 'OTP / WebAuthn required actions' },
  mfa_verify: { support: 'native', notes: 'Built-in authenticators' },
  step_up: { support: 'native', notes: 'ACR / loa + authentication flows' },
  federation_external_mapping: { support: 'native', notes: 'Identity brokering; Passport still owns canonical sub' },
  migration_eligibility: {
    support: 'compensating',
    notes: 'Passport-owned via IDP-08 MigrationEngine (synthetic dry-run / re-enroll); no transparent password migration',
  },
  health_checks: { support: 'native', notes: 'Health + realm discovery' },
  capability_discovery: { support: 'native', notes: 'This matrix' },
  phone_otp_custom_auth: {
    support: 'compensating',
    notes:
      'FINAL-SEC-04 authoritative path: Passport-mediated KeycloakPhoneOtpEngine + KeycloakPhoneOtpCompletion + TypeScript SPI client (KA-02 parity). Java Authenticator stubs are NOT runtime auth. Synthetic delivery default; Messaging Hub flag-gated. Cognito remains default operating mode.',
  },
  admin_user_export: { support: 'native', notes: 'Admin export / realm partial export' },
  scim_inbound: { support: 'partial', notes: 'Possible via extensions; Passport SCIM remains product-org scoped' },
};

function matrixFor(kind: IdpBackendKind): CapabilityEntry[] {
  const src = kind === 'cognito' ? COGNITO : KEYCLOAK;
  return ALL_CAPABILITIES.map((capability) => ({ capability, ...src[capability] }));
}

/** Published capability matrix for both backends. */
export const PROVIDER_CAPABILITY_MATRIX: Record<IdpBackendKind, CapabilityEntry[]> = {
  cognito: matrixFor('cognito'),
  keycloak: matrixFor('keycloak'),
};

export function getCapabilities(kind: IdpBackendKind): CapabilityEntry[] {
  return PROVIDER_CAPABILITY_MATRIX[kind].map((e) => ({ ...e }));
}

export function getCapability(kind: IdpBackendKind, capability: IdpCapability): CapabilityEntry {
  const entry = PROVIDER_CAPABILITY_MATRIX[kind].find((e) => e.capability === capability);
  if (!entry) throw new Error(`Unknown capability ${capability}`);
  return { ...entry };
}

export function isCapabilityUsable(kind: IdpBackendKind, capability: IdpCapability): boolean {
  const support = getCapability(kind, capability).support;
  return support === 'native' || support === 'compensating' || support === 'partial';
}

export function assertCapabilityParityIsNotClaimed(): void {
  const cognitoNativeBcl = getCapability('cognito', 'backchannel_logout_native').support;
  const keycloakNativeBcl = getCapability('keycloak', 'backchannel_logout_native').support;
  if (cognitoNativeBcl === keycloakNativeBcl && cognitoNativeBcl === 'native') {
    throw new Error('Matrix incorrectly claims Cognito native back-channel logout');
  }
  const cognitoOtp = getCapability('cognito', 'phone_otp_custom_auth').support;
  const keycloakOtp = getCapability('keycloak', 'phone_otp_custom_auth').support;
  if (cognitoOtp === keycloakOtp && keycloakOtp === 'native') {
    throw new Error('Matrix incorrectly claims Keycloak native phone OTP without SPI');
  }
  if (keycloakOtp === 'native') {
    throw new Error('Keycloak phone OTP must stay compensating (Passport-mediated), not native');
  }
}

export { ALL_CAPABILITIES };
