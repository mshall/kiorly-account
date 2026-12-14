/**
 * Migration eligibility assessment (IDP-08).
 */
import type { CanonicalIdentityRegistry } from '../identity-mapping.js';
import type { CanonicalSubjectId, IdpBackendKind, MigrationEligibility } from '../types.js';
import { isSupportedMigrationDirection } from './compatibility-matrix.js';
import { detectConflicts } from './conflicts.js';
import type { EligibilityResult, MigrationAccountSnapshot } from './types.js';

export interface AssessEligibilityInput {
  account: MigrationAccountSnapshot;
  targetProvider: IdpBackendKind;
  targetIssuer: string;
  registry: CanonicalIdentityRegistry;
  cohort?: MigrationAccountSnapshot[];
}

export function assessAccountEligibility(input: AssessEligibilityInput): EligibilityResult {
  const { account, targetProvider, targetIssuer, registry, cohort } = input;
  const sourceProvider = account.sourceProvider;
  const reasons: string[] = [];
  const requiredReenroll: EligibilityResult['requiredReenroll'] = [];

  if (!isSupportedMigrationDirection(sourceProvider, targetProvider)) {
    return {
      canonicalSub: account.canonicalSub,
      verdict: 'blocked_same_provider',
      eligible: false,
      reasons: ['Source and target providers must be different supported backends'],
      sourceProvider,
      targetProvider,
      requiredReenroll: [],
      conflicts: [],
    };
  }

  const conflicts = detectConflicts({
    account,
    sourceProvider,
    targetProvider,
    targetIssuer,
    registry,
    cohort,
  });

  if (conflicts.some((c) => c.code === 'REAL_USER_REFUSED')) {
    return {
      canonicalSub: account.canonicalSub,
      verdict: 'blocked_real_user',
      eligible: false,
      reasons: conflicts.map((c) => c.detail),
      sourceProvider,
      targetProvider,
      requiredReenroll: [],
      conflicts,
    };
  }

  if (conflicts.some((c) => c.code === 'SUSPENDED_ACCOUNT')) {
    return {
      canonicalSub: account.canonicalSub,
      verdict: 'blocked_suspended',
      eligible: false,
      reasons: conflicts.map((c) => c.detail),
      sourceProvider,
      targetProvider,
      requiredReenroll: [],
      conflicts,
    };
  }

  const hardBlocks = conflicts.filter((c) =>
    ['TARGET_BINDING_EXISTS', 'MISSING_SOURCE_BINDING', 'DIRECTION_UNSUPPORTED'].includes(c.code),
  );
  if (hardBlocks.length > 0) {
    return {
      canonicalSub: account.canonicalSub,
      verdict: 'blocked_conflict',
      eligible: false,
      reasons: hardBlocks.map((c) => c.detail),
      sourceProvider,
      targetProvider,
      requiredReenroll: [],
      conflicts,
    };
  }

  // Credentials that cannot transfer → re-enrollment path.
  if (account.hasPassword) {
    requiredReenroll.push('password');
    reasons.push('Password hash is not transferable; verified ownership + password re-enrollment required.');
  }
  if (account.hasTotp) {
    requiredReenroll.push('totp');
    reasons.push('TOTP secret is not exportable; re-enrollment required on target.');
  }
  if (account.hasPasskey) {
    requiredReenroll.push('passkey');
    reasons.push('Passkey credentials are not exportable; re-enrollment required on target.');
  }
  if (account.kind === 'passwordless_phone') {
    requiredReenroll.push('phone_otp');
    reasons.push('Phone OTP passwordless requires ownership proof and re-bind on target.');
  }

  if (conflicts.some((c) => c.code === 'SOFT_SIGNAL_COLLISION' || c.code === 'CANONICAL_ALREADY_DUAL_HOMED')) {
    // Dual-homed / soft collision: still report; dual-home is informational for dry-run.
    for (const c of conflicts) reasons.push(c.detail);
  }

  if (requiredReenroll.length > 0) {
    return {
      canonicalSub: account.canonicalSub,
      verdict: 'eligible_with_reenroll',
      eligible: true,
      reasons,
      sourceProvider,
      targetProvider,
      requiredReenroll,
      conflicts,
    };
  }

  reasons.push('Metadata and binding can be dual-written; no credential transfer claimed.');
  return {
    canonicalSub: account.canonicalSub,
    verdict: 'eligible',
    eligible: true,
    reasons,
    sourceProvider,
    targetProvider,
    requiredReenroll: [],
    conflicts,
  };
}

/** Adapter-facing shape used by IdpProviderAdapter.assessMigrationEligibility. */
export function toAdapterMigrationEligibility(
  result: EligibilityResult,
): MigrationEligibility {
  return {
    canonicalSub: result.canonicalSub,
    eligible: result.eligible,
    reasons: result.reasons,
    sourceProvider: result.sourceProvider,
    targetProvider: result.targetProvider,
  };
}

export function assessCohortEligibility(
  accounts: MigrationAccountSnapshot[],
  targetProvider: IdpBackendKind,
  targetIssuer: string,
  registry: CanonicalIdentityRegistry,
): Map<CanonicalSubjectId, EligibilityResult> {
  const out = new Map<CanonicalSubjectId, EligibilityResult>();
  for (const account of accounts) {
    out.set(
      account.canonicalSub,
      assessAccountEligibility({ account, targetProvider, targetIssuer, registry, cohort: accounts }),
    );
  }
  return out;
}
