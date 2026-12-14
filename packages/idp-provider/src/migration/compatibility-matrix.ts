/**
 * Explicit Cognito ↔ Keycloak migration compatibility matrix (IDP-08).
 *
 * Honest: password hashes, MFA secrets, and passkeys are NOT transferable.
 * Do not claim transparent password migration in either direction.
 */
import type { IdpBackendKind } from '../types.js';
import type {
  CompatibilityCell,
  MigrationAspect,
  MigrationDirection,
  MigrationTransferability,
} from './types.js';

const ASPECTS: MigrationAspect[] = [
  'canonical_subject',
  'external_binding',
  'password_hash',
  'mfa_totp_secret',
  'passkey_credential',
  'phone_otp_passwordless',
  'email_attribute',
  'phone_attribute',
  'display_name_attribute',
  'idp_groups',
  'passport_roles',
  'active_sessions',
  'refresh_tokens',
];

function cell(
  aspect: MigrationAspect,
  transferability: MigrationTransferability,
  notes: string,
): CompatibilityCell {
  return { aspect, transferability, notes };
}

/**
 * Shared rules for both directions — Cognito and Keycloak do not expose
 * portable password/MFA material to each other in this programme.
 */
const SHARED_CELLS: CompatibilityCell[] = [
  cell(
    'canonical_subject',
    'preserved',
    'Passport canonical sub is provider-independent and must never be rewritten during migration.',
  ),
  cell(
    'external_binding',
    'transferable',
    'Create a new issuer+subject binding on the target; dual-home during MIGRATION_IN_PROGRESS.',
  ),
  cell(
    'password_hash',
    'not_transferable',
    'No transparent password migration. Cognito and Keycloak hashes are not interchangeable; plaintext is forbidden.',
  ),
  cell(
    'mfa_totp_secret',
    're_enroll_required',
    'TOTP secrets are never exported. Verified ownership + re-enrollment on the target provider.',
  ),
  cell(
    'passkey_credential',
    're_enroll_required',
    'WebAuthn credentials are device-bound and not exportable across IdPs.',
  ),
  cell(
    'phone_otp_passwordless',
    're_enroll_required',
    'Passwordless phone OTP rebinds after ownership proof; Cognito CUSTOM_AUTH ≠ Keycloak SPI.',
  ),
  cell(
    'email_attribute',
    'transferable',
    'Soft metadata only. Never used alone to auto-link identities (IDP-02).',
  ),
  cell(
    'phone_attribute',
    'transferable',
    'Soft metadata only. Never used alone to auto-link identities (IDP-02).',
  ),
  cell(
    'display_name_attribute',
    'transferable',
    'Display name may be copied as attribute metadata; not an identity key.',
  ),
  cell(
    'idp_groups',
    'not_transferable',
    'IdP-native groups are not the system of record; do not silently mirror across providers.',
  ),
  cell(
    'passport_roles',
    'passport_owned',
    'Passport roles stay under MAPR / Control Center trusted MigrationApproval — not IdP group sync.',
  ),
  cell(
    'active_sessions',
    'revoke_only',
    'Sessions are revoked on cutover/rollback; they are never copied to the peer IdP.',
  ),
  cell(
    'refresh_tokens',
    'not_transferable',
    'Refresh tokens remain provider-issued; users re-authenticate on the target.',
  ),
];

export function migrationDirection(source: IdpBackendKind, target: IdpBackendKind): MigrationDirection {
  return `${source}->${target}`;
}

export function parseMigrationDirection(direction: MigrationDirection): {
  source: IdpBackendKind;
  target: IdpBackendKind;
} {
  const [source, target] = direction.split('->') as [IdpBackendKind, IdpBackendKind];
  if ((source !== 'cognito' && source !== 'keycloak') || (target !== 'cognito' && target !== 'keycloak')) {
    throw new Error(`Unsupported migration direction: ${direction}`);
  }
  return { source, target };
}

export function isSupportedMigrationDirection(source: IdpBackendKind, target: IdpBackendKind): boolean {
  return source !== target && (source === 'cognito' || source === 'keycloak') && (target === 'cognito' || target === 'keycloak');
}

/** Bidirectional matrix: Cognito→Keycloak and Keycloak→Cognito share the same honesty rules. */
export function getCompatibilityMatrix(direction: MigrationDirection): CompatibilityCell[] {
  const { source, target } = parseMigrationDirection(direction);
  if (!isSupportedMigrationDirection(source, target)) {
    throw new Error(`Migration ${direction} is not supported`);
  }
  // Ensure every aspect is present exactly once.
  const byAspect = new Map(SHARED_CELLS.map((c) => [c.aspect, c]));
  return ASPECTS.map((aspect) => {
    const hit = byAspect.get(aspect);
    if (!hit) throw new Error(`Missing compatibility cell for ${aspect}`);
    return { ...hit };
  });
}

export function claimsTransparentPasswordMigration(_direction: MigrationDirection): false {
  return false;
}

export function aspectsRequiringReenroll(direction: MigrationDirection): MigrationAspect[] {
  return getCompatibilityMatrix(direction)
    .filter((c) => c.transferability === 're_enroll_required')
    .map((c) => c.aspect);
}

export function summarizeCompatibility(direction: MigrationDirection): {
  direction: MigrationDirection;
  claimsTransparentPasswordMigration: false;
  cells: CompatibilityCell[];
  reenrollAspects: MigrationAspect[];
  notTransferable: MigrationAspect[];
} {
  const cells = getCompatibilityMatrix(direction);
  return {
    direction,
    claimsTransparentPasswordMigration: false,
    cells,
    reenrollAspects: cells.filter((c) => c.transferability === 're_enroll_required').map((c) => c.aspect),
    notTransferable: cells.filter((c) => c.transferability === 'not_transferable').map((c) => c.aspect),
  };
}
