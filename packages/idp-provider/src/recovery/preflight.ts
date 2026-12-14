/**
 * Preflight recovery checks that must pass before an approved IdP mode transition.
 * FINAL-GAP-07 / IDP-10.
 */
import { isValidModeTransition } from '../modes.js';
import type { IdpOperatingMode } from '../types.js';
import type {
  AdminRecoveryConfig,
  PreflightCheckResult,
  TransitionPreflightInput,
  TransitionPreflightReport,
} from './types.js';
import { ADMIN_RECOVERY_POLICY_VERSION } from './types.js';
import { validateAdminRecoveryConfig } from './config.js';

function livePrincipals(cfg: AdminRecoveryConfig, now: Date) {
  return cfg.principals.filter((p) => !p.drillOnly && (!p.expiresAt || Date.parse(p.expiresAt) > now.getTime()));
}

function drillFresh(cfg: AdminRecoveryConfig, now: Date): boolean {
  if (!cfg.lastSuccessfulDrillAt) return false;
  const at = Date.parse(cfg.lastSuccessfulDrillAt);
  if (Number.isNaN(at)) return false;
  const maxMs = cfg.maxDrillAgeDays * 24 * 3600 * 1000;
  return now.getTime() - at <= maxMs;
}

/**
 * Modes that leave COGNITO_ONLY (or leave a Cognito-primary safe mode) require
 * a full preflight. Same-mode no-ops and returns to COGNITO_ONLY from rollback
 * still require recovery config validity but may skip drill freshness.
 */
export function transitionRequiresFullPreflight(from: IdpOperatingMode, to: IdpOperatingMode): boolean {
  if (from === to) return false;
  if (to === 'COGNITO_ONLY' || to === 'ROLLBACK_IN_PROGRESS') return true;
  return from === 'COGNITO_ONLY' || to === 'COEXISTENCE' || to === 'MIGRATION_IN_PROGRESS' || to === 'KEYCLOAK_ONLY';
}

