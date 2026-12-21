/**
 * FINAL-SEC-01 / IDP-L — server-derived recovery evidence.
 *
 * Client request-body booleans/strings are never evidence of authentication,
 * step-up freshness, readiness, or recovery principal status. Missing evidence
 * fails closed (never defaults to success).
 */
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type {
  RecoveryAuthenticatorKind,
  RecoveryWorkflowActor,
} from './types.js';

export const RECOVERY_STEP_UP_CLOCK_SKEW_S = 60;

export interface RecoverySessionClaims {
  passportSub: string;
  roles: readonly string[];
  /** Token ACR (e.g. urn:kiorly:acr:mfa). */
  acr?: string;
  /** Token AMR methods. */
  amr?: readonly string[];
  /** Epoch seconds auth_time from the access token. */
  authTime?: number;
  /** Account status from SoR (must be active). */
  accountStatus: string;
  /** Workforce assignment still ACTIVE for a recovery role (when checked). */
  workforceActive: boolean;
}

export interface StepUpPolicy {
  freshnessSeconds: number;
  mfaAcr: string;
}

/**
 * Derive whether MFA/step-up is fresh from server-verified token claims.
 * Never reads client-supplied stepUpFresh.
 */
export function deriveStepUpFresh(
  claims: Pick<RecoverySessionClaims, 'acr' | 'amr' | 'authTime'>,
  policy: StepUpPolicy,
  nowEpochSeconds: number,
): boolean {
  if (claims.acr !== policy.mfaAcr) return false;
  if (!claims.amr?.includes('mfa')) return false;
  if (typeof claims.authTime !== 'number' || !Number.isFinite(claims.authTime) || claims.authTime <= 0) {
    return false;
  }
  const age = nowEpochSeconds - claims.authTime;
  return age <= policy.freshnessSeconds && age >= -RECOVERY_STEP_UP_CLOCK_SKEW_S;
}

/**
 * Map verified AMR methods to a recovery authenticator kind.
 * Hardware / platform authenticators → hardware_webauthn.
 * TOTP second factor alone → totp_privileged (insufficient for admin recovery).
 * Never returns infra_console_session from AMR — that requires a separate
 * server-minted attestation (see mintInfraConsoleAttestation).
 */
export function deriveAuthenticatorFromAmr(amr: readonly string[] | undefined): RecoveryAuthenticatorKind | null {
  if (!amr?.length) return null;
  if (amr.includes('hwk') || amr.includes('swk')) return 'hardware_webauthn';
  if (amr.includes('totp') || amr.includes('otp') || amr.includes('mfa')) return 'totp_privileged';
  return null;
}

export type DeriveRecoveryActorResult =
  | { ok: true; actor: RecoveryWorkflowActor; accountActive: boolean; workforceActive: boolean }
  | { ok: false; code: string; message: string };

/**
 * Build the recovery workflow actor exclusively from server-verified session facts.
 * Client assertedAuthenticator / stepUpFresh are ignored even if present on a sibling object.
 */
export function deriveRecoveryActorFromSession(
  claims: RecoverySessionClaims,
  policy: StepUpPolicy,
  nowEpochSeconds: number,
  opts?: {
    /** Server-verified infra console attestation consumed for this request. */
    infraAttestationVerified?: boolean;
    /** Server-verified WebAuthn recovery assertion (UV + ownership). */
    webauthnAssertionVerified?: boolean;
  },
): DeriveRecoveryActorResult {
  if (claims.accountStatus !== 'active') {
    return { ok: false, code: 'RECOVERY_ACCOUNT_INACTIVE', message: 'actor account is not active' };
  }
  if (!claims.workforceActive) {
    return { ok: false, code: 'RECOVERY_WORKFORCE_INACTIVE', message: 'workforce assignment is not active for recovery' };
  }

  const stepUpFresh = deriveStepUpFresh(claims, policy, nowEpochSeconds);
  let asserted: RecoveryAuthenticatorKind | null = null;

  if (opts?.infraAttestationVerified) {
    asserted = 'infra_console_session';
  } else if (opts?.webauthnAssertionVerified) {
    asserted = 'hardware_webauthn';
  } else {
    asserted = deriveAuthenticatorFromAmr(claims.amr);
  }

  return {
    ok: true,
    accountActive: true,
    workforceActive: true,
    actor: {
      passportSub: claims.passportSub,
      roles: claims.roles,
      assertedAuthenticator: asserted,
      stepUpFresh,
    },
  };
}

/** Server-observed readiness facts — missing evidence is false, never optimistic true. */
export interface ServerReadinessFacts {
  /** Prior superseded/rolled-back config revision exists for at least one provider in scope. */
  hasPreviousConfigRevision: boolean;
  /** Canonical identity registry has at least one active identity (or empty registry is OK for first-run local). */
  identityMappingsIntact: boolean;
  /** Active provider config digest + JWKS/discovery path available. */
  signingKeysAndClientsReady: boolean;
  /** Session revoke hook / back-channel path wired. */
  sessionInvalidationReady: boolean;
  /** Rollback snapshot or allowed restore path present. */
  rollbackFeasible: boolean;
}

