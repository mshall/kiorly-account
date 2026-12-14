/**
 * Synthetic-only guard for provider Admin API paths (FINAL-006).
 * Real-user migration / admin execution stays BLOCKED_FOUNDER.
 */
export const REAL_USER_MIGRATION_GATE = 'BLOCKED_FOUNDER' as const;

const SYNTHETIC_SUBJECT_RE =
  /^(synth-|synthetic-|cognito-pending:|keycloak-pending:|demo-|test-syn-)/i;

export function isSyntheticProviderSubject(subject: string): boolean {
  return SYNTHETIC_SUBJECT_RE.test(subject.trim());
}

export function isSyntheticCanonicalSub(sub: string): boolean {
  return /^(syn-|synth-|batch-|rev-|ok-|mfa-|demo-|test-)/i.test(sub.trim());
}

export function assertSyntheticOnly(opts: {
  providerSubject?: string;
  canonicalSub?: string;
  isRealUser?: boolean;
  operation: string;
}): void {
  if (opts.isRealUser) {
    throw new Error(
      `${opts.operation} refused: real-user migration/admin path is ${REAL_USER_MIGRATION_GATE}`,
    );
  }
  const subjectOk =
    !opts.providerSubject || isSyntheticProviderSubject(opts.providerSubject);
  const subOk = !opts.canonicalSub || isSyntheticCanonicalSub(opts.canonicalSub);
  if (!subjectOk || !subOk) {
    throw new Error(
      `${opts.operation} refused: only synthetic identities allowed (${REAL_USER_MIGRATION_GATE} for real users)`,
    );
  }
}

/** Isolated env gate — live Admin HTTP only when explicitly enabled. */
export function assertIsolatedEnv(isolatedEnv: boolean, operation: string): void {
  if (!isolatedEnv) {
    throw new Error(
      `${operation} requires isolatedEnv=true (no production/admin cutover from this path)`,
    );
  }
}
