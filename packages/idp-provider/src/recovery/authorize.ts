/**
 * Workflow authorization for recovery / break-glass / drills (FINAL-GAP-07).
 * Actors must be approved recovery principals with independent strong auth asserted.
 */
import type {
  AdminRecoveryConfig,
  RecoveryAuthz,
  RecoveryWorkflowActor,
  RecoveryWorkflowKind,
} from './types.js';

export function authorizeRecoveryWorkflow(
  kind: RecoveryWorkflowKind,
  actor: RecoveryWorkflowActor,
  recovery: AdminRecoveryConfig,
  now: Date = new Date(),
): RecoveryAuthz {
  const principals = recovery.principals.filter((p) => p.passportSub === actor.passportSub);
  if (!principals.length) {
    return { ok: false, code: 'RECOVERY_PRINCIPAL_UNKNOWN', message: 'actor is not an approved recovery principal' };
  }
  const principal = principals[0]!;
  if (principal.expiresAt && Date.parse(principal.expiresAt) <= now.getTime()) {
    return { ok: false, code: 'RECOVERY_PRINCIPAL_EXPIRED', message: 'recovery principal grant has expired' };
  }
  if (principal.drillOnly && kind !== 'drill' && kind !== 'preflight') {
    return { ok: false, code: 'RECOVERY_DRILL_ONLY', message: 'principal is drill-only and cannot run live recovery' };
  }
  const actorRoles = new Set(actor.roles);
  // Passport legacy ops seed: super_admin is a platform_owner alias for recovery authz.
  if (actorRoles.has('super_admin')) actorRoles.add('platform_owner');
  const roleOk = [...actorRoles].some((r) => principal.roles.includes(r));
  if (!roleOk) {
    return { ok: false, code: 'RECOVERY_ROLE_MISMATCH', message: 'actor roles do not match the recovery principal grant' };
  }
  if (kind === 'administrative_recovery' || kind === 'break_glass_rollback') {
    if (!actor.stepUpFresh) {
      return { ok: false, code: 'RECOVERY_STEP_UP_REQUIRED', message: 'fresh step-up required for administrative recovery' };
    }
    if (!actor.assertedAuthenticator || !principal.authenticators.includes(actor.assertedAuthenticator)) {
      return {
        ok: false,
        code: 'RECOVERY_AUTHENTICATOR_REQUIRED',
        message: 'asserted authenticator must be one of the principal independent strong authenticators',
      };
    }
    if (
      actor.assertedAuthenticator !== 'hardware_webauthn' &&
      actor.assertedAuthenticator !== 'infra_console_session'
    ) {
      return {
        ok: false,
        code: 'RECOVERY_AUTHENTICATOR_NOT_INDEPENDENT',
        message: 'administrative recovery requires hardware_webauthn or infra_console_session (not IdP-only TOTP)',
      };
    }
  }
  if (recovery.outOfBandBoundary.permanentBackdoorForbidden !== true) {
    return { ok: false, code: 'PERMANENT_BACKDOOR_FORBIDDEN', message: 'recovery config must forbid permanent backdoors' };
  }
  return { ok: true, principal };
}
