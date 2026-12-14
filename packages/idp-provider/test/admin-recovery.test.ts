/**
 * FINAL-GAP-07 / IDP-10 / IDP-L — administrative lockout prevention + recovery.
 * Isolated synthetic rehearsal only; Cognito default; cutover OFF; no AI; no live real-user migration.
 */
import { describe, expect, it } from 'vitest';
import {
  authorizeRecoveryWorkflow,
  defaultAdminRecoveryConfig,
  executeAdministrativeRecovery,
  runRecoveryDrill,
  runTransitionPreflight,
  simulateFailedTransitionAndRecover,
  validateAdminRecoveryConfig,
  OUT_OF_BAND_RECOVERY_BOUNDARY,
  ADMIN_RECOVERY_POLICY_VERSION,
} from '../src/recovery/index.js';
import { hasIdentityProviderPermission, IDENTITY_PROVIDER_PERMISSIONS } from '../src/permissions.js';

describe('FINAL-GAP-07 admin recovery config validation', () => {
  it('accepts default config with independent strong auth principals', () => {
    const cfg = defaultAdminRecoveryConfig({
      lastSuccessfulDrillAt: new Date().toISOString(),
    });
    const v = validateAdminRecoveryConfig(cfg);
    expect(v.ok).toBe(true);
    if (v.ok) {
      expect(v.config.policyVersion).toBe(ADMIN_RECOVERY_POLICY_VERSION);
      expect(v.config.keycloakCutover).toBe('off');
      expect(v.config.liveRealUserMigration).toBe(false);
      expect(v.config.outOfBandBoundary.kind).toBe(OUT_OF_BAND_RECOVERY_BOUNDARY.kind);
      expect(v.config.outOfBandBoundary.permanentBackdoorForbidden).toBe(true);
    }
  });

  it('rejects permanent backdoor fields and cutover ON', () => {
    const bad = {
      ...defaultAdminRecoveryConfig(),
      keycloakCutover: 'on',
      masterPassword: 'nope',
    };
    const v = validateAdminRecoveryConfig(bad);
    expect(v.ok).toBe(false);
    if (!v.ok) {
      expect(v.errors.some((e) => /cutover/.test(e) || /masterPassword/.test(e))).toBe(true);
    }
  });

  it('rejects TOTP-only principals (not IdP-independent)', () => {
    const cfg = defaultAdminRecoveryConfig({
      principals: [
        {
          passportSub: '01RECOVERYPRINCIPAL000000001',
          label: 'totp-only',
          authenticators: ['totp_privileged'],
          roles: ['platform_owner'],
          expiresAt: null,
          approvalRef: 'IDPAPR-01HZYXWVSRQPNMKJHGFEDCBAT0',
        },
        {
          passportSub: '01RECOVERYPRINCIPAL000000002',
          label: 'ok',
          authenticators: ['hardware_webauthn'],
          roles: ['platform_owner'],
          expiresAt: null,
          approvalRef: 'IDPAPR-01HZYXWVSRQPNMKJHGFEDCBAT1',
        },
      ],
    });
    const v = validateAdminRecoveryConfig(cfg);
    expect(v.ok).toBe(false);
  });
});

describe('FINAL-GAP-07 transition preflight', () => {
  const readiness = {
    previousConfigRecoverable: true,
    identityMappingsIntact: true,
    signingKeysAndClientsReady: true,
    sessionInvalidationReady: true,
    rollbackFeasible: true,
  };

  it('blocks COGNITO_ONLY → COEXISTENCE without a fresh drill', () => {
    const recovery = defaultAdminRecoveryConfig({ lastSuccessfulDrillAt: null });
    const report = runTransitionPreflight({
      from: 'COGNITO_ONLY',
      to: 'COEXISTENCE',
      recovery,
      ...readiness,
      isolatedEnv: true,
      syntheticOnly: true,
    });
    expect(report.ok).toBe(false);
    expect(report.blockedCodes).toContain('RECOVERY_DRILL_STALE');
    expect(report.liveCutoverClaimed).toBe(false);
  });

  it('passes when recovery principals, authenticators, authority, mappings, keys, sessions, rollback and drill are ready', () => {
    const recovery = defaultAdminRecoveryConfig({ lastSuccessfulDrillAt: new Date().toISOString() });
    const report = runTransitionPreflight({
      from: 'COGNITO_ONLY',
      to: 'COEXISTENCE',
      recovery,
      ...readiness,
      isolatedEnv: true,
      syntheticOnly: true,
    });
    expect(report.ok).toBe(true);
    expect(report.checks.every((c) => c.status === 'pass')).toBe(true);
    expect(report.realUserMigration).toBe(false);
  });

  it('fails when previous config is not recoverable', () => {
    const recovery = defaultAdminRecoveryConfig({ lastSuccessfulDrillAt: new Date().toISOString() });
    const report = runTransitionPreflight({
      from: 'COGNITO_ONLY',
      to: 'COEXISTENCE',
      recovery,
      ...readiness,
      previousConfigRecoverable: false,
      isolatedEnv: true,
      syntheticOnly: true,
    });
    expect(report.ok).toBe(false);
    expect(report.blockedCodes).toContain('PREVIOUS_CONFIG_NOT_RECOVERABLE');
  });
});

