/**
 * Administrative recovery after a failed synthetic IdP transition (IDP-L).
 * Restores a Cognito-primary safe mode using approved recovery principals —
 * never a permanent backdoor; OOB boundary remains authorized infrastructure management.
 */
import { randomUUID } from 'node:crypto';
import { assertModeTransition } from '../modes.js';
import { authorizeRecoveryWorkflow } from './authorize.js';
import { runTransitionPreflight } from './preflight.js';
import { defaultAdminRecoveryConfig } from './config.js';
import type {
  FailedTransitionRecoveryInput,
  FailedTransitionRecoveryResult,
  RecoveryDrillResult,
  TransitionPreflightInput,
} from './types.js';
import { OUT_OF_BAND_RECOVERY_BOUNDARY } from './types.js';

/**
 * Execute administrative recovery after an isolated failed provider transition.
 * Always claims liveCutoverClaimed: false. Real-user migration remains forbidden.
 */
export function executeAdministrativeRecovery(input: FailedTransitionRecoveryInput): FailedTransitionRecoveryResult {
  const now = input.now ?? new Date();
  if (!input.syntheticOnly) {
    return {
      ok: false,
      code: 'REAL_USER_MIGRATION_BLOCKED',
      from: input.failedMode,
      to: input.restoreMode,
      breakGlass: false,
      outOfBandBoundary: OUT_OF_BAND_RECOVERY_BOUNDARY.kind,
      liveCutoverClaimed: false,
      audit: {
        type: 'idp.recovery.administrative',
        reason: input.reason.slice(0, 300),
        principalSub: input.actor.passportSub,
        authenticator: input.actor.assertedAuthenticator,
      },
    };
  }
  if (!input.isolatedEnv) {
    return {
      ok: false,
      code: 'ISOLATED_ENV_REQUIRED',
      from: input.failedMode,
      to: input.restoreMode,
      breakGlass: false,
      outOfBandBoundary: OUT_OF_BAND_RECOVERY_BOUNDARY.kind,
      liveCutoverClaimed: false,
      audit: {
        type: 'idp.recovery.administrative',
        reason: input.reason.slice(0, 300),
        principalSub: input.actor.passportSub,
        authenticator: input.actor.assertedAuthenticator,
      },
    };
  }

  const authz = authorizeRecoveryWorkflow('administrative_recovery', input.actor, input.recovery, now);
  if (!authz.ok) {
    return {
      ok: false,
      code: authz.code,
      from: input.failedMode,
      to: input.restoreMode,
      breakGlass: false,
      outOfBandBoundary: OUT_OF_BAND_RECOVERY_BOUNDARY.kind,
      liveCutoverClaimed: false,
      audit: {
        type: 'idp.recovery.administrative',
        reason: input.reason.slice(0, 300),
        principalSub: input.actor.passportSub,
        authenticator: input.actor.assertedAuthenticator,
      },
    };
  }

  if (!input.previousConfigRecoverable || !input.rollbackFeasible) {
    return {
      ok: false,
      code: 'RECOVERY_PRECONDITIONS_FAILED',
      from: input.failedMode,
      to: input.restoreMode,
      breakGlass: false,
      outOfBandBoundary: OUT_OF_BAND_RECOVERY_BOUNDARY.kind,
      liveCutoverClaimed: false,
      audit: {
        type: 'idp.recovery.administrative',
        reason: input.reason.slice(0, 300),
        principalSub: input.actor.passportSub,
        authenticator: input.actor.assertedAuthenticator,
      },
    };
  }

  // Prefer restore to COGNITO_ONLY; allow ROLLBACK_IN_PROGRESS as intermediate when needed.
  try {
    if (input.failedMode !== input.restoreMode) {
      assertModeTransition(input.failedMode, input.restoreMode);
    }
  } catch {
    return {
      ok: false,
      code: 'MODE_TRANSITION_REJECTED',
      from: input.failedMode,
      to: input.restoreMode,
      breakGlass: false,
      outOfBandBoundary: OUT_OF_BAND_RECOVERY_BOUNDARY.kind,
      liveCutoverClaimed: false,
      audit: {
        type: 'idp.recovery.administrative',
        reason: input.reason.slice(0, 300),
        principalSub: input.actor.passportSub,
        authenticator: input.actor.assertedAuthenticator,
      },
    };
  }

  return {
    ok: true,
    from: input.failedMode,
    to: input.restoreMode,
    breakGlass: true,
    outOfBandBoundary: OUT_OF_BAND_RECOVERY_BOUNDARY.kind,
    liveCutoverClaimed: false,
    audit: {
      type: 'idp.recovery.administrative',
      reason: input.reason.slice(0, 300),
      principalSub: input.actor.passportSub,
      authenticator: input.actor.assertedAuthenticator,
    },
  };
}

/**
 * Isolated recovery drill: run preflight against a synthetic COGNITO_ONLY → COEXISTENCE plan
 * without mutating live mode. Records evidence for drill freshness.
 */
export function runRecoveryDrill(opts: {
  recovery: ReturnType<typeof defaultAdminRecoveryConfig>;
  actor: FailedTransitionRecoveryInput['actor'];
  readiness: Omit<
    TransitionPreflightInput,
    'from' | 'to' | 'recovery' | 'now' | 'isolatedEnv' | 'syntheticOnly'
  >;
  now?: Date;
}): RecoveryDrillResult {
  const now = opts.now ?? new Date();
  const authz = authorizeRecoveryWorkflow('drill', opts.actor, opts.recovery, now);
  if (!authz.ok) {
    return {
      ok: false,
      drillId: `DRILL-${randomUUID()}`,
      at: now.toISOString(),
      checks: [{ id: 'authority_valid', status: 'fail', detail: authz.message }],
      liveCutoverClaimed: false,
    };
  }
  const report = runTransitionPreflight({
    from: 'COGNITO_ONLY',
    to: 'COEXISTENCE',
    recovery: {
      ...opts.recovery,
      // Drill evaluates readiness; temporarily treat drill as fresh so the age gate does not self-block first drills.
      lastSuccessfulDrillAt: opts.recovery.lastSuccessfulDrillAt ?? now.toISOString(),
    },
    ...opts.readiness,
    isolatedEnv: true,
    syntheticOnly: true,
    now,
  });
  return {
    ok: report.ok,
    drillId: `DRILL-${randomUUID()}`,
    at: now.toISOString(),
    checks: report.checks,
    liveCutoverClaimed: false,
  };
}

/**
 * Simulate a failed synthetic provider transition then recover — fixture path for IDP-L.
 */
export function simulateFailedTransitionAndRecover(opts: {
  recovery: FailedTransitionRecoveryInput['recovery'];
  actor: FailedTransitionRecoveryInput['actor'];
  failedMode?: FailedTransitionRecoveryInput['failedMode'];
  restoreMode?: FailedTransitionRecoveryInput['restoreMode'];
  reason?: string;
  now?: Date;
}): { transitionBlockedOrFailed: true; recovery: FailedTransitionRecoveryResult } {
  const failedMode = opts.failedMode ?? 'MIGRATION_IN_PROGRESS';
  const restoreMode = opts.restoreMode ?? 'ROLLBACK_IN_PROGRESS';
  const recovery = executeAdministrativeRecovery({
    failedMode,
    restoreMode,
    recovery: opts.recovery,
    actor: opts.actor,
    previousConfigRecoverable: true,
    rollbackFeasible: true,
    isolatedEnv: true,
    syntheticOnly: true,
    now: opts.now,
    reason: opts.reason ?? 'synthetic provider transition failed in isolated rehearsal',
  });
  return { transitionBlockedOrFailed: true, recovery };
}