export interface DerivedReadiness {
  previousConfigRecoverable: boolean;
  identityMappingsIntact: boolean;
  signingKeysAndClientsReady: boolean;
  sessionInvalidationReady: boolean;
  rollbackFeasible: boolean;
}

/** Fail-closed readiness: only true when the corresponding server fact is explicitly true. */
export function deriveReadinessFromServerFacts(facts: ServerReadinessFacts): DerivedReadiness {
  return {
    previousConfigRecoverable: facts.hasPreviousConfigRevision === true,
    identityMappingsIntact: facts.identityMappingsIntact === true,
    signingKeysAndClientsReady: facts.signingKeysAndClientsReady === true,
    sessionInvalidationReady: facts.sessionInvalidationReady === true,
    rollbackFeasible: facts.rollbackFeasible === true,
  };
}

/** Durable recovery drill evidence binding (FINAL-SEC-01 / R9-03). */
export interface RecoveryDrillEvidenceRecord {
  drillId: string;
  at: string;
  /** Bound expiry — drills older than this (or past maxDrillAge) are not readiness evidence. */
  expiresAt: string;
  environment: string;
  market: string;
  population: string;
  providerMode: string;
  /** Mode transition the drill was exercised for (e.g. COGNITO_ONLY→COEXISTENCE). */
  transitionFrom: string | null;
  transitionTo: string | null;
  configVersion: string | null;
  configDigest: string | null;
  /** Admin recovery policy version at drill time. */
  policyVersion: string | null;
  principalSub: string;
  authenticator: RecoveryAuthenticatorKind | null;
  /** Auth method label used for the drill (server-derived). */
  authMethod: string | null;
  steps: readonly string[];
  result: 'pass' | 'fail';
  auditRef: string;
  isolatedEnv: boolean;
  syntheticOnly: true;
  liveCutoverClaimed: false;
}

/** Material security facts a drill must still match to remain valid readiness evidence. */
export interface DrillEvidenceBindingContext {
  environment: string;
  market: string;
  population: string;
  providerMode: string;
  configDigest: string | null;
  policyVersion: string | null;
  now?: Date;
}

/**
 * A historical drill timestamp alone is never readiness evidence.
 * Require durable binding to env/market/population/mode/digest/policy and non-expiry.
 */
export function isDrillEvidenceValidForReadiness(
  evidence: RecoveryDrillEvidenceRecord | null | undefined,
  ctx: DrillEvidenceBindingContext,
): boolean {
  if (!evidence || evidence.result !== 'pass') return false;
  if (!evidence.isolatedEnv || evidence.syntheticOnly !== true || evidence.liveCutoverClaimed !== false) {
    return false;
  }
  const now = ctx.now ?? new Date();
  if (Date.parse(evidence.expiresAt) <= now.getTime()) return false;
  if (evidence.environment !== ctx.environment) return false;
  if (evidence.market !== ctx.market) return false;
  if (evidence.population !== ctx.population) return false;
  if (evidence.providerMode !== ctx.providerMode) return false;
  if (ctx.policyVersion != null && evidence.policyVersion != null && evidence.policyVersion !== ctx.policyVersion) {
    return false;
  }
  // Material config change invalidates prior drill evidence.
  if (ctx.configDigest != null && evidence.configDigest != null && evidence.configDigest !== ctx.configDigest) {
    return false;
  }
  if (ctx.configDigest != null && evidence.configDigest == null) return false;
  return true;
}

export interface InfraConsoleAttestationRecord {
  id: string;
  principalSub: string;
  environment: string;
  scopeKind: string;
  scopeKey: string;
  issuedAt: string;
  expiresAt: string;
  consumedAt: string | null;
  digest: string;
}

export function mintInfraAttestationDigest(input: {
  id: string;
  principalSub: string;
  environment: string;
  scopeKind: string;
  scopeKey: string;
  expiresAt: string;
  secret: string;
}): string {
  const payload = [input.id, input.principalSub, input.environment, input.scopeKind, input.scopeKey, input.expiresAt].join('|');
  return createHmac('sha256', input.secret).update(payload).digest('hex');
}

export function verifyInfraAttestationDigest(
  record: Pick<InfraConsoleAttestationRecord, 'id' | 'principalSub' | 'environment' | 'scopeKind' | 'scopeKey' | 'expiresAt' | 'digest'>,
  secret: string,
): boolean {
  const expect = mintInfraAttestationDigest({ ...record, secret });
  const a = Buffer.from(expect, 'hex');
  const b = Buffer.from(record.digest, 'hex');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function newInfraAttestationId(): string {
  return `INFRAAT-${randomUUID()}`;
}

export function newDrillEvidenceId(): string {
  return `DRILL-${randomUUID()}`;
}