describe('FINAL-GAP-07 recovery workflow authorization', () => {
  it('requires independent authenticator for administrative recovery', () => {
    const recovery = defaultAdminRecoveryConfig();
    const denied = authorizeRecoveryWorkflow(
      'administrative_recovery',
      {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        assertedAuthenticator: 'totp_privileged',
        stepUpFresh: true,
      },
      recovery,
    );
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.code).toBe('RECOVERY_AUTHENTICATOR_NOT_INDEPENDENT');

    const ok = authorizeRecoveryWorkflow(
      'administrative_recovery',
      {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        assertedAuthenticator: 'hardware_webauthn',
        stepUpFresh: true,
      },
      recovery,
    );
    expect(ok.ok).toBe(true);
  });

  it('exposes identity.provider.recovery permission for stewards', () => {
    expect(
      hasIdentityProviderPermission({ roles: ['identity_provider_steward'] }, IDENTITY_PROVIDER_PERMISSIONS.RECOVERY),
    ).toBe(true);
    expect(
      hasIdentityProviderPermission({ roles: ['marketplace_super_admin'] }, IDENTITY_PROVIDER_PERMISSIONS.RECOVERY),
    ).toBe(false);
  });
});

describe('FINAL-GAP-07 failed synthetic transition + administrative recovery (IDP-L)', () => {
  it('recovers from a failed isolated migration into ROLLBACK_IN_PROGRESS via approved principal', () => {
    const recovery = defaultAdminRecoveryConfig({ lastSuccessfulDrillAt: new Date().toISOString() });
    const sim = simulateFailedTransitionAndRecover({
      recovery,
      actor: {
        passportSub: '01RECOVERYPRINCIPAL000000002',
        roles: ['platform_owner', 'identity_provider_steward'],
        assertedAuthenticator: 'infra_console_session',
        stepUpFresh: true,
      },
      failedMode: 'MIGRATION_IN_PROGRESS',
      restoreMode: 'ROLLBACK_IN_PROGRESS',
      reason: 'synthetic Keycloak target rejected cohort bindings',
    });
    expect(sim.transitionBlockedOrFailed).toBe(true);
    expect(sim.recovery.ok).toBe(true);
    expect(sim.recovery.to).toBe('ROLLBACK_IN_PROGRESS');
    expect(sim.recovery.liveCutoverClaimed).toBe(false);
    expect(sim.recovery.outOfBandBoundary).toBe('authorized_infrastructure_management');
    expect(sim.recovery.audit.type).toBe('idp.recovery.administrative');
  });

  it('can complete rollback path to COGNITO_ONLY after administrative recovery', () => {
    const recovery = defaultAdminRecoveryConfig();
    const step1 = executeAdministrativeRecovery({
      failedMode: 'MIGRATION_IN_PROGRESS',
      restoreMode: 'ROLLBACK_IN_PROGRESS',
      recovery,
      actor: {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        assertedAuthenticator: 'hardware_webauthn',
        stepUpFresh: true,
      },
      previousConfigRecoverable: true,
      rollbackFeasible: true,
      isolatedEnv: true,
      syntheticOnly: true,
      reason: 'isolated failed transition',
    });
    expect(step1.ok).toBe(true);
    const step2 = executeAdministrativeRecovery({
      failedMode: 'ROLLBACK_IN_PROGRESS',
      restoreMode: 'COGNITO_ONLY',
      recovery,
      actor: {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        assertedAuthenticator: 'hardware_webauthn',
        stepUpFresh: true,
      },
      previousConfigRecoverable: true,
      rollbackFeasible: true,
      isolatedEnv: true,
      syntheticOnly: true,
      reason: 'restore Cognito default after drill',
    });
    expect(step2.ok).toBe(true);
    expect(step2.to).toBe('COGNITO_ONLY');
  });

  it('refuses recovery outside isolated env or for real-user migration', () => {
    const recovery = defaultAdminRecoveryConfig();
    const actor = {
      passportSub: '01RECOVERYPRINCIPAL000000001',
      roles: ['platform_owner'] as const,
      assertedAuthenticator: 'hardware_webauthn' as const,
      stepUpFresh: true,
    };
    expect(
      executeAdministrativeRecovery({
        failedMode: 'MIGRATION_IN_PROGRESS',
        restoreMode: 'ROLLBACK_IN_PROGRESS',
        recovery,
        actor,
        previousConfigRecoverable: true,
        rollbackFeasible: true,
        isolatedEnv: false,
        syntheticOnly: true,
        reason: 'prod attempt',
      }).code,
    ).toBe('ISOLATED_ENV_REQUIRED');
  });

  it('runs a recovery drill that exercises preflight checks', () => {
    const recovery = defaultAdminRecoveryConfig();
    const drill = runRecoveryDrill({
      recovery,
      actor: {
        passportSub: '01RECOVERYPRINCIPAL000000001',
        roles: ['platform_owner'],
        assertedAuthenticator: 'hardware_webauthn',
        stepUpFresh: true,
      },
      readiness: {
        previousConfigRecoverable: true,
        identityMappingsIntact: true,
        signingKeysAndClientsReady: true,
        sessionInvalidationReady: true,
        rollbackFeasible: true,
      },
    });
    expect(drill.ok).toBe(true);
    expect(drill.liveCutoverClaimed).toBe(false);
    expect(drill.checks.some((c) => c.id === 'recovery_principals_accessible' && c.status === 'pass')).toBe(true);
  });
});
