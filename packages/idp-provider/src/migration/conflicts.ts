/**
 * Migration conflict detection (IDP-08).
 * Soft-signal collisions are reported; they never auto-link (IDP-02).
 */
import type { IdentityRegistryPort } from '../persistence/ports.js';
import type { CanonicalIdentity, CanonicalSubjectId, IdpBackendKind } from '../types.js';
import type { MigrationAccountSnapshot, MigrationConflict } from './types.js';

/** Sync or async registry lookup used by conflict scan. */
export type RegistryLookup = Pick<IdentityRegistryPort, 'get' | 'findByBinding'> | {
  get(sub: CanonicalSubjectId): CanonicalIdentity | null;
  findByBinding(issuer: string, subject: string): CanonicalIdentity | null;
};

export interface ConflictScanInput {
  account: MigrationAccountSnapshot;
  sourceProvider: IdpBackendKind;
  targetProvider: IdpBackendKind;
  targetIssuer: string;
  registry: RegistryLookup;
  /** Other synthetic accounts in the same batch (soft-signal scan). */
  cohort?: MigrationAccountSnapshot[];
}

export async function detectConflicts(input: ConflictScanInput): Promise<MigrationConflict[]> {
  const { account, sourceProvider, targetProvider, targetIssuer, registry, cohort = [] } = input;
  const conflicts: MigrationConflict[] = [];

  if (account.isRealUser) {
    conflicts.push({
      code: 'REAL_USER_REFUSED',
      canonicalSub: account.canonicalSub,
      detail: 'Engine refuses real-user migration; synthetic accounts only until founder unlock (BLOCKED_FOUNDER).',
    });
  }

  if (account.suspended) {
    conflicts.push({
      code: 'SUSPENDED_ACCOUNT',
      canonicalSub: account.canonicalSub,
      detail: 'Suspended accounts are blocked from migration until recovered.',
    });
  }

  if (sourceProvider === targetProvider) {
    conflicts.push({
      code: 'DIRECTION_UNSUPPORTED',
      canonicalSub: account.canonicalSub,
      detail: 'Source and target providers must differ.',
    });
  }

  if (!account.sourceIssuer?.trim() || !account.sourceSubject?.trim()) {
    conflicts.push({
      code: 'MISSING_SOURCE_BINDING',
      canonicalSub: account.canonicalSub,
      detail: 'Source issuer+subject binding is required.',
    });
  }

  const identity = await Promise.resolve(registry.get(account.canonicalSub));
  if (identity) {
    const alreadyOnTarget = identity.bindings.some(
      (b) => b.provider === targetProvider && b.status === 'active',
    );
    if (alreadyOnTarget) {
      conflicts.push({
        code: 'CANONICAL_ALREADY_DUAL_HOMED',
        canonicalSub: account.canonicalSub,
        detail: `Canonical identity already has an active ${targetProvider} binding.`,
      });
    }
  }

  if (account.targetSubjectHint) {
    const existing = await Promise.resolve(
      registry.findByBinding(targetIssuer, account.targetSubjectHint),
    );
    if (existing && existing.sub !== account.canonicalSub) {
      conflicts.push({
        code: 'TARGET_BINDING_EXISTS',
        canonicalSub: account.canonicalSub,
        detail: `Target issuer+subject already bound to ${existing.sub}.`,
      });
    }
  }

  // Soft-signal collision among cohort — report only; never auto-link.
  for (const other of cohort) {
    if (other.canonicalSub === account.canonicalSub) continue;
    const emailHit = account.email && other.email && account.email.toLowerCase() === other.email.toLowerCase();
    const phoneHit = account.phone && other.phone && account.phone === other.phone;
    if (emailHit || phoneHit) {
      conflicts.push({
        code: 'SOFT_SIGNAL_COLLISION',
        canonicalSub: account.canonicalSub,
        detail: `Soft signal collision with ${other.canonicalSub}; requires explicit binding review (no auto-link).`,
      });
    }
  }

  return conflicts;
}