export function runTransitionPreflight(input: TransitionPreflightInput): TransitionPreflightReport {
  const now = input.now ?? new Date();
  const checks: PreflightCheckResult[] = [];
  const blockedCodes: string[] = [];

  if (!input.syntheticOnly) {
    blockedCodes.push('REAL_USER_MIGRATION_BLOCKED');
  }
  if (!input.isolatedEnv && input.to !== 'COGNITO_ONLY' && input.from !== 'COGNITO_ONLY') {
    // Non-isolated environments still allow planning checks, but execution remains founder-gated elsewhere.
  }

  const cfgCheck = validateAdminRecoveryConfig(input.recovery, now);
  if (!cfgCheck.ok) {
    checks.push({
      id: 'recovery_principals_accessible',
      status: 'fail',
      detail: `recovery config invalid: ${cfgCheck.errors.join('; ')}`,
    });
    blockedCodes.push('RECOVERY_CONFIG_INVALID');
  } else {
    const live = livePrincipals(cfgCheck.config, now);
    const accessible = live.length >= cfgCheck.config.minLivePrincipals;
    checks.push({
      id: 'recovery_principals_accessible',
      status: accessible ? 'pass' : 'fail',
      detail: accessible
        ? `${live.length} live recovery principals configured`
        : `insufficient live recovery principals (${live.length} < ${cfgCheck.config.minLivePrincipals})`,
    });
    if (!accessible) blockedCodes.push('RECOVERY_PRINCIPALS_INACCESSIBLE');

    const usable = live.every((p) => p.authenticators.length >= 1);
    const hasIndependent = live.every(
      (p) => p.authenticators.includes('hardware_webauthn') || p.authenticators.includes('infra_console_session'),
    );
    checks.push({
      id: 'authenticators_usable',
      status: usable && hasIndependent ? 'pass' : 'fail',
      detail:
        usable && hasIndependent
          ? 'recovery principals declare IdP-independent strong authenticators'
          : 'one or more principals lack hardware_webauthn or infra_console_session',
    });
    if (!(usable && hasIndependent)) blockedCodes.push('RECOVERY_AUTHENTICATORS_UNUSABLE');

    const authorityOk =
      live.every((p) => p.roles.some((r) => r === 'platform_owner' || r === 'identity_provider_steward')) &&
      live.every((p) => Boolean(p.approvalRef));
    checks.push({
      id: 'authority_valid',
      status: authorityOk ? 'pass' : 'fail',
      detail: authorityOk
        ? 'recovery principal authority and approval refs present'
        : 'recovery principal roles or approval refs missing',
    });
    if (!authorityOk) blockedCodes.push('RECOVERY_AUTHORITY_INVALID');
  }

  checks.push({
    id: 'previous_config_recoverable',
    status: input.previousConfigRecoverable ? 'pass' : 'fail',
    detail: input.previousConfigRecoverable
      ? 'previous provider config revision/digest recoverable'
      : 'previous provider config is not recoverable',
  });
  if (!input.previousConfigRecoverable) blockedCodes.push('PREVIOUS_CONFIG_NOT_RECOVERABLE');

  checks.push({
    id: 'identity_mappings_intact',
    status: input.identityMappingsIntact ? 'pass' : 'fail',
    detail: input.identityMappingsIntact
      ? 'canonical identity mappings intact for dual-home/rollback'
      : 'identity mappings missing or incomplete',
  });
  if (!input.identityMappingsIntact) blockedCodes.push('IDENTITY_MAPPINGS_INTACT_FALSE');

  checks.push({
    id: 'signing_keys_and_clients',
    status: input.signingKeysAndClientsReady ? 'pass' : 'fail',
    detail: input.signingKeysAndClientsReady
      ? 'signing keys / client registry snapshot ready'
      : 'signing keys or OIDC clients not snapshot-ready',
  });
  if (!input.signingKeysAndClientsReady) blockedCodes.push('SIGNING_KEYS_OR_CLIENTS_NOT_READY');

  checks.push({
    id: 'session_invalidation_ready',
    status: input.sessionInvalidationReady ? 'pass' : 'fail',
    detail: input.sessionInvalidationReady
      ? 'session revoke / back-channel invalidation path ready'
      : 'session invalidation path not ready',
  });
  if (!input.sessionInvalidationReady) blockedCodes.push('SESSION_INVALIDATION_NOT_READY');

  const modeOk = isValidModeTransition(input.from, input.to);
  const rollbackOk = input.rollbackFeasible && modeOk;
  checks.push({
    id: 'rollback_feasible',
    status: rollbackOk ? 'pass' : 'fail',
    detail: !modeOk
      ? `mode transition ${input.from} -> ${input.to} is not allowed`
      : input.rollbackFeasible
        ? 'rollback planning snapshot / path feasible'
        : 'rollback not feasible',
  });
  if (!rollbackOk) blockedCodes.push(modeOk ? 'ROLLBACK_NOT_FEASIBLE' : 'MODE_TRANSITION_REJECTED');

  // Leaving Cognito-only (or entering migration) requires a fresh drill.
  if (transitionRequiresFullPreflight(input.from, input.to) && input.to !== 'COGNITO_ONLY') {
    const cfg = cfgCheck.ok ? cfgCheck.config : input.recovery;
    const fresh = drillFresh(cfg, now);
    checks.push({
      id: 'recovery_drill_fresh',
      status: fresh ? 'pass' : 'fail',
      detail: fresh
        ? `recovery drill within ${cfg.maxDrillAgeDays} days`
        : `recovery drill older than ${cfg.maxDrillAgeDays} days or missing`,
    });
    if (!fresh) blockedCodes.push('RECOVERY_DRILL_STALE');
  } else {
    checks.push({
      id: 'recovery_drill_fresh',
      status: 'pass',
      detail: 'drill freshness not required for this transition',
    });
  }

  if (input.recovery.keycloakCutover !== 'off') {
    blockedCodes.push('KEYCLOAK_CUTOVER_MUST_STAY_OFF');
  }
  if (input.recovery.liveRealUserMigration !== false) {
    blockedCodes.push('LIVE_REAL_USER_MIGRATION_FORBIDDEN');
  }

  const failed = checks.some((c) => c.status === 'fail' || c.status === 'blocked');
  return {
    ok: !failed && blockedCodes.length === 0,
    from: input.from,
    to: input.to,
    policyVersion: ADMIN_RECOVERY_POLICY_VERSION,
    checks,
    blockedCodes: [...new Set(blockedCodes)],
    liveCutoverClaimed: false,
    realUserMigration: false,
  };
}
